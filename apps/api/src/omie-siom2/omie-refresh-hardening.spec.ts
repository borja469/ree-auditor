import { test } from "node:test";
import assert from "node:assert/strict";
import { PrismaService } from "../prisma/prisma.service";
import { OmieMinimumIntervalService } from "./omie-minimum-interval.service";
import { OmieSiom2ClientService, parseOmieRetryAfter } from "./omie-siom2-client.service";
import { OmieEnvironmentService } from "./omie-environment.service";
import { OmieSoapBuilder } from "./soap/omie-soap-builder";
import { OmieXmlSigner } from "./signature/omie-xml-signer";
import { OmieDescargasService } from "../omie-descargas/omie-descargas.service";

test("saved real 8101 body traverses simulated transport, SIOM2 parser, validation and persistence", async () => {
  require("dotenv").config({ path: "../../.env" });
  const oldPolicy = process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED;
  const oldExclusionPolicy = process.env.OMIE_SIOM2_8100_BLOCK_ENABLED;
  process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED = "true";
  process.env.OMIE_SIOM2_8100_BLOCK_ENABLED = "false";
  const db = new PrismaService();
  const env = { environment: () => "TST2" } as unknown as OmieEnvironmentService;
  const minimum = new OmieMinimumIntervalService(db, env);
  try {
    const source = await db.omieSiom2MinimumSnapshot.findUniqueOrThrow({ where: { environment: "TEST" } });
    const body = Buffer.from(source.originalBody);
    await db.omieSiom2MinimumSnapshot.create({ data: {
      environment: "TST2", obtainedAt: new Date("2026-01-01T00:00:00Z"), originalBody: Buffer.from("old"), contentType: "text/xml"
    } });
    const client = new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), env, minimum);
    let transports = 0;
    (client as any).invokeRaw = async (service: string, payload: string) => {
      transports++;
      assert.equal(service, "ServicioEjecucionConsultaEncolumnada");
      assert.match(payload, /<CodConsulta v="8101"\/>/);
      return { statusCode: 200, headers: { "content-type": "text/xml;charset=UTF-8" }, rawBody: body, body: body.toString("utf8") };
    };
    await (client as any).ensureMinimumFreshness();
    assert.equal(transports, 1);
    const snapshot = await db.omieSiom2MinimumSnapshot.findUniqueOrThrow({ where: { environment: "TST2" } });
    const rules = await db.omieSiom2MinimumRule.findMany({ where: { environment: "TST2" } });
    const attempts = await db.omieSiom2RefreshAttempt.findMany({ where: { environment: "TST2" } });
    assert.deepEqual(Buffer.from(snapshot.originalBody), body);
    assert.equal(rules.length, 390);
    assert.ok(rules.some((rule) => rule.code === "8101"));
    assert.ok(rules.some((rule) => rule.code === "5202"));
    assert.equal(attempts.length, 1);
    assert.ok(attempts[0].acceptedAt);
    assert.deepEqual(Buffer.from(attempts[0].originalBody), body);

    const businessPosts: string[] = [];
    (client as any).readConfig = () => ({ endpoint: "https://example.test/soap", appId: "fictional", timeoutMs: 1000, dnsServers: [] });
    (client as any).getAgent = () => {
      (client as any).minimumIdentity = { agentCode: "fictional-agent", certificateFingerprint: "a".repeat(64) };
      return {};
    };
    (client as any).executeRequestOnce = async (_url: unknown, _options: unknown, requestBody: Buffer) => {
      businessPosts.push(requestBody.toString("utf8"));
      return { statusCode: 200, statusMessage: "OK", headers: {}, rawBody: Buffer.from("<ok/>"), body: "<ok/>" };
    };
    await client.request({ method: "POST", body: '<MensajeEjecucionConsulta><CodConsulta v="5202"/></MensajeEjecucionConsulta>' });
    assert.equal(businessPosts.length, 1);
    assert.match(businessPosts[0], /<CodConsulta v="5202"\/>/);

    await db.omieSiom2MinimumSnapshot.update({ where: { environment: "TST2" }, data: { obtainedAt: new Date("2026-01-01T00:00:00Z") } });
    const invalid = Buffer.from("<html><body>not 8101</body></html>");
    (client as any).invokeRaw = async () => ({ statusCode: 200, headers: { "content-type": "text/html" }, rawBody: invalid, body: invalid.toString("utf8") });
    await assert.rejects(() => (client as any).ensureMinimumFreshness(), /actualización fallida/);
    const after = await db.omieSiom2MinimumSnapshot.findUniqueOrThrow({ where: { environment: "TST2" } });
    const failed = await db.omieSiom2RefreshAttempt.findFirstOrThrow({ where: { environment: "TST2", validationError: { not: null } } });
    assert.deepEqual(Buffer.from(after.originalBody), body);
    assert.deepEqual(Buffer.from(failed.originalBody), invalid);
    assert.match(failed.validationError!, /Content-Type no XML/);
    await assert.rejects(() => client.request({ method: "POST", body: '<MensajeEjecucionConsulta><CodConsulta v="5202"/></MensajeEjecucionConsulta>' }), /actualización fallida/);
    assert.equal(businessPosts.length, 1);
    const malformed = Buffer.from("<RespuestaEjecucionConsultaEncolumnada><CodConsulta v=\"8101\"><Fila>");
    const malformedId = await minimum.recordRefreshResponse({ statusCode: 200, headers: { "content-type": "text/xml" }, rawBody: malformed });
    let parseFailure: unknown;
    try { await minimum.saveSnapshot(malformed, undefined, "text/xml", undefined, undefined, malformedId); }
    catch (error) { parseFailure = error; await minimum.markRefreshAttempt(malformedId, error); }
    assert.ok(parseFailure);
    const parsedFailure = await db.omieSiom2RefreshAttempt.findUniqueOrThrow({ where: { id: malformedId } });
    assert.deepEqual(Buffer.from(parsedFailure.originalBody), malformed);
    assert.ok(parsedFailure.validationError);
    await assert.rejects(() => minimum.saveSnapshot(Buffer.from("<soap:Fault xmlns:soap='urn:test'/>") , undefined, "text/xml"), /SOAP Fault/);
  } finally {
    await db.omieSiom2RefreshAttempt.deleteMany({ where: { environment: "TST2" } });
    await db.omieSiom2MinimumGate.deleteMany({ where: { environment: "TST2" } });
    await db.omieSiom2MinimumRule.deleteMany({ where: { environment: "TST2" } });
    await db.omieSiom2RetryBarrier.deleteMany({ where: { environment: "TST2" } });
    await db.omieSiom2MinimumSnapshot.deleteMany({ where: { environment: "TST2" } });
    await db.$disconnect();
    if (oldPolicy === undefined) delete process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED;
    else process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED = oldPolicy;
    if (oldExclusionPolicy === undefined) delete process.env.OMIE_SIOM2_8100_BLOCK_ENABLED;
    else process.env.OMIE_SIOM2_8100_BLOCK_ENABLED = oldExclusionPolicy;
  }
});

test("Retry-After seconds and HTTP date extend one shared barrier without shortening it", async () => {
  require("dotenv").config({ path: "../../.env" });
  const db = new PrismaService();
  const env = { environment: () => "TST2" } as unknown as OmieEnvironmentService;
  const minimum = new OmieMinimumIntervalService(db, env);
  const at = new Date("2026-11-13T10:00:00Z");
  try {
    assert.equal(parseOmieRetryAfter("120", at)?.toISOString(), "2026-11-13T10:02:00.000Z");
    assert.equal(parseOmieRetryAfter("Fri, 13 Nov 2026 10:03:00 GMT", at)?.toISOString(), "2026-11-13T10:03:00.000Z");
    assert.equal(parseOmieRetryAfter("invalid", at), null);
    await minimum.extendRetryBarrier(new Date("2026-11-13T10:03:00Z"), "429");
    await minimum.extendRetryBarrier(new Date("2026-11-13T10:02:00Z"), "429");
    assert.equal((await db.omieSiom2RetryBarrier.findUniqueOrThrow({ where: { environment: "TST2" } })).blockedUntil.toISOString(), "2026-11-13T10:03:00.000Z");
    let clock = at;
    let pauses = 0;
    await minimum.waitForRetryBarrier(() => { pauses++; }, () => clock, async (ms) => { clock = new Date(clock.getTime() + ms); });
    assert.ok(pauses > 0);
    assert.ok(clock >= new Date("2026-11-13T10:03:00Z"));
  } finally {
    await db.omieSiom2RetryBarrier.deleteMany({ where: { environment: "TST2" } });
    await db.$disconnect();
  }
});

test("a missing query definition fetches only that configuration and never generates the directory", async () => {
  const fs = require("node:fs/promises") as typeof import("node:fs/promises");
  const dir = await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(), "omie-missing-catalog-"));
  const env = { environment: () => "TEST" } as unknown as OmieEnvironmentService;
  const client = new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), env);
  const calls: string[] = [];
  (client as any).resolveCatalogoPath = () => require("node:path").join(dir, "omie-catalogo.json");
  (client as any).generarCatalogoConsultas = async () => { throw new Error("unexpected full catalog"); };
  (client as any).consultaDirectorioConsultas = async () => { throw new Error("unexpected directory"); };
  (client as any).invokeRaw = async (_service: string, payload: string) => {
    const code = /CodConsulta v="(\d+)"/.exec(payload)![1];
    calls.push(code);
    const body = Buffer.from(`<RespuestaConfiguracionConsulta><Cabecera><CodConsulta v="${code}"/><TipoConsulta v="ENCOLUMNADA"/></Cabecera><Parametros><Fec n="FechaCasacion"/></Parametros></RespuestaConfiguracionConsulta>`);
    return { statusCode: 200, headers: { "content-type": "text/xml" }, rawBody: body, body: body.toString() };
  };
  try {
    const result = await client.obtenerConsultaCatalogo("5202");
    assert.equal(result.codigo, "5202");
    assert.deepEqual(calls, ["5202"]);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("manual 5202 dispatches prices MD while 5302 dispatches programs PVD", async () => {
  const calls: string[] = [];
  const prices = { sincronizarMercadoDiario: async (date: string) => {
    calls.push(`prices:5202:${date}`);
    return { message: "ok", download: { id: "price" } };
  } };
  const programs = { sincronizarPvd: async (date: string) => {
    calls.push(`programs:5302:${date}`);
    return { message: "ok", download: { id: "program" } };
  } };
  const claims = { claim: async (_request: unknown, operationId: string) => ({ acquired: true, row: { operationId } }),
    run: async (_row: unknown, work: () => Promise<unknown>) => work() };
  const service = new OmieDescargasService({ omieAutomationConfig: { findUnique: async () => null } } as never, programs as never, prices as never, {} as never, {} as never,
    undefined, claims as never);
  (service as any).obtenerDetalle = async (id: string) => ({ id });
  await service.ejecutarDescarga({ codigoOmie: "5202", fecha: "2026-11-13" });
  await service.ejecutarDescarga({ codigoOmie: "5302", fecha: "2026-11-13" });
  assert.deepEqual(calls, ["prices:5202:2026-11-13", "programs:5302:2026-11-13"]);
});
