import { BadRequestException, Body, Controller, Get, Param, Post, Put, Query } from "@nestjs/common";
import { OmieDownloadEstado, OmieTipoDocumento, OmieTipoPrecio } from "@prisma/client";
import { OmieBatchJobService } from "./omie-batch-job.service";
import { isPendingDeliveryCode, type PendingDeliveryCode } from "./omie-delivery-policy";
import { parsePublicationRules } from "./omie-publication-policy";
import {
  OmieControlCodigo,
  OmieControlModulo,
  OmieAutomationConfigInput,
  OmieControlTipo,
  OmieDescargasService,
  OmieDownloadExecuteRequest
} from "./omie-descargas.service";

@Controller("omie/descargas")
export class OmieDescargasController {
  constructor(private readonly omieDescargasService: OmieDescargasService, private readonly jobs: OmieBatchJobService) {}

  @Get("control")
  async obtenerControlDescargas(
    @Query("fechaDesde") fechaDesde?: string,
    @Query("fechaHasta") fechaHasta?: string,
    @Query("modulo") modulo?: string,
    @Query("codigoOmie") codigoOmie?: string,
    @Query("tipoDocumento") tipoDocumento?: string,
    @Query("estado") estado?: string,
    @Query("sesion") sesion?: string
  ) {
    return this.omieDescargasService.obtenerControlDescargas({
      fechaDesde: fechaDesde ? parseFechaQuery(fechaDesde, "fechaDesde") : undefined,
      fechaHasta: fechaHasta ? parseFechaQuery(fechaHasta, "fechaHasta") : undefined,
      modulo: parseModulo(modulo),
      codigoOmie: parseCodigo(codigoOmie),
      tipoDocumento: parseTipoDocumento(tipoDocumento),
      estado: parseEstado(estado),
      sesion: sesion ? parseSesion(sesion) : undefined
    });
  }

  @Get("control/:id/detalle")
  async obtenerDetalle(@Param("id") id: string) {
    return this.omieDescargasService.obtenerDetalle(id);
  }

  @Post("ejecutar")
  async ejecutarDescarga(@Body() body: unknown, @Query("force") force?: string, @Query("skipProcessed") skipProcessed?: string,
    @Query("alwaysDownloadCodes") alwaysDownloadCodes?: string, @Query("pendingDeliveryCodes") pendingDeliveryCodes?: string) {
    const pendingCodes = pendingDeliveryCodes === undefined ? undefined : parsePendingDeliveryCodes(pendingDeliveryCodes ? pendingDeliveryCodes.split(",") : []);
    const skip = parseOptionalBoolean(skipProcessed);
    return this.omieDescargasService.ejecutarDescarga(parseExecuteBody(body), {
      force: parseBoolean(force), skipProcessed: skip,
      alwaysDownloadCodes: parseAlwaysDownloadCodes(alwaysDownloadCodes),
      pendingDeliveryCodes: pendingCodes, automation: pendingCodes !== undefined && skip !== false
    });
  }

  @Post("ejecutar-dia")
  async ejecutarDescargaDiaria(@Body() body: unknown, @Query("force") force?: string, @Query("skipProcessed") skipProcessed?: string,
    @Query("alwaysDownloadCodes") alwaysDownloadCodes?: string) {
    return this.jobs.enqueueDay(parseDailyBulkBody(body).fecha, parseBoolean(force), parseOptionalBoolean(skipProcessed),
      parseAlwaysDownloadCodes(alwaysDownloadCodes));
  }

  @Get("jobs/latest")
  async ultimoTrabajo() {
    return this.jobs.latest();
  }

  @Get("jobs")
  async listarTrabajos() {
    return this.jobs.list();
  }

  @Get("jobs/:id")
  async obtenerTrabajo(@Param("id") id: string) {
    return this.jobs.get(id);
  }

  @Get("automatizacion")
  async obtenerAutomatizacion() {
    return this.omieDescargasService.obtenerAutomatizacion();
  }

  @Put("automatizacion")
  async guardarAutomatizacion(@Body() body: unknown) {
    return this.omieDescargasService.guardarAutomatizacion(parseAutomationBody(body));
  }

  @Post("automatizacion/ejecutar")
  async ejecutarAutomatizacion(@Body() body: unknown) {
    const request = parseAutomationRunBody(body);
    const config = await this.omieDescargasService.obtenerAutomatizacion();
    return this.jobs.enqueueAutomation(request.session, request.daysBack ?? config.daysBack, undefined,
      request.skipProcessed, request.alwaysDownloadCodes);
  }

  @Post("control/:id/reprocesar")
  async reprocesar(@Param("id") id: string) {
    return this.omieDescargasService.reprocesar(id);
  }

  @Post("control/:id/redescargar")
  async redescargar(@Param("id") id: string, @Query("skipProcessed") skipProcessed?: string,
    @Query("alwaysDownloadCodes") alwaysDownloadCodes?: string) {
    return this.omieDescargasService.redescargar(id, parseOptionalBoolean(skipProcessed),
      parseAlwaysDownloadCodes(alwaysDownloadCodes));
  }
}

function parseExecuteBody(body: unknown): OmieDownloadExecuteRequest {
  if (!isRecord(body)) {
    throw new BadRequestException("El body debe ser un objeto JSON.");
  }
  return {
    codigoOmie: parseRequiredCodigo(readString(body, "codigoOmie")),
    fecha: readOptionalDate(body, "fecha"),
    fechaDesde: readOptionalDate(body, "fechaDesde"),
    fechaHasta: readOptionalDate(body, "fechaHasta"),
    sesion: readString(body, "sesion"),
    uOfertante: parseUnidadBody(readString(body, "uOfertante")),
    version: body.version === undefined ? undefined : parsePositiveInteger(body.version, "version"),
    agente: readString(body, "agente")
  };
}

function parseUnidadBody(value: string | undefined) {
  if (value === undefined) return undefined;
  const normalized = value.trim().toUpperCase();
  if (normalized !== "STROC01" && normalized !== "STRRE01") {
    throw new BadRequestException("uOfertante debe ser STROC01 o STRRE01.");
  }
  return normalized;
}

function parseDailyBulkBody(body: unknown) {
  if (!isRecord(body)) {
    throw new BadRequestException("El body debe ser un objeto JSON.");
  }
  return {
    fecha: parseFechaQuery(readString(body, "fecha"), "fecha")
  };
}

function parseAutomationBody(body: unknown): OmieAutomationConfigInput {
  if (!isRecord(body)) {
    throw new BadRequestException("El body debe ser un objeto JSON.");
  }
  const sessions = Array.isArray(body.sessions) ? body.sessions.map((item) => String(item)) : undefined;
  return {
    active: typeof body.active === "boolean" ? body.active : undefined,
    skipProcessed: typeof body.skipProcessed === "boolean" ? body.skipProcessed : undefined,
    alwaysDownloadCodes: parseAlwaysDownloadCodes(body.alwaysDownloadCodes),
    pendingDeliveryCodes: parsePendingDeliveryCodes(body.pendingDeliveryCodes),
    publicationRules: body.publicationRules === undefined ? undefined : parsePublicationRules(body.publicationRules),
    daysBack: body.daysBack === undefined ? undefined : parsePositiveInteger(body.daysBack, "daysBack"),
    sessions
  };
}

function parseAutomationRunBody(body: unknown) {
  if (!isRecord(body)) {
    throw new BadRequestException("El body debe ser un objeto JSON.");
  }
  return {
    session: readString(body, "session") ?? "00:00",
    daysBack: body.daysBack === undefined ? undefined : parsePositiveInteger(body.daysBack, "daysBack"),
    skipProcessed: typeof body.skipProcessed === "boolean" ? body.skipProcessed : undefined,
    alwaysDownloadCodes: parseAlwaysDownloadCodes(body.alwaysDownloadCodes)
  };
}

function readOptionalDate(body: Record<string, unknown>, key: string) {
  const value = readString(body, key);
  return value ? parseFechaQuery(value, key) : undefined;
}

function readString(body: Record<string, unknown>, key: string) {
  const value = body[key];
  return value === undefined || value === null ? undefined : String(value);
}

function parseFechaQuery(value: string | undefined, fieldName: string) {
  const fecha = value?.trim();
  if (!fecha) {
    throw new BadRequestException(`El parametro ${fieldName} es obligatorio.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    throw new BadRequestException(`El parametro ${fieldName} debe tener formato YYYY-MM-DD.`);
  }
  const parsed = new Date(`${fecha}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== fecha) {
    throw new BadRequestException(`El parametro ${fieldName} no es una fecha valida.`);
  }
  return fecha;
}

function parseModulo(value: string | undefined): OmieControlModulo | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "programas") {
    return "Programas";
  }
  if (normalized === "precios") {
    return "Precios";
  }
  if (normalized === "transacciones") {
    return "Transacciones";
  }
  if (normalized === "reer oficial" || normalized === "reer oficial (9230)" || normalized === "9230") {
    return "REER Oficial";
  }
  throw new BadRequestException("modulo debe ser Programas, Precios, Transacciones o REER Oficial.");
}

function parseCodigo(value: string | undefined): OmieControlCodigo | undefined {
  return value ? parseRequiredCodigo(value) : undefined;
}

function parseRequiredCodigo(value: string | undefined): OmieControlCodigo {
  const normalized = value?.trim();
  if (normalized === "5302" || normalized === "5608" || normalized === "5219" || normalized === "5202" || normalized === "5603" || normalized === "4125" || normalized === "4121" || normalized === "9230") {
    return normalized;
  }
  throw new BadRequestException("codigoOmie debe ser 5302, 5608, 5219, 5202, 5603, 4125, 4121 o 9230.");
}

function parseTipoDocumento(value: string | undefined): OmieControlTipo | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.trim().toUpperCase();
  if (
    normalized !== OmieTipoDocumento.PVD &&
    normalized !== OmieTipoDocumento.PHF &&
    normalized !== OmieTipoDocumento.INC &&
    normalized !== OmieTipoPrecio.MD &&
    normalized !== OmieTipoPrecio.MI &&
    normalized !== OmieTipoPrecio.XBID &&
    normalized !== "TRANSACCIONES" &&
    normalized !== "REER_OFICIAL_9230"
  ) {
    throw new BadRequestException("tipoDocumento debe ser PVD, PHF, INC, MD, MI, XBID, TRANSACCIONES o REER_OFICIAL_9230.");
  }
  return normalized as OmieControlTipo;
}

function parseEstado(value: string | undefined) {
  if (!value) {
    return undefined;
  }
  const normalized = value.trim().toUpperCase();
  if (!Object.values(OmieDownloadEstado).includes(normalized as OmieDownloadEstado)) {
    throw new BadRequestException("estado de descarga OMIE no valido.");
  }
  return normalized as OmieDownloadEstado;
}

function parseSesion(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 99) {
    throw new BadRequestException("El parametro sesion debe ser un entero positivo entre 1 y 99.");
  }
  return String(parsed).padStart(2, "0");
}

function parseBoolean(value: string | undefined) {
  return value === "1" || value?.toLowerCase() === "true" || value?.toLowerCase() === "si";
}

function parseOptionalBoolean(value: string | undefined) {
  if (value === undefined) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new BadRequestException("skipProcessed debe ser true o false.");
}

function parseAlwaysDownloadCodes(value: unknown): OmieControlCodigo[] | undefined {
  if (value === undefined) return undefined;
  const codes = typeof value === "string" ? (value ? value.split(",") : []) : value;
  if (!Array.isArray(codes) || !codes.every((code) => typeof code === "string")) {
    throw new BadRequestException("alwaysDownloadCodes debe ser una lista de códigos OMIE.");
  }
  return [...new Set(codes.map((code: string) => parseRequiredCodigo(code)))];
}

function parsePendingDeliveryCodes(value: unknown): PendingDeliveryCode[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every(isPendingDeliveryCode)) {
    throw new BadRequestException("pendingDeliveryCodes solo admite 4121, 4125 y 5219.");
  }
  return [...new Set(value)];
}

function parsePositiveInteger(value: unknown, fieldName: string) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new BadRequestException(`${fieldName} debe ser un entero positivo.`);
  }
  return parsed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
