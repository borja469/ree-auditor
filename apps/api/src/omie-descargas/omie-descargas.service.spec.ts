import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAutomationDownloadDates, buildDailyBulkTasks, claimDownloadIdForResult, OmieDescargasService } from "./omie-descargas.service";
import { mapIncrementos, OmieProgramasService } from "../omie-programas/omie-programas.service";
import { deliveryDayClosed, isFinalDeliverySnapshot } from "./omie-delivery-policy";

void describe("omie descargas automatizacion", () => {
  void it("cierra el día de entrega desde las 06:00 de Madrid, también en cambio horario", () => {
    assert.equal(deliveryDayClosed("2026-03-28", new Date("2026-03-29T03:59:00Z")), false);
    assert.equal(deliveryDayClosed("2026-03-28", new Date("2026-03-29T04:00:00Z")), true);
    assert.equal(deliveryDayClosed("2026-10-24", new Date("2026-10-25T04:59:00Z")), false);
    assert.equal(deliveryDayClosed("2026-10-24", new Date("2026-10-25T05:00:00Z")), true);
    assert.equal(isFinalDeliverySnapshot("2026-12-16", new Date("2026-12-16T18:00:00Z")), false);
    assert.equal(isFinalDeliverySnapshot("2026-12-16", new Date("2026-12-17T05:00:00Z")), true);
  });
  void it("aplica la política a las tres consultas y deja de forzar los días cerrados", async () => {
    const sent: Array<{ code: string; force?: boolean; deliveryPending?: boolean; deliveryPolicy?: boolean }> = [];
    const capture = (code: string) => async (_date: string, options: { force?: boolean; deliveryPending?: boolean; deliveryPolicy?: boolean }) => {
      sent.push({ code, ...options });
      return { message: "Descarga procesada", download: { id: "download" } };
    };
    const claims = { claim: async () => ({ acquired: true, row: {} }), run: async (_row: unknown, action: () => Promise<unknown>) => action() };
    const service = new OmieDescargasService({ omieAutomationConfig: { findUnique: async () => null } } as never,
      { sincronizarIncrementos: capture("5219") } as never,
      { sincronizarXbid: capture("4125") } as never,
      { descargarHistorico: async (from: string, _to: string, options: { force?: boolean; deliveryPending?: boolean; deliveryPolicy?: boolean }) => capture("4121")(from, options) } as never,
      {} as never, undefined, claims as never);
    (service as any).buildExecutionResponse = async (message: string) => ({ message, download: { id: "download" } });
    const policy = { force: true, skipProcessed: true, alwaysDownloadCodes: [], pendingDeliveryCodes: ["4121", "4125", "5219"] as const, automation: true };
    for (const date of ["2099-12-17", "2020-12-17"]) {
      await service.ejecutarDescarga({ codigoOmie: "4121", fechaDesde: date, fechaHasta: date }, { ...policy, pendingDeliveryCodes: [...policy.pendingDeliveryCodes] });
      await service.ejecutarDescarga({ codigoOmie: "4125", fecha: date }, { ...policy, pendingDeliveryCodes: [...policy.pendingDeliveryCodes] });
      await service.ejecutarDescarga({ codigoOmie: "5219", fecha: date }, { ...policy, pendingDeliveryCodes: [...policy.pendingDeliveryCodes] });
    }
    assert.deepEqual(sent.map(({ code, force, deliveryPending, deliveryPolicy }) => ({ code, force, deliveryPending, deliveryPolicy })), [
      ...["4121", "4125", "5219"].map((code) => ({ code, force: true, deliveryPending: true, deliveryPolicy: true })),
      ...["4121", "4125", "5219"].map((code) => ({ code, force: false, deliveryPending: false, deliveryPolicy: true }))
    ]);
  });
  void it("no intenta guardar el identificador compuesto REER en la columna UUID de reclamaciones", () => {
    assert.equal(claimDownloadIdForResult("9230", "reer-official:2026-11-18:1:STROM"), undefined);
    const id = "8360bf7d-0235-4278-b849-8bdbf0c4a143";
    assert.equal(claimDownloadIdForResult("5302", id), id);
    assert.throws(() => claimDownloadIdForResult("5608", "reer-official:2026-11-18:1:STROM"), /incompatible/);
  });
  void it("incluye PVD y PHF de compra y venta una sola vez por unidad, con precios compartidos", () => {
    const tasks = buildDailyBulkTasks("2026-10-16");
    const programs = tasks.filter((item) => item.modulo === "Programas");
    assert.equal(programs.length, 10);
    for (const unit of ["STROC01", "STRRE01"]) {
      const own = programs.filter((item) => item.uOfertante === unit);
      assert.equal(own.length, 5);
      assert.deepEqual(own.map((item) => item.sesion), [null, "01", "02", "03", null]);
      assert.ok(own.every((item) => item.request.uOfertante === unit));
    }
    assert.equal(tasks.filter((item) => item.codigoOmie === "5202").length, 1);
    assert.equal(tasks.filter((item) => item.codigoOmie === "5219").length, 2);
    assert.deepEqual(tasks.filter((item) => item.codigoOmie === "5603").map((item) => item.sesion), ["01", "02", "03"]);
  });

  void it("bloquea descargas manuales de sesiones retiradas antes de reclamar o consultar OMIE", async () => {
    const service = new OmieDescargasService({} as never, {} as never, {} as never, {} as never, {} as never);
    for (const codigoOmie of ["5608", "5603"] as const) {
      for (const sesion of ["4", "05", "06", "07"]) {
        await assert.rejects(() => service.ejecutarDescarga({ codigoOmie, fecha: "2026-12-03", sesion }), /Solo se permiten las sesiones intradiarias 01, 02 y 03/);
      }
    }
  });

  void it("la descarga forzada omite procesadas por defecto y permite actualizar al desmarcar la opción", async () => {
    const sent: boolean[] = [];
    const prisma = { omieAutomationConfig: { findUnique: async () => null, upsert: async () => ({ skipProcessed: true }) } };
    const prices = { sincronizarMercadoDiario: async (_fecha: string, options: { force?: boolean }) => {
      sent.push(Boolean(options.force));
      return { message: options.force ? "Actualizada" : "Ya existe descarga procesada", download: { id: "download" } };
    } };
    const claims = {
      claim: async () => ({ acquired: true, row: {} }),
      run: async (_row: unknown, action: () => Promise<unknown>) => action()
    };
    const service = new OmieDescargasService(prisma as never, {} as never, prices as never, {} as never, {} as never,
      undefined, claims as never);
    (service as any).buildExecutionResponse = async (message: string) => ({ message, download: { id: "download" } });
    const request = { codigoOmie: "5202" as const, fecha: "2026-12-03" };
    assert.equal((await service.ejecutarDescarga(request, { force: true })).message, "Ya existe descarga procesada");
    assert.equal((await service.ejecutarDescarga(request, { force: true, skipProcessed: false })).message, "Actualizada");
    assert.deepEqual(sent, [false, true]);
  });

  void it("descarga siempre las consultas exceptuadas aunque se omitan las procesadas", async () => {
    const sent: boolean[] = [];
    const prisma = { omieAutomationConfig: { findUnique: async () => null, upsert: async () => ({ skipProcessed: true, alwaysDownloadCodes: ["4121", "4125"] }) } };
    const prices = { sincronizarXbid: async (_fecha: string, options: { force?: boolean }) => {
      sent.push(Boolean(options.force));
      return { message: "Actualizada", download: { id: "download" } };
    } };
    const claims = {
      claim: async () => ({ acquired: true, row: {} }),
      run: async (_row: unknown, action: () => Promise<unknown>) => action()
    };
    const service = new OmieDescargasService(prisma as never, {} as never, prices as never, {} as never, {} as never,
      undefined, claims as never);
    (service as any).buildExecutionResponse = async (message: string) => ({ message, download: { id: "download" } });
    await service.ejecutarDescarga({ codigoOmie: "4125", fecha: "2026-12-03" }, { force: true, skipProcessed: true });
    await service.ejecutarDescarga({ codigoOmie: "4125", fecha: "2026-12-03" },
      { force: true, skipProcessed: true, alwaysDownloadCodes: [] });
    assert.deepEqual(sent, [true, false]);
  });

  void it("contabiliza como omitidas las tareas ya procesadas en un trabajo forzado", async () => {
    const prisma = { omieAutomationConfig: { upsert: async () => ({ skipProcessed: true }) } };
    const service = new OmieDescargasService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    (service as any).ejecutarDescarga = async (request: { codigoOmie: string }) => ({
      message: request.codigoOmie === "9230" ? "Ya existe REER oficial 9230 procesado" : "Ya existe descarga procesada",
      download: { id: "download", estado: "PROCESADO", registros: 1 }
    });
    const result = await service.descargarTodoElDia({ fecha: "2026-12-03" }, { force: true });
    assert.equal(result.totalConsultas, 17);
    assert.equal(result.omitidas, 17);
    assert.equal(result.totalConsultasEjecutadas, 0);
  });

  void it("convierte Inc1, Inc2 e Inc3 de potencia a energia sin redondeo de origen", () => {
    const rows = mapIncrementos({ filas: [
      { Periodo: "1", Inc1: "0", Inc2: "39,2", Inc3: "-0,4" },
      { Periodo: "2", Inc1: "", Inc2: "0", Inc3: "" }
    ] } as never);
    assert.deepEqual(rows, [
      { periodo: 1, inc1MWh: 0, inc2MWh: 9.8, inc3MWh: -0.1 },
      { periodo: 2, inc1MWh: null, inc2MWh: 0, inc3MWh: null }
    ]);
  });

  void it("guarda 5219 por unidad y periodo en la descarga comun", async () => {
    const saved: Array<Record<string, unknown>> = [];
    const download = { id: "download", tipoDocumento: "INC", fechaPrograma: new Date("2026-10-29T00:00:00Z"),
      sesion: null, version: 1, uOfertante: "STROC01", fechaDescarga: new Date(), estado: "DESCARGANDO",
      registros: 0, hashContenido: null, nombreFichero: null, mensajeError: null, createdAt: new Date(), updatedAt: new Date() };
    const tx = {
      omieIncremento: { deleteMany: async () => ({}), createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => { saved.push(...data); return { count: data.length }; } },
      omieDownload: { update: async ({ data }: { data: Record<string, unknown> }) => ({ ...download, ...data }) }
    };
    const prisma = {
      omieDownload: { findFirst: async () => null, create: async () => download, update: tx.omieDownload.update },
      $transaction: async (callback: (value: typeof tx) => Promise<unknown>) => callback(tx)
    };
    const client = { ejecutarConsultaEncolumnada: async (code: string, params: Record<string, string>) => {
      assert.equal(code, "5219");
      assert.deepEqual(params, { UOfertante: "STROC01", Fecha: "2026-10-29", UMedida: "P" });
      return { statusCode: 200, serviceName: "ServicioEjecucionConsultaEncolumnada",
        filas: [{ Periodo: "1", Inc1: "0", Inc2: "39,2", Inc3: "0" }],
        xml: `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:o="http://www.omel.es/Schemas"><s:Body><o:ServicioEjecucionConsultaEncolumnadaResponse><o:EjecucionConsultaEncolumnada><o:RespuestaEjecucionConsultaEncolumnada><o:CodConsulta v="5219"/><o:Parametros><o:Fec n="Fecha" v="2026-10-29"/><o:Uni n="UOfertante" v="STROC01"/><o:Med n="UMedida" v="P"/></o:Parametros><o:Fila><o:Num n="Periodo" v="1"/></o:Fila></o:RespuestaEjecucionConsultaEncolumnada></o:EjecucionConsultaEncolumnada></o:ServicioEjecucionConsultaEncolumnadaResponse></s:Body></s:Envelope>` };
    } };
    const result = await new OmieProgramasService(prisma as never, client as never).sincronizarIncrementos("2026-10-29");
    assert.equal(result.download.estado, "PROCESADO");
    assert.equal(result.download.registros, 1);
    assert.equal(saved[0].uOfertante, "STROC01");
    assert.equal(String(saved[0].inc2MWh), "9.8");
  });

  void it("incluye manana mas los dias hacia atras configurados", () => {
    const referenceDate = new Date("2026-07-01T10:00:00.000Z");

    assert.deepEqual(buildAutomationDownloadDates(3, referenceDate), [
      "2026-07-02",
      "2026-07-01",
      "2026-06-30",
      "2026-06-29"
    ]);
  });

  void it("solo una instancia reclama una sesion automatica compartida", async () => {
    let lastRunKey: string | null = null;
    const prisma = { omieAutomationConfig: { updateMany: async ({ where, data }: any) => {
      const eligible = where.OR.some((condition: any) => condition.lastRunKey === null ? lastRunKey === null : lastRunKey !== condition.lastRunKey.not);
      if (!eligible) return { count: 0 };
      lastRunKey = data.lastRunKey;
      return { count: 1 };
    } } };
    const first = new OmieDescargasService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    const second = new OmieDescargasService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    assert.deepEqual(await Promise.all([
      first.tryClaimAutomationRun("2026-11-12-06:00"),
      second.tryClaimAutomationRun("2026-11-12-06:00")
    ]), [true, false]);
  });
});
