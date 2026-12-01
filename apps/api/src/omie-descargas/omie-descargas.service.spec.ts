import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAutomationDownloadDates, buildDailyBulkTasks, claimDownloadIdForResult, OmieDescargasService } from "./omie-descargas.service";
import { mapIncrementos, OmieProgramasService } from "../omie-programas/omie-programas.service";

void describe("omie descargas automatizacion", () => {
  void it("no intenta guardar el identificador compuesto REER en la columna UUID de reclamaciones", () => {
    assert.equal(claimDownloadIdForResult("9230", "reer-official:2026-11-18:1:STROM"), undefined);
    const id = "8360bf7d-0235-4278-b849-8bdbf0c4a143";
    assert.equal(claimDownloadIdForResult("5302", id), id);
    assert.throws(() => claimDownloadIdForResult("5608", "reer-official:2026-11-18:1:STROM"), /incompatible/);
  });
  void it("incluye PVD y PHF de compra y venta una sola vez por unidad, con precios compartidos", () => {
    const tasks = buildDailyBulkTasks("2026-10-16");
    const programs = tasks.filter((item) => item.modulo === "Programas");
    assert.equal(programs.length, 18);
    for (const unit of ["STROC01", "STRRE01"]) {
      const own = programs.filter((item) => item.uOfertante === unit);
      assert.equal(own.length, 9);
      assert.deepEqual(own.map((item) => item.sesion), [null, "01", "02", "03", "04", "05", "06", "07", null]);
      assert.ok(own.every((item) => item.request.uOfertante === unit));
    }
    assert.equal(tasks.filter((item) => item.codigoOmie === "5202").length, 1);
    assert.equal(tasks.filter((item) => item.codigoOmie === "5219").length, 2);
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
