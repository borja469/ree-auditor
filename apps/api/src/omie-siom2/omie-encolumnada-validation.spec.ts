import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extractOmieConsultaEncolumnada } from "./omie-consulta-encolumnada.parser";
import { validateEncolumnadaExecution } from "./omie-encolumnada-validation";
import { parse8100 } from "./omie-exclusion.service";
import { OmieSiom2ClientService } from "./omie-siom2-client.service";

const wrap = (code: string, parameters: string, content = "") =>
  `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:o="http://www.omel.es/Schemas"><s:Body>` +
  `<o:ServicioEjecucionConsultaEncolumnadaResponse><o:EjecucionConsultaEncolumnada>` +
  `<o:RespuestaEjecucionConsultaEncolumnada><o:CodConsulta v="${code}"/><o:Parametros>${parameters}</o:Parametros>` +
  `${content}</o:RespuestaEjecucionConsultaEncolumnada></o:EjecucionConsultaEncolumnada>` +
  `</o:ServicioEjecucionConsultaEncolumnadaResponse></s:Body></s:Envelope>`;

const validate = (xml: string, code = "5202", date = "2026-11-12", statusCode = 200, serviceName = "ServicioEjecucionConsultaEncolumnada") =>
  validateEncolumnadaExecution({ xml, statusCode, serviceName, ...(extractOmieConsultaEncolumnada(xml) ?? {}) },
    code, { FechaCasacion: date });

test("ejecución encolumnada acepta datos y vacío 5202 conservado", () => {
  const params = '<o:Fec n="FechaCasacion" v="2026-11-12"/>';
  assert.doesNotThrow(() => validate(wrap("5202", params, '<o:Fila><o:Num n="Periodo" v="1"/></o:Fila>')));
  assert.doesNotThrow(() => validate(wrap("5202", params)));
  const captured = join(tmpdir(), "omie-5202-20261112-2a39afb9-a1c6-4212-9bee-0a482f35f093.http.bin");
  if (existsSync(captured)) assert.doesNotThrow(() => validate(readFileSync(captured, "utf8")));
});

test("ejecución rechaza código y texto desconocidos, Fault, errores y estructuras ajenas", () => {
  const params = '<o:Fec n="FechaCasacion" v="2026-11-12"/>';
  assert.throws(() => validate(wrap("5202", params, '<o:Respuesta><o:CodigoRespuesta v="999"/><o:TextoRespuesta>Sin interpretación</o:TextoRespuesta></o:Respuesta>')),
    /CodigoRespuesta 999 sin interpretación verificada/);
  assert.throws(() => validate(wrap("5202", params, '<o:ErrorInterno/>')), /error interno/);
  assert.throws(() => validate(wrap("5202", params, '<o:Desconocido/>')), /estructura/);
  assert.throws(() => validate(wrap("5302", params)), /código de respuesta/);
  assert.throws(() => validate(wrap("5202", params), "5202", "2026-11-13"), /FechaCasacion/);
  assert.throws(() => validate(wrap("5202", params), "5202", "2026-11-12", 500), /HTTP 500/);
  assert.throws(() => validate(wrap("5202", params), "5202", "2026-11-12", 200, "ServicioAjeno"), /servicio/);
  assert.throws(() => validate('<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><s:Fault/></s:Body></s:Envelope>'), /SOAP Fault/);
  assert.throws(() => validate("<html><body>Error</body></html>"), /sobre SOAP/);
  assert.throws(() => validate(wrap("5202", params).replace("</o:Parametros>", "")), /XML|tag mismatch/);
});

test("solo los dos avisos observados de 5603 se interpretan tras validar fecha y sesion", () => {
  const params = '<o:Fec n="Fecha" v="2026-11-18"/><o:Ses n="Sesion" v="01"/>';
  const run = (code: string, xml: string, expected = { Fecha: "2026-11-18", Sesion: "01" }) =>
    validateEncolumnadaExecution({ xml, statusCode: 200, serviceName: "ServicioEjecucionConsultaEncolumnada",
      ...(extractOmieConsultaEncolumnada(xml) ?? {}) }, code, expected);
  const notice = (code: string) => `<o:Respuesta><o:CodigoRespuesta v="${code}"/><o:TextoRespuesta>Aviso recibido</o:TextoRespuesta></o:Respuesta>`;
  assert.deepEqual(run("5603", wrap("5603", params, notice("M-INFO-NO-DISPONIBLE-PRECIOS-MI"))),
    { code: "M-INFO-NO-DISPONIBLE-PRECIOS-MI", kind: "SIN_DATOS" });
  assert.deepEqual(run("5603", wrap("5603", params, notice("M-SESION-NO-DEFINIDA"))),
    { code: "M-SESION-NO-DEFINIDA", kind: "NO_APLICABLE" });
  assert.throws(() => run("5603", wrap("5603", params, notice("OTRO"))), /CodigoRespuesta OTRO sin interpretación/);
  assert.throws(() => run("5603", wrap("5603", params, notice("M-SESION-NO-DEFINIDA")),
    { Fecha: "2026-11-18", Sesion: "02" }), /Sesion incoherente/);
  assert.throws(() => run("5202", wrap("5202", '<o:Fec n="FechaCasacion" v="2026-11-18"/>', notice("M-SESION-NO-DEFINIDA")),
    { FechaCasacion: "2026-11-18" }), /CodigoRespuesta M-SESION-NO-DEFINIDA sin interpretación/);
  assert.throws(() => run("5603", wrap("5603", params,
    `${notice("M-SESION-NO-DEFINIDA")}<o:Fila><o:Num n="Periodo" v="1"/></o:Fila>`)), /CodigoRespuesta M-SESION-NO-DEFINIDA sin interpretación/);
});

test("las dos respuestas 5603 conservadas mantienen su clasificacion", () => {
  for (const [attemptId, session, kind] of [
    ["86239999-aad5-43e2-baa4-f783e15effab", "01", "SIN_DATOS"],
    ["e9137b5b-fb65-4b09-8879-c91839dc35a6", "04", "NO_APLICABLE"]
  ]) {
    const path = join(process.cwd(), "../../data/omie-siom2-attempts", `${attemptId}.http.bin`);
    if (!existsSync(path)) continue;
    const xml = readFileSync(path, "utf8");
    assert.equal(validateEncolumnadaExecution({ xml, statusCode: 200,
      serviceName: "ServicioEjecucionConsultaEncolumnada", ...(extractOmieConsultaEncolumnada(xml) ?? {}) },
      "5603", { Fecha: "2026-11-18", Sesion: session })?.kind, kind);
  }
});

test("5608 conservada muestra el codigo de error real sin convertirlo en vacio", () => {
  const path = join(process.cwd(), "../../data/omie-siom2-attempts/05e96354-d934-4be4-9277-7588c0c26cbe.http.bin");
  if (!existsSync(path)) return;
  const xml = readFileSync(path, "utf8");
  assert.throws(() => validateEncolumnadaExecution({ xml, statusCode: 200,
    serviceName: "ServicioEjecucionConsultaEncolumnada", ...(extractOmieConsultaEncolumnada(xml) ?? {}) },
    "5608", { UOfertante: "STROC01", Fecha: "2026-11-18", Sesion: "06", UMedida: "E" }),
    /COMUN-ERRORACCESO-BDHIST: No es posible acceder/);
});

test("5302 conservada muestra el mismo error de acceso sin convertirlo en vacio", () => {
  const path = join(process.cwd(), "../../data/omie-siom2-attempts/5efd96bd-541e-48c1-b2f4-7548e6b8e550.http.bin");
  if (!existsSync(path)) return;
  const xml = readFileSync(path, "utf8");
  assert.throws(() => validateEncolumnadaExecution({ xml, statusCode: 200,
    serviceName: "ServicioEjecucionConsultaEncolumnada", ...(extractOmieConsultaEncolumnada(xml) ?? {}) },
    "5302", { UOfertante: "STROC01", FechaPrograma: "2026-11-19", UMedida: "E" }),
    /COMUN-ERRORACCESO-BDHIST: No es posible acceder/);
});

test("5302 conservada muestra EXCEPTION como error de OMIE sin convertirlo en vacío", () => {
  const path = join(process.cwd(), "../../data/omie-siom2-attempts/46f5152b-848c-4d05-8c21-daffd622e465.http.bin");
  if (!existsSync(path)) return;
  const xml = readFileSync(path, "utf8");
  assert.throws(() => validateEncolumnadaExecution({ xml, statusCode: 200,
    serviceName: "ServicioEjecucionConsultaEncolumnada", ...(extractOmieConsultaEncolumnada(xml) ?? {}) },
    "5302", { UOfertante: "STROC01", FechaPrograma: "2026-11-19", UMedida: "E" }),
    /CodigoRespuesta EXCEPTION: Se ha producido un error al procesar la operacion/);
});

test("8100 vacío legítimo no se confunde con Respuesta de código desconocido", () => {
  const valid = wrap("8100", "");
  assert.deepEqual(parse8100(valid), []);
  assert.throws(() => parse8100(wrap("8100", "", '<o:Respuesta><o:CodigoRespuesta v="X"/><o:TextoRespuesta>Error</o:TextoRespuesta></o:Respuesta>')),
    /CodigoRespuesta X sin interpretación verificada/);
});

test("el cliente conserva bytes y diagnóstico antes de fallar el parser", async () => {
  const directory = mkdtempSync(join(tmpdir(), "omie-encolumnada-"));
  const prior = process.env.DATA_DIR;
  process.env.DATA_DIR = directory;
  try {
    const client = new OmieSiom2ClientService({} as never, {} as never, { environment: () => "TEST" } as never);
    (client as any).obtenerConsultaCatalogo = async () => undefined;
    (client as any).invokeRaw = async () => ({ statusCode: 200, headers: { "content-type": "text/xml" },
      rawBody: Buffer.from("<broken>") });
    await assert.rejects(client.ejecutarConsultaEncolumnada("5202", { FechaCasacion: "2026-11-12" }));
    const files = readdirSync(join(directory, "omie-siom2-attempts"));
    assert.equal(files.filter((name) => name.endsWith(".http.bin")).length, 1);
    assert.equal(readFileSync(join(directory, "omie-siom2-attempts", files.find((name) => name.endsWith(".http.bin"))!), "utf8"), "<broken>");
    const diagnostic = JSON.parse(readFileSync(join(directory, "omie-siom2-attempts", files.find((name) => name.endsWith(".json"))!), "utf8"));
    assert.equal(diagnostic.outcome, "INVALID");
    assert.equal(diagnostic.code, "5202");
    assert.ok(diagnostic.operationId);
  } finally {
    if (prior === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prior;
    rmSync(directory, { recursive: true, force: true });
  }
});
