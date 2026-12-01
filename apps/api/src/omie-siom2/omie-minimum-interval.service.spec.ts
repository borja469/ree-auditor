import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { OmieEnvironmentService } from "./omie-environment.service";
import { OmieMinimumIntervalService, OMIE_CONTROL_FLOOR_MS, OMIE_MINIMUM_MARGIN_MS } from "./omie-minimum-interval.service";

test("8101 accepts a catalog without control rows, gates controls locally, and allows missing query rules", async () => {
  require("dotenv").config({ path: "../../.env" });
  const environment = { environment: () => "TST2" } as unknown as OmieEnvironmentService;
  const db = new PrismaService();
  const service = new OmieMinimumIntervalService(db, environment);
  const at = new Date("2026-01-01T00:00:00.000Z");
  const identity = { agentCode: "fictional-agent", certificateFingerprint: "b".repeat(64) };
  const xml = Buffer.from('<RespuestaEjecucionConsultaEncolumnada><MensajeEjecucionConsulta><CodConsulta v="8101"/></MensajeEjecucionConsulta><Filas><Fila><Num n="CdConsult" v="5202"/><Num n="TMinAge" v="5000"/><Num n="TMinCert" v="7000"/></Fila></Filas></RespuestaEjecucionConsultaEncolumnada>');
  try {
    await assert.rejects(() => service.reserve("8100", identity, 30000, at), /envío bloqueado/);
    await assert.rejects(() => service.reserve("5302", identity, 30000, at), /respuesta inicial 8101/);
    assert.equal(await service.saveSnapshot(xml, at, "text/xml"), 1);
    assert.equal(await db.omieSiom2MinimumRule.count({ where: { environment: "TST2", code: { in: ["8100", "8101"] } } }), 0);
    for (const code of ["8100", "8101"]) {
      const status = await service.status(code, identity);
      assert.ok("minimumSource" in status);
      assert.equal(status.minimumSource, "LOCAL_CONTROL_FLOOR");
      assert.equal(status.agentMs, OMIE_CONTROL_FLOOR_MS);
      const reservation = (await service.reserve(code, identity, 30000, at)).reservation!;
      assert.ok(reservation);
      await service.finish(reservation, true, new Date(at.getTime() + 100));
      assert.equal((await service.reserve(code, identity, 30000, at)).continueAt?.getTime(),
        at.getTime() + 100 + OMIE_CONTROL_FLOOR_MS + OMIE_MINIMUM_MARGIN_MS);
    }
    const missingStatus = await service.status("5302", identity);
    assert.ok("minimumSource" in missingStatus);
    assert.equal(missingStatus.minimumSource, "NO_OMIE_RULE");
    assert.equal(missingStatus.agentMs, 0);
    assert.equal(missingStatus.certMs, 0);
    const missingReservation = (await service.reserve("5302", identity, 30000, at)).reservation!;
    assert.ok(missingReservation);
    await service.finish(missingReservation, true, new Date(at.getTime() + 100));
    assert.equal((await service.reserve("5302", identity, 30000, at)).continueAt?.getTime(),
      at.getTime() + 100 + OMIE_MINIMUM_MARGIN_MS);
  } finally {
    await db.omieSiom2MinimumGate.deleteMany({ where: { environment: "TST2" } });
    await db.omieSiom2MinimumRule.deleteMany({ where: { environment: "TST2" } });
    await db.omieSiom2MinimumSnapshot.deleteMany({ where: { environment: "TST2" } });
    await db.$disconnect();
  }
});

test("8101 gates coordinate instances, agent and certificate, errors, changes, and refresh", async () => {
  require("dotenv").config({ path: "../../.env" });
  process.env.OMIE_ENV = "TEST";
  const environment = new OmieEnvironmentService();
  const firstDb = new PrismaService();
  const secondDb = new PrismaService();
  const first = new OmieMinimumIntervalService(firstDb, environment);
  const second = new OmieMinimumIntervalService(secondDb, environment);
  const code = `T${Date.now()}`;
  const otherCode = `${code}B`;
  const at = new Date("2026-01-01T00:00:00.000Z");
  const agentCode = `${code}-agent`;
  const agentHash = createHash("sha256").update(`agent:${agentCode}`).digest("hex");
  const cert1 = createHash("sha256").update(`${code}-cert1`).digest("hex");
  const cert2 = createHash("sha256").update(`${code}-cert2`).digest("hex");
  try {
    for (const item of [code, otherCode]) await firstDb.omieSiom2MinimumRule.create({ data: {
      environment: "TEST", code: item, agentMs: 5000, certMs: 7500, obtainedAt: at
    } });
    const identity = { agentCode, certificateFingerprint: cert1 };
    const [a, b] = await Promise.all([first.reserve(code, identity, 30000, at), second.reserve(code, identity, 30000, at)]);
    assert.equal(Number(Boolean(a.reservation)) + Number(Boolean(b.reservation)), 1);
    const booked = a.reservation ? a : b;
    const waiting = a.reservation ? b : a;
    assert.equal(waiting.continueAt?.getTime(), at.getTime() + 30000 + OMIE_MINIMUM_MARGIN_MS + 7500);
    await first.finish(booked.reservation!, true, new Date(at.getTime() + 100));
    const sameCert = await second.reserve(code, identity, 30000, at);
    assert.equal(sameCert.continueAt?.getTime(), at.getTime() + 100 + 7500 + OMIE_MINIMUM_MARGIN_MS);
    const secondCert = await second.reserve(code, { agentCode, certificateFingerprint: cert2 }, 30000, at);
    assert.equal(secondCert.continueAt?.getTime(), at.getTime() + 100 + 5000 + OMIE_MINIMUM_MARGIN_MS);
    assert.ok((await second.reserve(otherCode, identity, 30000, at)).reservation);
    await firstDb.omieSiom2MinimumRule.update({ where: { environment_code: { environment: "TEST", code } }, data: { agentMs: 10000, certMs: 12000 } });
    const changed = await second.reserve(code, identity, 30000, at);
    assert.equal(changed.continueAt?.getTime(), at.getTime() + 100 + 12000 + OMIE_MINIMUM_MARGIN_MS);
    const later = new Date(at.getTime() + 20000);
    const errorReservation = await first.reserve(code, identity, 30000, later);
    assert.ok(errorReservation.reservation);
    await first.finish(errorReservation.reservation!, false, new Date(later.getTime() + 100));
    const afterError = await second.reserve(code, identity, 30000, later);
    assert.equal(afterError.continueAt?.getTime(), later.getTime() + 30000 + OMIE_MINIMUM_MARGIN_MS + 12000);
    await first.extendPending(errorReservation.reservation!, 30000);
    const pending = await firstDb.omieSiom2MinimumGate.findUnique({ where: {
      environment_code_scope_identityHash: { environment: "TEST", code, scope: "CERT", identityHash: cert1 }
    } });
    assert.ok(pending?.pendingUntil && pending.pendingUntil.getTime() > Date.now());
  } finally {
    await firstDb.omieSiom2MinimumGate.deleteMany({ where: { environment: "TEST", code: { in: [code, otherCode] } } });
    await firstDb.omieSiom2MinimumRule.deleteMany({ where: { environment: "TEST", code: { in: [code, otherCode] } } });
    await firstDb.omieSiom2MinimumGate.deleteMany({ where: { environment: "TEST", code: "8101", identityHash: { in: [agentHash, cert1, cert2] } } });
    await firstDb.$disconnect();
    await secondDb.$disconnect();
  }
});

test("8101 on-demand refresh shares one update, preserves gates, and fails closed", async () => {
  require("dotenv").config({ path: "../../.env" });
  const environment = { environment: () => "TST1" } as unknown as OmieEnvironmentService;
  const firstDb = new PrismaService();
  const secondDb = new PrismaService();
  const first = new OmieMinimumIntervalService(firstDb, environment);
  const second = new OmieMinimumIntervalService(secondDb, environment);
  const at = new Date("2026-01-01T00:00:00.000Z");
  const clock = (seconds: number) => new Date(at.getTime() + seconds * 1000);
  const xml = (certMs: number) => Buffer.from(`<RespuestaEjecucionConsultaEncolumnada><MensajeEjecucionConsulta><CodConsulta v="8101"/></MensajeEjecucionConsulta><Filas><Fila><Num n="CdConsult" v="8101"/><Num n="TMinAge" v="1000"/><Num n="TMinCert" v="2000"/></Fila><Fila><Num n="CdConsult" v="5202"/><Num n="TMinAge" v="5000"/><Num n="TMinCert" v="${certMs}"/></Fila></Filas></RespuestaEjecucionConsultaEncolumnada>`);
  try {
    await firstDb.omieSiom2MinimumSnapshot.create({ data: { environment: "TST1", obtainedAt: at, originalBody: Buffer.from("old"), contentType: "text/xml" } });
    for (const code of ["8101", "5202"]) await firstDb.omieSiom2MinimumRule.create({ data: {
      environment: "TST1", code, agentMs: 1000, certMs: 2000, obtainedAt: at
    } });
    assert.equal((await first.claimRefresh(60_000, clock(59))).state, "fresh");
    const claims = await Promise.all([first.claimRefresh(60_000, clock(60)), second.claimRefresh(60_000, clock(60))]);
    assert.deepEqual(claims.map((item) => item.state).sort(), ["claimed", "waiting"]);
    await first.saveSnapshot(xml(7000), clock(60), "text/xml", claims.find((item) => item.token)!.token);
    assert.equal((await second.claimRefresh(60_000, clock(60))).state, "fresh");
    let updates = 0;
    const refresh = async (service: OmieMinimumIntervalService, token: string) => {
      updates++;
      await new Promise((resolve) => setTimeout(resolve, 20));
      await service.saveSnapshot(xml(9000), clock(121), "text/xml", token);
    };
    await Promise.all([
      first.ensureFresh(60_000, (token) => refresh(first, token), () => clock(121)),
      second.ensureFresh(60_000, (token) => refresh(second, token), () => clock(121))
    ]);
    assert.equal(updates, 1);
    const identity = { agentCode: "fictional-agent", certificateFingerprint: "a".repeat(64) };
    const booked = await first.reserve("5202", identity, 30_000, clock(122));
    assert.ok(booked.reservation);
    await first.finish(booked.reservation!, true, clock(122.1));
    const gateBefore = await firstDb.omieSiom2MinimumGate.count({ where: { environment: "TST1", code: "5202" } });
    await first.saveSnapshot(xml(12000), clock(123), "text/xml");
    const changed = await second.reserve("5202", identity, 30_000, clock(123));
    assert.equal(changed.continueAt?.getTime(), clock(122.1).getTime() + 13_000);
    assert.equal(await firstDb.omieSiom2MinimumGate.count({ where: { environment: "TST1", code: "5202" } }), gateBefore);
    const original = (await firstDb.omieSiom2MinimumSnapshot.findUniqueOrThrow({ where: { environment: "TST1" } })).originalBody;
    const semanticError = Buffer.from(xml(12000).toString("utf8").replace("</RespuestaEjecucionConsultaEncolumnada>",
      '<Respuesta><CodigoRespuesta v="X"/><TextoRespuesta>Error</TextoRespuesta></Respuesta></RespuestaEjecucionConsultaEncolumnada>'));
    await assert.rejects(() => first.saveSnapshot(semanticError, clock(123), "text/xml"), /CodigoRespuesta X sin interpretación verificada/);
    await assert.rejects(() => first.saveSnapshot(Buffer.from("<unexpected/>"), clock(123), "text/xml"), /8101 válida/);
    assert.deepEqual(Buffer.from((await firstDb.omieSiom2MinimumSnapshot.findUniqueOrThrow({ where: { environment: "TST1" } })).originalBody), Buffer.from(original));
    let failedUpdates = 0;
    await assert.rejects(() => first.ensureFresh(60_000, async () => { failedUpdates++; throw new Error("simulated failure"); }, () => clock(184)), /actualización fallida/);
    await assert.rejects(() => second.ensureFresh(60_000, async () => { failedUpdates++; }, () => clock(184)), /actualización fallida/);
    assert.equal(failedUpdates, 1);
    const afterFailure = await firstDb.omieSiom2MinimumSnapshot.findUniqueOrThrow({ where: { environment: "TST1" } });
    assert.deepEqual(Buffer.from(afterFailure.originalBody), Buffer.from(original));
    assert.ok(afterFailure.refreshFailedAt);
    await first.ensureFresh(60_000, (token) => first.saveSnapshot(xml(12000), clock(245), "text/xml", token).then(() => undefined), () => clock(245));
    const own = await first.reserve("8101", identity, 30_000, clock(246));
    assert.ok(own.reservation);
    await first.finish(own.reservation!, true, clock(246.1));
    assert.ok((await second.reserve("8101", identity, 30_000, clock(246.2))).continueAt);
    await first.invalidateForFrequency("5202", "HTTP 429", clock(247));
    assert.equal((await second.claimRefresh(60_000, clock(247))).state, "claimed");
  } finally {
    await firstDb.omieSiom2MinimumGate.deleteMany({ where: { environment: "TST1" } });
    await firstDb.omieSiom2MinimumRule.deleteMany({ where: { environment: "TST1" } });
    await firstDb.omieSiom2MinimumSnapshot.deleteMany({ where: { environment: "TST1" } });
    await firstDb.$disconnect();
    await secondDb.$disconnect();
  }
});
