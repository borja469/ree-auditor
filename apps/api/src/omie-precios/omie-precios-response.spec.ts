import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extractOmieConsultaEncolumnada } from "../omie-siom2/omie-consulta-encolumnada.parser";
import type { OmieConsultaEncolumnadaResult } from "../omie-siom2/omie-siom2.types";
import { OmiePreciosService, validatePrecioExecution } from "./omie-precios.service";

const wrap = (content: string) => `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:o="http://www.omel.es/Schemas"><s:Body><o:ServicioEjecucionConsultaEncolumnadaResponse><o:EjecucionConsultaEncolumnada><o:RespuestaEjecucionConsultaEncolumnada><o:CodConsulta v="5202"/><o:Parametros><o:Fec n="FechaCasacion" v="2026-11-12"/></o:Parametros>${content}</o:RespuestaEjecucionConsultaEncolumnada></o:EjecucionConsultaEncolumnada></o:ServicioEjecucionConsultaEncolumnadaResponse></s:Body></s:Envelope>`;
const parse = (xml: string, statusCode = 200): OmieConsultaEncolumnadaResult => ({
  serviceName: "ServicioEjecucionConsultaEncolumnada", statusCode, xml, json: {}, ...extractOmieConsultaEncolumnada(xml)
});

test("5202 con filas y respuesta vacía estructurada son válidas", () => {
  const withData = parse(wrap('<o:Agregados/><o:Fila><o:Num n="Periodo" v="1"/><o:Num n="Precio" v="42"/></o:Fila>'));
  assert.equal(withData.filas?.length, 1);
  assert.doesNotThrow(() => validatePrecioExecution(withData, "5202", "FechaCasacion", "2026-11-12"));
  const empty = parse(wrap("<o:Agregados/>"));
  assert.equal(empty.filas?.length ?? 0, 0);
  assert.doesNotThrow(() => validatePrecioExecution(empty, "5202", "FechaCasacion", "2026-11-12"));
  const minimalEmpty = parse(wrap(""));
  assert.equal(minimalEmpty.filas?.length ?? 0, 0);
  assert.doesNotThrow(() => validatePrecioExecution(minimalEmpty, "5202", "FechaCasacion", "2026-11-12"));
});

test("5202 rechaza Fault, error interno, estructura ajena y parámetros incoherentes", () => {
  const fault = '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><s:Fault><faultcode>Server</faultcode></s:Fault></s:Body></s:Envelope>';
  assert.throws(() => validatePrecioExecution(parse(fault), "5202", "FechaCasacion", "2026-11-12"), /SOAP Fault/);
  assert.throws(() => validatePrecioExecution(parse(wrap("<o:ErrorInterno/>")), "5202", "FechaCasacion", "2026-11-12"), /error interno/);
  assert.throws(() => validatePrecioExecution(parse(wrap("<o:ElementoAjeno/>")), "5202", "FechaCasacion", "2026-11-12"), /estructura/);
  assert.throws(() => validatePrecioExecution(parse(wrap("<o:Agregados/>")), "5202", "FechaCasacion", "2026-11-13"), /FechaCasacion/);
  assert.throws(() => validatePrecioExecution(parse(wrap("<o:Agregados/>"), 500), "5202", "FechaCasacion", "2026-11-12"), /HTTP 500/);
});

test("el servicio registra ERROR y no persiste precios si recibe un Fault", async () => {
  const states: string[] = [];
  const prisma = {
    omieAutomationConfig: { findUnique: async () => null },
    omiePriceDownload: {
      findFirst: async () => null,
      create: async () => ({ id: "download-test", estado: "DESCARGANDO" }),
      update: async ({ data }: { data: { estado: string } }) => { states.push(data.estado); return { id: "download-test", ...data }; }
    },
    $transaction: async () => { throw new Error("No debe persistir precios tras un Fault."); }
  };
  const fault = '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><s:Fault/></s:Body></s:Envelope>';
  const client = { ejecutarConsultaEncolumnada: async () => parse(fault) };
  const service = new OmiePreciosService(prisma as never, client as never);
  await assert.rejects(() => service.sincronizarMercadoDiario("2026-11-12", { force: true }), /SOAP Fault/);
  assert.deepEqual(states, ["ERROR"]);
});

test("vacío válido y Fault conservan una descarga previa con datos sin borrar precios", async () => {
  const previous = { id: "previous", tipoPrecio: "MD", fechaPrograma: new Date("2026-11-12T00:00:00Z"),
    sesion: null, version: 1, fechaDescarga: new Date("2026-11-12T12:00:00Z"), estado: "PROCESADO",
    registros: 2, hashContenido: "prior-hash", mensajeError: null,
    createdAt: new Date("2026-11-12T12:00:00Z"), updatedAt: new Date("2026-11-12T12:00:00Z") };
  let row = { ...previous };
  let transactions = 0;
  const prisma = {
    omieAutomationConfig: { findUnique: async () => null },
    omiePriceDownload: {
      findFirst: async () => row,
      update: async ({ data }: { data: Record<string, unknown> }) => { row = { ...row, ...data } as typeof row; return row; },
      findMany: async () => [row]
    },
    omiePrice: { findMany: async () => [] },
    $transaction: async () => { transactions++; throw new Error("No deben reemplazarse datos previos."); }
  };
  const client = { ejecutarConsultaEncolumnada: async () => parse(wrap("")) };
  const service = new OmiePreciosService(prisma as never, client as never);
  const empty = await service.sincronizarMercadoDiario("2026-11-12", { force: true });
  assert.match(empty.message, /descarga anterior/);
  assert.equal(row.estado, "PROCESADO");
  assert.equal(row.registros, 2);
  assert.equal(row.fechaDescarga.toISOString(), previous.fechaDescarga.toISOString());
  assert.equal(transactions, 0);
  client.ejecutarConsultaEncolumnada = async () => parse('<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><s:Fault/></s:Body></s:Envelope>');
  await assert.rejects(() => service.sincronizarMercadoDiario("2026-11-12", { force: true }), /SOAP Fault/);
  assert.equal(row.estado, "PROCESADO");
  assert.equal(row.registros, 2);
  assert.equal(transactions, 0);
});

test("aviso conocido 5603 deja SIN_DATOS sin borrar precios y conserva el intento", async () => {
  const directory = mkdtempSync(join(tmpdir(), "omie-5603-notice-"));
  const prior = process.env.DATA_DIR;
  process.env.DATA_DIR = directory;
  const xml = `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:o="http://www.omel.es/Schemas"><s:Body>` +
    `<o:ServicioEjecucionConsultaEncolumnadaResponse><o:EjecucionConsultaEncolumnada><o:RespuestaEjecucionConsultaEncolumnada>` +
    `<o:CodConsulta v="5603"/><o:Parametros><o:Fec n="Fecha" v="2026-11-18"/><o:Ses n="Sesion" v="01"/></o:Parametros>` +
    `<o:Respuesta><o:CodigoRespuesta v="M-INFO-NO-DISPONIBLE-PRECIOS-MI"/><o:TextoRespuesta>No hay precios disponibles</o:TextoRespuesta></o:Respuesta>` +
    `</o:RespuestaEjecucionConsultaEncolumnada></o:EjecucionConsultaEncolumnada></o:ServicioEjecucionConsultaEncolumnadaResponse></s:Body></s:Envelope>`;
  const date = new Date("2026-11-18T00:00:00Z");
  let row: any = { id: "notice-test", tipoPrecio: "MI", fechaPrograma: date, sesion: "01", version: 1,
    fechaDescarga: date, estado: "DESCARGANDO", registros: 0, hashContenido: null, mensajeError: null,
    createdAt: date, updatedAt: date };
  let deletes = 0;
  const prisma = {
    omieAutomationConfig: { findUnique: async () => null },
    omiePriceDownload: { findFirst: async () => row, update: async ({ data }: { data: object }) => (row = { ...row, ...data }),
      findMany: async () => [row] },
    omiePrice: { findMany: async () => [], deleteMany: async () => { deletes++; } },
    $transaction: async () => { throw new Error("El aviso no debe modificar precios."); }
  };
  try {
    const service = new OmiePreciosService(prisma as never,
      { ejecutarConsultaEncolumnada: async () => parse(xml) } as never);
    const response = await service.sincronizarMercadoIntradiario("2026-11-18", "01", { force: true });
    assert.equal(response.download.estado, "SIN_DATOS");
    assert.match(response.message, /aun no hay precios disponibles/);
    assert.equal(deletes, 0);
    assert.equal(readdirSync(join(directory, "omie-siom2-attempts")).filter((file) => file.endsWith(".download.json")).length, 1);
    const priorDownloadAt = new Date("2026-11-18T01:00:00Z");
    row = { ...row, estado: "PROCESADO", registros: 2, hashContenido: "prior-hash", fechaDescarga: priorDownloadAt };
    const preserved = await service.sincronizarMercadoIntradiario("2026-11-18", "01", { force: true });
    assert.match(preserved.message, /Se conservan datos de una descarga anterior/);
    assert.equal(row.estado, "PROCESADO");
    assert.equal(row.registros, 2);
    assert.equal(row.hashContenido, "prior-hash");
    assert.equal(row.fechaDescarga, priorDownloadAt);
    assert.equal(deletes, 0);
  } finally {
    if (prior === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = prior;
    rmSync(directory, { recursive: true, force: true });
  }
});
