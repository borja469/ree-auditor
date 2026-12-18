import test from "node:test";
import assert from "node:assert/strict";
import { OmieProgramasService } from "../omie-programas/omie-programas.service";
import { OmieTransaccionesService } from "../omie-transacciones/omie-transacciones.service";
import { extractOmieConsultaEncolumnada } from "../omie-siom2/omie-consulta-encolumnada.parser";

const xml = (code: string, parameters: string, content = "") =>
  `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:o="http://www.omel.es/Schemas"><s:Body>` +
  `<o:ServicioEjecucionConsultaEncolumnadaResponse><o:EjecucionConsultaEncolumnada><o:RespuestaEjecucionConsultaEncolumnada>` +
  `<o:CodConsulta v="${code}"/><o:Parametros>${parameters}</o:Parametros>${content}` +
  `</o:RespuestaEjecucionConsultaEncolumnada></o:EjecucionConsultaEncolumnada></o:ServicioEjecucionConsultaEncolumnadaResponse></s:Body></s:Envelope>`;
const result = (body: string) => ({ serviceName: "ServicioEjecucionConsultaEncolumnada", statusCode: 200,
  xml: body, json: {}, ...(extractOmieConsultaEncolumnada(body) ?? {}) });
const priorDate = new Date("2026-11-12T12:00:00Z");

test("programa previo permanece procesado si la nueva respuesta contiene error interno", async () => {
  const previous = { id: "program-prior", tipoDocumento: "PVD", fechaPrograma: new Date("2026-11-12T00:00:00Z"),
    sesion: null, version: 1, uOfertante: "STROC01", fechaDescarga: priorDate, estado: "PROCESADO", registros: 2,
    hashContenido: "previous", nombreFichero: "prior.xml", mensajeError: null, createdAt: priorDate, updatedAt: priorDate };
  let current = { ...previous };
  let changedRows = false;
  const prisma = { omieDownload: {
    findFirst: async () => current,
    update: async ({ data }: { data: Record<string, unknown> }) => { current = { ...current, ...data } as typeof current; return current; }
  }, $transaction: async () => { changedRows = true; throw new Error("No deben borrarse programas."); } };
  const client = { ejecutarConsultaEncolumnada: async () => result(xml("5302",
    '<o:Alf n="UOfertante" v="STROC01"/><o:Fec n="FechaPrograma" v="2026-11-12"/><o:Alf n="UMedida" v="E"/>',
    "<o:ErrorInterno/>")) };
  const service = new OmieProgramasService(prisma as never, client as never);
  await assert.rejects(() => service.sincronizarPvd("2026-11-12", { force: true }), /error interno/);
  assert.equal(changedRows, false);
  assert.equal(current.estado, "PROCESADO");
  assert.equal(current.registros, 2);
  assert.equal(current.fechaDescarga.toISOString(), priorDate.toISOString());
});

test("4121 conserva los registros si una respuesta parcial omite transacciones", async () => {
  const previous = { id: "transactions-prior", codigoConsulta: "4121", fechaDesde: new Date("2026-11-12T00:00:00Z"),
    fechaHasta: new Date("2026-11-12T00:00:00Z"), fechaDescarga: priorDate, estado: "PROCESADO", registros: 2,
    diasConsultados: 1, columnas: [], resumenEstructura: {}, hashContenido: "previous", nombreFichero: "prior.xml",
    mensajeError: null, createdAt: priorDate, updatedAt: priorDate };
  let current = { ...previous };
  let replacedRows = false;
  const prisma = { omieTransactionDownload: {
    findFirst: async () => current,
    update: async ({ data }: { data: Record<string, unknown> }) => { current = { ...current, ...data } as typeof current; return current; }
  }, omieTransactionStaging: {
    findMany: async () => [{ rawPayloadJson: { idtrans: "1" } }, { rawPayloadJson: { idtrans: "2" } }]
  }, $transaction: async () => { replacedRows = true; throw new Error("No deben reemplazarse transacciones."); } };
  const client = { ejecutarConsultaEncolumnada: async () => result(xml("4121", '<o:Fec n="DiaContrato" v="2026-11-12"/>',
    '<o:Fila><o:Num n="idtrans" v="1"/></o:Fila>')) };
  const service = new OmieTransaccionesService(prisma as never, client as never);
  const output = await service.descargarHistorico("2026-11-12", "2026-11-12", { deliveryPolicy: true });
  assert.match(output.message, /omite transacciones/);
  assert.equal(replacedRows, false);
  assert.equal(current.estado, "PENDIENTE");
  assert.equal(current.registros, 2);
});

test("rango histórico previo permanece si 4121 devuelve vacío válido", async () => {
  const previous = { id: "transactions-prior", codigoConsulta: "4121", fechaDesde: new Date("2026-11-12T00:00:00Z"),
    fechaHasta: new Date("2026-11-12T00:00:00Z"), fechaDescarga: priorDate, estado: "PROCESADO", registros: 2,
    diasConsultados: 1, columnas: [], resumenEstructura: {}, hashContenido: "previous", nombreFichero: "prior.xml",
    mensajeError: null, createdAt: priorDate, updatedAt: priorDate };
  let current = { ...previous };
  let changedRows = false;
  const prisma = { omieTransactionDownload: {
    findFirst: async () => current,
    update: async ({ data }: { data: Record<string, unknown> }) => { current = { ...current, ...data } as typeof current; return current; }
  }, $transaction: async () => { changedRows = true; throw new Error("No deben borrarse transacciones."); } };
  const client = { ejecutarConsultaEncolumnada: async () => result(xml("4121", '<o:Fec n="DiaContrato" v="2026-11-12"/>')) };
  const service = new OmieTransaccionesService(prisma as never, client as never);
  const output = await service.descargarHistorico("2026-11-12", "2026-11-12", { force: true });
  assert.match(output.message, /conservan los datos anteriores/);
  assert.equal(changedRows, false);
  assert.equal(current.estado, "PROCESADO");
  assert.equal(current.registros, 2);
  assert.equal(current.fechaDescarga.toISOString(), priorDate.toISOString());
});
