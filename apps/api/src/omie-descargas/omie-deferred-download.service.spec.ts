import assert from "node:assert/strict";
import test from "node:test";
import { OmieDeferredDownloadService } from "./omie-deferred-download.service";
import { OmieDescargasSchedulerService } from "./omie-descargas-scheduler.service";
import { OmieDescargasService } from "./omie-descargas.service";
import { OmieExclusionDeferredError } from "../omie-siom2/omie-exclusion.service";
import { OmiePreciosService } from "../omie-precios/omie-precios.service";
import { OmieDownloadEstado } from "@prisma/client";

test("deferred 8100 tasks are scoped by environment and claimed once across instances", async () => {
  const rows: any[] = [];
  const prisma = { omieDeferredDownload: {
    findUnique: async ({ where }: any) => rows.find((row) => row.environment === where.environment_requestKey.environment && row.requestKey === where.environment_requestKey.requestKey) ?? null,
    findUniqueOrThrow: async ({ where }: any) => rows.find((row) => row.id === where.id || (row.environment === where.environment_requestKey?.environment && row.requestKey === where.environment_requestKey?.requestKey)),
    create: async ({ data }: any) => { const row = { ...data, id: String(rows.length + 1), status: "PENDING", claimUntil: null, attempts: 0 }; rows.push(row); return row; },
    findMany: async ({ where }: any) => rows.filter((row) => row.environment === where.environment && row.runAfter <= where.runAfter.lte &&
      (row.status === "PENDING" || (row.status === "RUNNING" && row.claimUntil <= where.runAfter.lte))),
    updateMany: async ({ where, data }: any) => {
      const row = rows.find((item) => item.id === where.id && item.environment === where.environment && item.runAfter <= where.runAfter.lte && item.status === "PENDING");
      if (!row) return { count: 0 };
      Object.assign(row, data, { attempts: row.attempts + 1 });
      return { count: 1 };
    }
  } };
  const env = (environment: string) => ({ requireProfile: () => ({ environment, agentCode: "TEST_AGENT" }) });
  const first = new OmieDeferredDownloadService(prisma as never, env("TEST") as never);
  const second = new OmieDeferredDownloadService(prisma as never, env("TEST") as never);
  const prod = new OmieDeferredDownloadService(prisma as never, env("PROD") as never);
  const request = { codigoOmie: "5202" as const, fecha: "2026-11-12" };
  const due = new Date("2026-11-16T11:00:00Z");
  await first.enqueue(request, due);
  await prod.enqueue(request, due);
  assert.equal(rows.length, 2);
  assert.equal(await first.claimDue(new Date("2026-11-16T10:59:59Z")), null);
  const claims = await Promise.all([first.claimDue(due), second.claimDue(due)]);
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal(claims.find(Boolean)?.environment, "TEST");
  assert.equal((await prod.claimDue(due))?.environment, "PROD");
});

test("scheduler does not execute deferred tasks while automation is disabled", async () => {
  let claims = 0;
  const scheduler = new OmieDescargasSchedulerService({ obtenerAutomatizacion: async () => ({ active: false }) } as never,
    { requireProfile: () => ({ environment: "TEST" }) } as never,
    { claimDue: async () => { claims += 1; return null; } } as never);
  await (scheduler as any).tick();
  assert.equal(claims, 0);
});

test("expired deferred execution is not reclaimed automatically", async () => {
  const row = { id: "old", environment: "TEST", runAfter: new Date("2026-11-12"),
    status: "RUNNING", claimUntil: new Date("2026-11-13"), requestKey: "key" };
  const prisma = { omieDeferredDownload: {
    findMany: async ({ where }: any) => row.status === where.status ? [row] : [],
    updateMany: async () => { throw new Error("No debe reejecutarse la tarea caducada."); }
  } };
  const service = new OmieDeferredDownloadService(prisma as never,
    { requireProfile: () => ({ environment: "TEST" }) } as never);
  assert.equal(await service.claimDue(new Date("2026-11-14")), null);
});

test("startup marks expired deferred work interrupted without claiming or sending", async () => {
  let update: any;
  const service = new OmieDeferredDownloadService({ omieDeferredDownload: {
    updateMany: async (input: any) => { update = input; return { count: 1 }; }
  } } as never, { status: () => ({ active: "TEST" }) } as never);
  await service.onModuleInit();
  assert.equal(update.where.environment, "TEST");
  assert.equal(update.where.status, "RUNNING");
  assert.equal(update.data.status, "INTERRUPTED");
});

test("manual bulk reports 8100 blocks; automatic bulk queues them without recording failures", async () => {
  const queued: unknown[] = [];
  const blocked = async () => { throw new OmieExclusionDeferredError("5202", new Date("2026-11-16T11:00:02Z"), "Europe/Madrid"); };
  const service = new OmieDescargasService({ omieAutomationConfig: { findUnique: async () => null } } as never,
    { sincronizarPvd: blocked, sincronizarPhf: blocked, sincronizarIncrementos: blocked } as never,
    { sincronizarMercadoDiario: blocked, sincronizarMercadoIntradiario: blocked, sincronizarXbid: blocked } as never,
    { descargarHistorico: blocked } as never, { sincronizarOficial9230: blocked } as never,
    { enqueue: async (request: unknown) => { queued.push(request); } } as never,
    { claim: async () => ({ acquired: true, row: {} }), run: async (_row: unknown, action: () => Promise<unknown>) => action() } as never);
  const manual = await service.descargarTodoElDia({ fecha: "2026-11-12" });
  assert.equal(manual.bloqueadas, manual.totalConsultas);
  assert.equal(manual.errores, 0);
  assert.equal(manual.totalConsultasEjecutadas, 0);
  assert.equal(queued.length, 0);
  const automatic = await service.descargarTodoElDia({ fecha: "2026-11-12" }, { deferExcluded: true });
  assert.equal(automatic.aplazadas, automatic.totalConsultas);
  assert.equal(automatic.errores, 0);
  assert.equal(queued.length, automatic.totalConsultas);
});

test("blocked forced download keeps the prior processed price metadata", async () => {
  const prior = { id: "saved", estado: OmieDownloadEstado.PROCESADO, fechaDescarga: new Date("2026-11-12T12:00:00Z"),
    registros: 24, hashContenido: "previous-hash", mensajeError: null };
  let current = { ...prior };
  const prisma = { omieAutomationConfig: { findUnique: async () => null }, omiePriceDownload: {
    findFirst: async () => current,
    update: async ({ data }: any) => { current = { ...current, ...data }; return current; }
  } };
  const client = { ejecutarConsultaEncolumnada: async () => { throw new OmieExclusionDeferredError("5202", new Date("2026-11-16T11:00:02Z"), "Europe/Madrid"); } };
  await assert.rejects(() => new OmiePreciosService(prisma as never, client as never).sincronizarMercadoDiario("2026-11-12", { force: true }),
    (error: any) => error.code === "5202");
  assert.equal(current.estado, OmieDownloadEstado.PROCESADO);
  assert.equal(current.registros, 24);
  assert.equal(current.hashContenido, "previous-hash");
  assert.equal(current.fechaDescarga.toISOString(), "2026-11-12T12:00:00.000Z");
});
