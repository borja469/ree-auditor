import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { OmieExclusionService, exclusionDecision, parse8100, type ExclusionRule } from "./omie-exclusion.service";
import { OmieSiom2ClientService } from "./omie-siom2-client.service";

const zone = "Europe/Madrid";
const row = (code: string, start: string, end: string, access = "AMBAS") =>
  `<x:Fila><x:Num n="CdConsult" v="${code}"/><x:Hor n="HoraIni" v="${start}"/><x:Hor n="HoraFin" v="${end}"/><x:Txt n="TipoAcceso" v="${access}"/></x:Fila>`;
const xml = (...rows: string[]) => `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:x="http://www.omel.es/Schemas"><s:Body><x:RespuestaEjecucionConsultaEncolumnada><x:CodConsulta v="8100"/>${rows.join("")}</x:RespuestaEjecucionConsultaEncolumnada></s:Body></s:Envelope>`;
const rule = (start: string, end: string, accessType = "AMBAS"): ExclusionRule => ({
  code: "5202", title: null, hourStart: start, hourEnd: end, accessType
});

test("real saved 8100 uses namespace/local name and preserves all rows", () => {
  const path = join(process.env.LOCALAPPDATA || "", "Temp", "omie-8100-execute-2026-11-12T13-39-51-035Z-6948.http-body.bin");
  const real = parse8100(readFileSync(path, "utf8"));
  assert.equal(real.length, 64);
  assert.deepEqual([...new Set(real.map((item) => item.accessType))], ["AMBAS"]);
  assert.deepEqual(parse8100(xml(row("5202", "10:00:00", "10:15:00", "Web Service"))), [rule("10:00:00", "10:15:00", "Web Service")]);
  assert.deepEqual(parse8100(xml(row("5202", "10:00:00", "10:15:00", "WS"))), [rule("10:00:00", "10:15:00", "WS")]);
  assert.throws(() => parse8100(xml(row("5202", "10:00:00", "10:15:00")).replace('v="8100"', 'v="8101"')), /no es una ejecución 8100/);
  assert.throws(() => parse8100('<s:Fault xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"/>'), /SOAP Fault/);
});

test("closed endpoints, margin, multiple and overnight intervals use explicit timezone and access", () => {
  const at = (time: string) => new Date(`2026-11-13T${time}+01:00`);
  const rules = [rule("10:00:00", "10:15:00"), rule("10:20:00", "10:30:00", "Web Service")];
  assert.equal(exclusionDecision(rules, "5202", at("09:59:59"), zone).allowed, true);
  assert.equal(exclusionDecision(rules, "5202", at("10:00:00"), zone).allowed, false);
  assert.equal(exclusionDecision(rules, "5202", at("10:15:00"), zone).allowed, false);
  assert.equal(exclusionDecision(rules, "5202", at("10:15:01"), zone).allowed, false);
  assert.equal(exclusionDecision(rules, "5202", at("10:15:02"), zone).allowed, true);
  assert.equal(exclusionDecision(rules, "5202", at("10:16:00"), zone).allowed, true);
  assert.equal(exclusionDecision(rules, "5202", at("10:25:00"), zone).continueAt?.toISOString(), at("10:30:02").toISOString());
  assert.equal(exclusionDecision([rule("10:00:00", "10:15:00", "Web")], "5202", at("10:05:00"), zone).allowed, true);
  assert.throws(() => exclusionDecision([rule("10:00:00", "10:15:00", "UNKNOWN")], "5202", at("10:05:00"), zone), /TipoAcceso 8100 no reconocido/);
  assert.equal(exclusionDecision([rule("10:00:00", "10:15:00", "UNKNOWN")], "5302", at("10:05:00"), zone).allowed, true);
  assert.throws(() => exclusionDecision([rule("25:00:00", "10:15:00")], "5202", at("10:05:00"), zone), /intervalo 8100 sin HoraIni\/HoraFin interpretable/);
  assert.equal(exclusionDecision([rule("25:00:00", "10:15:00")], "5302", at("10:05:00"), zone).allowed, true);
  assert.equal(exclusionDecision(rules, "5302", at("10:05:00"), zone).allowed, true);
  assert.equal(exclusionDecision([rule("23:50:00", "00:10:00")], "5202", at("00:05:00"), zone).allowed, false);
  // A minimum 8101 wait ending at 10:05 still lands inside 8100 and must defer again.
  assert.equal(exclusionDecision(rules, "5202", at("10:05:00"), zone).continueAt?.toISOString(), at("10:15:02").toISOString());
});

test("Madrid winter and summer use the send instant, closed endpoints and one-second local margin", () => {
  const rules = [rule("10:00:00", "10:15:00")];
  for (const [day, offset] of [["2026-01-15", "09"], ["2026-07-15", "08"]]) {
    assert.equal(exclusionDecision(rules, "5202", new Date(`${day}T${offset}:00:00Z`), zone).allowed, false);
    assert.equal(exclusionDecision(rules, "5202", new Date(`${day}T${offset}:15:01Z`), zone).allowed, false);
    assert.equal(exclusionDecision(rules, "5202", new Date(`${day}T${offset}:15:02Z`), zone).allowed, true);
    assert.equal(exclusionDecision(rules, "5202", new Date(`${day}T${offset}:05:00Z`), zone).continueAt?.toISOString(), `${day}T${offset}:15:02.000Z`);
  }
});

test("two instances share one refresh; changes during a wait and invalid replies preserve the last snapshot", async () => {
  require("dotenv").config({ path: "../../.env" });
  const firstDb = new PrismaClient(), secondDb = new PrismaClient();
  const environment = { environment: () => "T8A" } as never;
  const first = new OmieExclusionService(firstDb as never, environment);
  const second = new OmieExclusionService(secondDb as never, environment);
  const old = Buffer.from(xml(row("5202", "10:00:00", "10:15:00")));
  try {
    await first.saveSnapshot(old, "text/xml", null, undefined, undefined, new Date("2026-01-01T00:00:00Z"));
    let calls = 0;
    const fresh = Buffer.from(xml(row("5202", "10:00:00", "10:30:00")));
    const refresh = async (service: OmieExclusionService, token: string) => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      await service.saveSnapshot(fresh, "text/xml", null, token, undefined, new Date("2026-11-13T09:00:00Z"));
    };
    await Promise.all([
      first.ensureFresh(60_000, (token) => refresh(first, token), () => new Date("2026-11-13T09:00:01Z")),
      second.ensureFresh(60_000, (token) => refresh(second, token), () => new Date("2026-11-13T09:00:01Z"))
    ]);
    assert.equal(calls, 1);
    assert.equal((await firstDb.omieSiom2ExclusionRule.findMany({ where: { environment: "T8A" } })).length, 1);
    assert.deepEqual(Buffer.from((await firstDb.omieSiom2ExclusionSnapshot.findUniqueOrThrow({ where: { environment: "T8A" } })).originalBody), fresh);

    let clock = new Date("2026-11-13T09:05:00Z");
    let pauses = 0;
    const seen: string[] = [];
    await first.waitUntilAllowed("5202", zone, async () => undefined, (until) => seen.push(until.toISOString()),
      () => clock, async () => {
        pauses += 1;
        if (pauses === 1) {
          await first.saveSnapshot(Buffer.from(xml(row("5202", "10:00:00", "10:45:00"))), "text/xml");
          clock = new Date("2026-11-13T09:30:02Z");
        } else clock = new Date("2026-11-13T09:45:02Z");
      });
    assert.equal(seen[0], "2026-11-13T09:30:02.000Z");
    assert.equal(seen[seen.length - 1], "2026-11-13T09:45:02.000Z");
    assert.ok(pauses > 1);
    const saved = await firstDb.omieSiom2ExclusionSnapshot.findUniqueOrThrow({ where: { environment: "T8A" } });
    await assert.rejects(() => first.saveSnapshot(Buffer.from("<html/>"), "text/html"), /ejecución 8100 válida/);
    assert.deepEqual(Buffer.from((await firstDb.omieSiom2ExclusionSnapshot.findUniqueOrThrow({ where: { environment: "T8A" } })).originalBody), Buffer.from(saved.originalBody));
    const invalid = Buffer.from("<html/>");
    const attempt = await first.recordAttempt({ statusCode: 200, headers: { "content-type": "text/html" }, rawBody: invalid });
    await first.failAttempt(attempt, new Error("Respuesta 8100 inválida"));
    const failed = await firstDb.omieSiom2ExclusionAttempt.findUniqueOrThrow({ where: { id: attempt } });
    assert.deepEqual(Buffer.from(failed.originalBody), invalid);
    assert.equal(failed.acceptedAt, null);
    assert.match(failed.validationError ?? "", /inválida/);
    // A missing row only means it is absent from the latest accepted snapshot.
    await first.saveSnapshot(Buffer.from(xml()), "text/xml");
    assert.equal(await firstDb.omieSiom2ExclusionRule.count({ where: { environment: "T8A" } }), 0);
    assert.equal((await first.decision("5202", zone, clock)).allowed, true);
    const unknownAccess = "unknown-".repeat(10);
    await first.saveSnapshot(Buffer.from(xml(row("5202", "10:00:00", "10:15:00", unknownAccess))), "text/xml");
    assert.equal((await firstDb.omieSiom2ExclusionRule.findFirstOrThrow({ where: { environment: "T8A" } })).accessType, unknownAccess);
    await assert.rejects(() => first.decision("5202", zone, clock), /TipoAcceso 8100 no reconocido/);
    assert.equal((await first.decision("5302", zone, clock)).allowed, true);
  } finally {
    await firstDb.omieSiom2ExclusionAttempt.deleteMany({ where: { environment: "T8A" } });
    await firstDb.omieSiom2ExclusionRule.deleteMany({ where: { environment: "T8A" } });
    await firstDb.omieSiom2ExclusionSnapshot.deleteMany({ where: { environment: "T8A" } });
    await Promise.all([firstDb.$disconnect(), secondDb.$disconnect()]);
  }
});

test("8100 refresh uses its known payload directly, records raw bytes first, and never generates a catalogue", async () => {
  const prior = Object.fromEntries(["OMIE_SIOM2_8100_BLOCK_ENABLED", "OMIE_SIOM2_8100_ON_DEMAND_ENABLED",
    "OMIE_SIOM2_8100_MAX_AGE_SECONDS", "OMIE_SIOM2_8100_TIME_ZONE", "OMIE_SIOM2_8101_ON_DEMAND_ENABLED"]
    .map((key) => [key, process.env[key]]));
  Object.assign(process.env, {
    OMIE_SIOM2_8100_BLOCK_ENABLED: "true", OMIE_SIOM2_8100_ON_DEMAND_ENABLED: "true",
    OMIE_SIOM2_8100_MAX_AGE_SECONDS: "60", OMIE_SIOM2_8100_TIME_ZONE: "Europe/Madrid",
    OMIE_SIOM2_8101_ON_DEMAND_ENABLED: "true"
  });
  try {
    const events: string[] = [];
    const body = Buffer.from(xml(row("5202", "10:00:00", "10:15:00")));
    const service = new OmieSiom2ClientService({} as never, {} as never, {} as never, undefined, {
      ensureFresh: async (_age: number, refresh: (token: string) => Promise<void>) => refresh("token"),
      recordAttempt: async (response: { rawBody: Buffer }) => { assert.deepEqual(response.rawBody, body); events.push("raw-saved"); return "attempt"; },
      saveSnapshot: async (raw: Buffer) => { assert.deepEqual(raw, body); events.push("validated"); },
      failAttempt: async () => { throw new Error("unexpected validation failure"); }
    } as never);
    (service as any).ensureMinimumFreshness = async () => { events.push("8101-checked"); };
    (service as any).invokeRaw = async (name: string, payload: string) => {
      assert.equal(name, "ServicioEjecucionConsultaEncolumnada");
      assert.equal(payload, '<MensajeEjecucionConsulta><CodConsulta v="8100"/><Parametros/></MensajeEjecucionConsulta>');
      events.push("8100-transport");
      return { statusCode: 200, headers: { "content-type": "text/xml" }, rawBody: body };
    };
    (service as any).generarCatalogoConsultas = () => { throw new Error("catalogue regeneration"); };
    (service as any).obtenerConsultaCatalogo = () => { throw new Error("configuration lookup"); };
    await (service as any).ensureExclusionFreshness();
    assert.deepEqual(events, ["8101-checked", "8100-transport", "raw-saved", "validated"]);
  } finally {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test("common POST stops after an 8101 wait that ends inside 8100, without sending or reserving", async () => {
  const prior = Object.fromEntries(["OMIE_SIOM2_8100_BLOCK_ENABLED", "OMIE_SIOM2_8100_ON_DEMAND_ENABLED",
    "OMIE_SIOM2_8100_MAX_AGE_SECONDS", "OMIE_SIOM2_8100_TIME_ZONE", "OMIE_SIOM2_8101_ON_DEMAND_ENABLED"]
    .map((key) => [key, process.env[key]]));
  Object.assign(process.env, { OMIE_SIOM2_8100_BLOCK_ENABLED: "true", OMIE_SIOM2_8100_ON_DEMAND_ENABLED: "true",
    OMIE_SIOM2_8100_MAX_AGE_SECONDS: "60", OMIE_SIOM2_8100_TIME_ZONE: zone, OMIE_SIOM2_8101_ON_DEMAND_ENABLED: "true" });
  try {
    const events: string[] = [];
    let decisions = 0;
    const minimum = {
      waitForRetryBarrier: async () => undefined,
      waitForTurn: async (_code: string, _identity: unknown, _timeout: number, onWait: (date: Date) => void, beforeReserve: () => Promise<void>) => {
        onWait(new Date("2026-11-13T09:05:00Z")); // 8101 wait finishes inside the 8100 interval.
        await beforeReserve();
        events.push("reserved");
        return { token: `token-${events.length}`, environment: "TEST", code: "5202", keys: [] };
      },
      cancelBeforeSend: async () => { events.push("cancelled"); },
      finish: async () => { events.push("finished"); }, extendPending: async () => undefined,
      isFresh: async () => true
    };
    const exclusion = {
      waitUntilAllowed: async (_code: string, _zone: string, ensure: () => Promise<void>, onWait: (date: Date) => void) => {
        await ensure(); onWait(new Date("2026-11-13T09:15:02Z")); events.push("exclusion-waited");
      },
      isFresh: async () => true,
      decision: async () => { decisions += 1; return { allowed: false, continueAt: new Date("2026-11-13T09:15:02Z") }; }
    };
    const service = new OmieSiom2ClientService({} as never, {} as never, {} as never, minimum as never, exclusion as never);
    (service as any).readConfig = () => ({ endpoint: "https://example.invalid/router", appId: "fictional", timeoutMs: 1_000, dnsServers: [] });
    (service as any).getAgent = () => { (service as any).minimumIdentity = { agentCode: "fictional", certificateFingerprint: "a".repeat(64) }; return {}; };
    (service as any).ensureMinimumFreshness = async () => undefined;
    (service as any).ensureExclusionFreshness = async () => undefined;
    (service as any).executeRequestOnce = async () => {
      events.push("post"); return { statusCode: 200, headers: {}, body: "<ok/>", rawBody: Buffer.from("<ok/>") };
    };
    await assert.rejects(() => service.request({ method: "POST", body: '<MensajeEjecucionConsulta><CodConsulta v="5202"/></MensajeEjecucionConsulta>' }),
      (error: any) => error.code === "5202" && error.nextAllowedAt.toISOString() === "2026-11-13T09:15:02.000Z");
    assert.equal(decisions, 1);
    assert.equal(events.filter((event) => event === "post").length, 0);
    assert.equal(events.filter((event) => event === "reserved").length, 0);
  } finally {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test("8100 becoming active after reservation cancels it before any POST", async () => {
  const keys = ["OMIE_SIOM2_8100_BLOCK_ENABLED", "OMIE_SIOM2_8100_ON_DEMAND_ENABLED",
    "OMIE_SIOM2_8100_MAX_AGE_SECONDS", "OMIE_SIOM2_8100_TIME_ZONE", "OMIE_SIOM2_8101_ON_DEMAND_ENABLED"];
  const prior = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, { OMIE_SIOM2_8100_BLOCK_ENABLED: "true", OMIE_SIOM2_8100_ON_DEMAND_ENABLED: "true",
    OMIE_SIOM2_8100_MAX_AGE_SECONDS: "60", OMIE_SIOM2_8100_TIME_ZONE: zone, OMIE_SIOM2_8101_ON_DEMAND_ENABLED: "true" });
  try {
    let decisions = 0, cancelled = 0, posts = 0;
    const minimum = {
      waitForRetryBarrier: async () => undefined,
      waitForTurn: async (_code: string, _identity: unknown, _timeout: number, _onWait: unknown, beforeReserve: () => Promise<void>) => {
        await beforeReserve(); return { token: "reserved", environment: "TEST", code: "5202", keys: [] };
      },
      cancelBeforeSend: async () => { cancelled += 1; }, isFresh: async () => true
    };
    const exclusion = { isFresh: async () => true,
      decision: async () => ++decisions === 1 ? { allowed: true } :
        { allowed: false, continueAt: new Date("2026-11-13T09:15:02Z") } };
    const service = new OmieSiom2ClientService({} as never, {} as never, {} as never, minimum as never, exclusion as never);
    (service as any).readConfig = () => ({ endpoint: "https://example.invalid/router", appId: "fictional", timeoutMs: 1_000, dnsServers: [] });
    (service as any).getAgent = () => { (service as any).minimumIdentity = { agentCode: "fictional", certificateFingerprint: "a".repeat(64) }; return {}; };
    (service as any).ensureMinimumFreshness = async () => undefined;
    (service as any).ensureExclusionFreshness = async () => undefined;
    (service as any).executeRequestOnce = async () => { posts += 1; throw new Error("unexpected POST"); };
    await assert.rejects(() => service.request({ method: "POST", body: '<MensajeEjecucionConsulta><CodConsulta v="5202"/></MensajeEjecucionConsulta>' }),
      (error: any) => error.code === "5202");
    assert.equal(decisions, 2);
    assert.equal(cancelled, 1);
    assert.equal(posts, 0);
  } finally {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test("activation requires an explicit IANA timezone and age policy", () => {
  const keys = ["OMIE_SIOM2_8100_BLOCK_ENABLED", "OMIE_SIOM2_8100_ON_DEMAND_ENABLED",
    "OMIE_SIOM2_8100_MAX_AGE_SECONDS", "OMIE_SIOM2_8100_TIME_ZONE", "OMIE_SIOM2_8101_ON_DEMAND_ENABLED"];
  const prior = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    Object.assign(process.env, { OMIE_SIOM2_8100_BLOCK_ENABLED: "true", OMIE_SIOM2_8100_ON_DEMAND_ENABLED: "true",
      OMIE_SIOM2_8100_MAX_AGE_SECONDS: "60", OMIE_SIOM2_8101_ON_DEMAND_ENABLED: "true" });
    delete process.env.OMIE_SIOM2_8100_TIME_ZONE;
    assert.throws(() => new OmieSiom2ClientService({} as never, {} as never, {} as never), /TIME_ZONE/);
    process.env.OMIE_SIOM2_8100_TIME_ZONE = "not-a-zone";
    assert.throws(() => new OmieSiom2ClientService({} as never, {} as never, {} as never), /zona IANA válida/);
    process.env.OMIE_SIOM2_8100_TIME_ZONE = zone;
    delete process.env.OMIE_SIOM2_8100_MAX_AGE_SECONDS;
    assert.throws(() => new OmieSiom2ClientService({} as never, {} as never, {} as never), /MAX_AGE_SECONDS/);
  } finally {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
