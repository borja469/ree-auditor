import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type { OmieConsultaEncolumnadaResult } from "./omie-siom2.types";

const SOAP_NS = "http://schemas.xmlsoap.org/soap/envelope/";
const OMIE_NS = "http://www.omel.es/Schemas";

const children = (element: XmlElement) => Array.from(element.childNodes)
  .filter((node): node is XmlElement => node.nodeType === 1);
const named = (element: XmlElement, name: string, namespace = OMIE_NS) =>
  children(element).filter((child) => child.localName === name && child.namespaceURI === namespace);

export type OmieKnownNotice = { code: "M-INFO-NO-DISPONIBLE-PRECIOS-MI" | "M-SESION-NO-DEFINIDA"; kind: "SIN_DATOS" | "NO_APLICABLE" };

export function validateRespuestaElements(response: XmlElement, code: string): OmieKnownNotice | null {
  if (Array.from(response.getElementsByTagName("*")).some((element) => /^Error(?:$|[A-Z])/.test(element.localName ?? ""))) {
    throw new Error(`Consulta ${code}: error interno en la respuesta SIOM2.`);
  }
  const respuestas = children(response).filter((child) => child.localName === "Respuesta");
  if (respuestas.length > 1) throw new Error(`Consulta ${code}: multiples elementos Respuesta no interpretables.`);
  for (const respuesta of respuestas) {
    if (respuesta.namespaceURI !== response.namespaceURI) throw new Error(`Consulta ${code}: namespace de Respuesta inesperado.`);
    const codes = children(respuesta).filter((child) => child.localName === "CodigoRespuesta" && child.namespaceURI === response.namespaceURI);
    const texts = children(respuesta).filter((child) => child.localName === "TextoRespuesta" && child.namespaceURI === response.namespaceURI);
    if (codes.length !== 1 || !codes[0].getAttribute("v") || children(respuesta).length !== codes.length + texts.length) {
      throw new Error(`Consulta ${code}: elemento Respuesta no interpretable.`);
    }
    // tiposOMEL.xsd defines a string code and optional text, without a documented
    // success-code mapping. Presence alone says neither success nor failure.
    const value = codes[0].getAttribute("v");
    if (code === "5603" && texts.length === 1 && texts[0].textContent?.trim() &&
        !children(response).some((item) => ["Fila", "Filas", "Agregados", "Columnas"].includes(item.localName ?? ""))) {
      if (value === "M-INFO-NO-DISPONIBLE-PRECIOS-MI") return { code: value, kind: "SIN_DATOS" };
      if (value === "M-SESION-NO-DEFINIDA") return { code: value, kind: "NO_APLICABLE" };
    }
    const responseText = texts.length === 1 ? texts[0].textContent?.trim() : undefined;
    if (value === "COMUN-ERRORACCESO-BDHIST" &&
        /^No es posible acceder a la informaci.n en este momento\.$/u.test(responseText ?? "")) {
      throw new Error(`Consulta ${code}: OMIE devuelve CodigoRespuesta ${value}: No es posible acceder a la información en este momento.`);
    }
    if (value === "EXCEPTION" && responseText === "Se ha producido un error al procesar la operacion.") {
      throw new Error(`Consulta ${code}: OMIE devuelve CodigoRespuesta EXCEPTION: Se ha producido un error al procesar la operacion.`);
    }
    const safeCode = value && /^[A-Za-z0-9_-]{1,100}$/.test(value) ? value : "no mostrable";
    throw new Error(`Consulta ${code}: OMIE devuelve CodigoRespuesta ${safeCode} sin interpretación verificada; respuesta rechazada. Cuerpo HTTP conservado.`);
  }
  return null;
}

export function validateEncolumnadaExecution(
  result: Pick<OmieConsultaEncolumnadaResult, "statusCode" | "serviceName" | "xml" | "filas">,
  code: string,
  parameters: Record<string, string>
): OmieKnownNotice | null {
  if (result.statusCode !== 200) throw new Error(`Consulta ${code}: HTTP ${result.statusCode}.`);
  if (result.serviceName !== "ServicioEjecucionConsultaEncolumnada") {
    throw new Error(`Consulta ${code}: servicio ${result.serviceName} inesperado.`);
  }
  const errors: string[] = [];
  const doc = new DOMParser({ onError: (level, message) => { if (level !== "warning") errors.push(message); } })
    .parseFromString(result.xml, "text/xml");
  if (errors.length || !doc.documentElement) throw new Error(`Consulta ${code}: XML de respuesta no válido.`);
  const envelope = doc.documentElement;
  if (envelope.localName !== "Envelope" || envelope.namespaceURI !== SOAP_NS) {
    throw new Error(`Consulta ${code}: sobre SOAP inesperado.`);
  }
  const body = named(envelope, "Body", SOAP_NS);
  if (body.length !== 1 || children(body[0]).length !== 1) throw new Error(`Consulta ${code}: cuerpo SOAP inesperado.`);
  if (named(body[0], "Fault", SOAP_NS).length) throw new Error(`Consulta ${code}: SOAP Fault.`);
  const service = named(body[0], "ServicioEjecucionConsultaEncolumnadaResponse");
  if (service.length !== 1) throw new Error(`Consulta ${code}: respuesta de servicio inesperada.`);
  // OMIE's captured SIOM2 response uses an unqualified execution wrapper.
  const execution = children(service[0]).filter((item) => item.localName === "EjecucionConsultaEncolumnada" &&
    (!item.namespaceURI || item.namespaceURI === OMIE_NS));
  if (execution.length !== 1) throw new Error(`Consulta ${code}: ejecución SIOM2 inesperada.`);
  const responses = named(execution[0], "RespuestaEjecucionConsultaEncolumnada");
  if (responses.length !== 1) throw new Error(`Consulta ${code}: respuesta SIOM2 inesperada.`);
  const response = responses[0];
  const returnedCode = named(response, "CodConsulta");
  if (returnedCode.length !== 1 || returnedCode[0].getAttribute("v") !== code) {
    throw new Error(`Consulta ${code}: código de respuesta incoherente.`);
  }
  const returnedParameters = named(response, "Parametros");
  if (returnedParameters.length !== 1) throw new Error(`Consulta ${code}: parámetros de respuesta ausentes.`);
  for (const [name, value] of Object.entries(parameters)) {
    const matching = children(returnedParameters[0]).filter((item) =>
      item.namespaceURI === OMIE_NS && item.getAttribute("n") === name);
    if (matching.length !== 1 || matching[0].getAttribute("v") !== value) {
      throw new Error(`Consulta ${code}: parámetro ${name} incoherente.`);
    }
  }
  const notice = validateRespuestaElements(response, code);
  const allowed = new Set(["CodConsulta", "Parametros", "Agregados", "Fila", "Filas", "Columnas", "Respuesta"]);
  if (children(response).some((item) => item.namespaceURI !== OMIE_NS || !allowed.has(item.localName ?? ""))) {
    throw new Error(`Consulta ${code}: estructura de resultados inesperada.`);
  }
  const rowCount = Array.from(response.getElementsByTagName("*")).filter((item) => item.localName === "Fila" && item.namespaceURI === OMIE_NS).length;
  if (rowCount !== (result.filas?.length ?? 0)) {
    throw new Error(`Consulta ${code}: filas XML no coinciden con las extraídas.`);
  }
  return notice;
}
