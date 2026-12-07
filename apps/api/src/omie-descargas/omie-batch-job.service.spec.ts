import assert from "node:assert/strict";
import test from "node:test";
import { OmieBatchJobService } from "./omie-batch-job.service";
import { buildDailyBulkTasks } from "./omie-descargas.service";

function fakeDatabase() {
  const rows: any[] = [];
  const matches = (row: any, where: any) => Object.entries(where ?? {}).every(([key, value]) => {
    if (key === "leaseUntil") {
      const condition = value as { gt?: Date; lt?: Date };
      return condition.gt ? row.leaseUntil > condition.gt : row.leaseUntil < condition.lt!;
    }
    if (key === "status" && typeof value === "object") return (value as { in: string[] }).in.includes(row.status);
    return row[key] === value;
  });
  return { rows, prisma: { omieBatchJob: {
    findFirst: async ({ where }: any) => rows.find((row) => matches(row, where)) ?? null,
    findMany: async ({ where }: any) => rows.filter((row) => matches(row, where)),
    count: async ({ where }: any) => rows.filter((row) => matches(row, where)).length,
    create: async ({ data }: any) => {
      const row = { ...data, id: String(rows.length + 1), status: "PENDING", completed: 0,
        results: [], summary: null, current: null, createdAt: new Date(), leaseUntil: null };
      rows.push(row);
      return row;
    },
    updateMany: async ({ where, data }: any) => {
      const found = rows.filter((row) => matches(row, where));
      found.forEach((row) => Object.assign(row, data));
      return { count: found.length };
    }
  } } };
}

test("day job returns immediately, persists each result and finishes without HTTP waiting", async () => {
  const { rows, prisma } = fakeDatabase();
  const fecha = "2026-11-30";
  const downloads = { obtenerAutomatizacion: async () => ({ skipProcessed: true }), descargarTodoElDia: async (_request: unknown, options: any) => {
    const tasks = buildDailyBulkTasks(fecha);
    for (const task of tasks) {
      await options.onStartItem(task);
      await options.onItem({ codigoOmie: task.codigoOmie, modulo: task.modulo, consulta: task.consulta,
        sesion: task.sesion, uOfertante: task.uOfertante, estado: "SIN_DATOS", registros: 0,
        mensaje: "Sin datos", downloadId: null });
    }
    return { fecha, totalConsultas: tasks.length, errores: 0, resultados: [] };
  } };
  const service = new OmieBatchJobService(prisma as never,
    { requireProfile: () => ({ environment: "TEST" }), status: () => ({ active: "TEST" }) } as never, downloads as never);
  const initial = await service.enqueueDay(fecha, false);
  assert.equal(initial.total, buildDailyBulkTasks(fecha).length);
  for (let attempt = 0; attempt < 50 && rows[0].status !== "COMPLETED"; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(rows[0].status, "COMPLETED");
  assert.equal(rows[0].completed, rows[0].total);
  assert.equal(rows[0].results.length, rows[0].total);
  assert.equal(rows[0].current, null);
});

test("duplicate pending day request uses the existing job", async () => {
  const { rows, prisma } = fakeDatabase();
  const service = new OmieBatchJobService(prisma as never,
    { requireProfile: () => ({ environment: "TEST" }), status: () => ({ active: "TEST" }) } as never,
    { obtenerAutomatizacion: async () => ({ skipProcessed: true }) } as never);
  (service as any).tick = async () => undefined;
  const first = await service.enqueueDay("2026-11-30", true);
  const second = await service.enqueueDay("2026-11-30", true);
  assert.equal(first.id, second.id);
  assert.equal(rows.length, 1);
});

test("automation captures the saved skip preference when enqueued", async () => {
  const { rows, prisma } = fakeDatabase();
  const service = new OmieBatchJobService(prisma as never,
    { requireProfile: () => ({ environment: "TEST" }), status: () => ({ active: "TEST" }) } as never,
    { obtenerAutomatizacion: async () => ({ skipProcessed: false }) } as never);
  (service as any).tick = async () => undefined;
  await service.enqueueAutomation("06:00", 3, "2026-12-03-06:00");
  assert.equal(rows[0].request.skipProcessed, false);
});

test("queued downloads capture the always-download list", async () => {
  const { rows, prisma } = fakeDatabase();
  const service = new OmieBatchJobService(prisma as never,
    { requireProfile: () => ({ environment: "TEST" }), status: () => ({ active: "TEST" }) } as never,
    { obtenerAutomatizacion: async () => ({ skipProcessed: true, alwaysDownloadCodes: ["4121", "4125"] }) } as never);
  (service as any).tick = async () => undefined;
  await service.enqueueDay("2026-11-30", true);
  assert.deepEqual(rows[0].request.alwaysDownloadCodes, ["4121", "4125"]);
  await service.enqueueAutomation("06:00", 3, "2026-12-03-06:00");
  assert.deepEqual(rows[1].request.alwaysDownloadCodes, ["4121", "4125"]);
});

test("expired running job is interrupted and never automatically resent", async () => {
  const { rows, prisma } = fakeDatabase();
  rows.push({ id: "old", environment: "TEST", status: "RUNNING", leaseUntil: new Date(0),
    completed: 3, results: [{ fecha: "2026-11-30" }] });
  const service = new OmieBatchJobService(prisma as never,
    { requireProfile: () => ({ environment: "TEST" }), status: () => ({ active: "TEST" }) } as never, {} as never);
  await (service as any).interruptExpired("TEST");
  assert.equal(rows[0].status, "INTERRUPTED");
  assert.equal(rows[0].completed, 3);
  assert.match(rows[0].error, /revisión/);
});
