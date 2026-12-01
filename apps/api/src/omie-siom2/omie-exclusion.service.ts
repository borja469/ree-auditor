import { ConflictException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { OmieEnvironmentService } from "./omie-environment.service";
import { decodeRefreshBody, sanitizeDiagnostic } from "./omie-minimum-interval.service";
import { validateRespuestaElements } from "./omie-encolumnada-validation";

const OMIE_NS = "http://www.omel.es/Schemas";
const SOAP_NS = "http://schemas.xmlsoap.org/soap/envelope/";
const LEASE_MS = 90_000;
const FAILURE_COOLDOWN_MS = 60_000;
const POLL_MS = 250;
const WAIT_SLICE_MS = 30_000;
// Local conservative policy. OMIE's slide does not specify endpoint inclusion or a margin.
export const EXCLUSION_END_MARGIN_MS = 1_000;

export type ExclusionRule = { code: string; title?: string | null; hourStart: string; hourEnd: string; accessType: string };
export type ExclusionDecision = { allowed: boolean; continueAt?: Date };

export class OmieExclusionDeferredError extends ConflictException {
  constructor(readonly code: string, readonly nextAllowedAt: Date, readonly timeZone: string) {
    const local = new Intl.DateTimeFormat("es-ES", { timeZone, dateStyle: "short", timeStyle: "medium" }).format(nextAllowedAt);
    super(`OMIE excluye la consulta ${code} hasta ${local} (${timeZone}). No se ha enviado la petición.`);
  }
}

export function parse8100(xml: string): ExclusionRule[] {
  const errors: string[] = [];
  const document = new DOMParser({ onError: (level, message) => { if (level !== "warning") errors.push(message); } })
    .parseFromString(xml, "text/xml");
  if (errors.length || !document.documentElement) throw new Error(`XML 8100 no válido: ${errors.join("; ") || "sin raíz"}`);
  const elements = Array.from(document.getElementsByTagName("*"));
  if (elements.some((element) => element.localName === "Fault" && element.namespaceURI === SOAP_NS)) {
    throw new Error("La respuesta 8100 contiene SOAP Fault.");
  }
  const response = elements.find((element) => element.localName === "RespuestaEjecucionConsultaEncolumnada" && element.namespaceURI === OMIE_NS);
  const code = response && Array.from(response.getElementsByTagName("*")).find((element) => element.localName === "CodConsulta" && element.namespaceURI === OMIE_NS);
  if (response) validateRespuestaElements(response, "8100");
  if (!response || code?.getAttribute("v") !== "8100") throw new Error("La respuesta recibida no es una ejecución 8100 válida.");
  const rows = Array.from(response.getElementsByTagName("*"))
    .filter((element) => element.localName === "Fila" && element.namespaceURI === OMIE_NS);
  return rows.map((element) => {
    const row: Record<string, string> = {};
    for (const field of Array.from(element.childNodes).filter((node) => node.nodeType === 1)) {
      if (field.namespaceURI !== OMIE_NS) throw new Error("Fila 8100 con campo de namespace inesperado.");
      const name = (field as unknown as XmlElement).getAttribute("n");
      if (!name) throw new Error("Fila 8100 con campo sin nombre.");
      if (Object.hasOwn(row, name)) throw new Error(`Fila 8100 con campo duplicado ${name}.`);
      row[name] = (field as unknown as XmlElement).getAttribute("v") ?? "";
    }
    const code = row.CdConsult?.trim();
    const hourStart = row.HoraIni?.trim();
    const hourEnd = row.HoraFin?.trim();
    const accessType = row.TipoAcceso?.trim();
    if (!code || !/^\d+$/.test(code) || code.length > 20) throw new Error("Fila 8100 sin código de consulta interpretable.");
    // Keep unknown values in the accepted snapshot. The common send gate blocks
    // only this code with an explicit reason, while other codes remain usable.
    return { code, title: row.Titulo?.trim() || null, hourStart: hourStart ?? "", hourEnd: hourEnd ?? "", accessType: accessType ?? "" };
  });
}

function validClock(value: string) {
  const match = /^(\d{2}):(\d{2}):(\d{2})$/.exec(value);
  return Boolean(match && Number(match[1]) < 24 && Number(match[2]) < 60 && Number(match[3]) < 60);
}

function clockSeconds(value: string) {
  const [hour, minute, second] = value.split(":").map(Number);
  return hour * 3600 + minute * 60 + second;
}

function localSeconds(instant: Date, formatter: Intl.DateTimeFormat) {
  const parts = Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, part.value]));
  return Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
}

function contains(rule: ExclusionRule, second: number) {
  const start = clockSeconds(rule.hourStart), end = clockSeconds(rule.hourEnd);
  // Closed interval, including HoraIni and HoraFin; overnight intervals wrap to the next day.
  return start <= end ? second >= start && second <= end : second >= start || second <= end;
}

export function exclusionDecision(rules: ExclusionRule[], code: string, instant: Date, timeZone: string): ExclusionDecision {
  for (const rule of rules.filter((item) => item.code === code)) {
    if (!["AMBAS", "Web Service", "Web"].includes(rule.accessType)) {
      throw new Error(`Consulta ${code} bloqueada: TipoAcceso 8100 no reconocido: ${sanitizeDiagnostic(rule.accessType || "(vacío)")}.`);
    }
    if (!validClock(rule.hourStart) || !validClock(rule.hourEnd)) {
      throw new Error(`Consulta ${code} bloqueada: intervalo 8100 sin HoraIni/HoraFin interpretable (${sanitizeDiagnostic(rule.hourStart || "(vacío)")}–${sanitizeDiagnostic(rule.hourEnd || "(vacío)")}).`);
    }
  }
  const relevant = rules.filter((rule) => rule.code === code && (rule.accessType === "AMBAS" || rule.accessType === "Web Service"));
  const formatter = new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const excluded = (at: Date) => relevant.some((rule) =>
    contains(rule, localSeconds(at, formatter)) ||
    contains(rule, localSeconds(new Date(at.getTime() - EXCLUSION_END_MARGIN_MS), formatter)));
  if (!excluded(instant)) return { allowed: true };
  // Walk UTC time so daylight-saving transitions are resolved by the configured IANA zone,
  // not by the container's timezone or a guessed fixed offset.
  let lastExcluded = instant.getTime();
  let firstAllowed = 0;
  for (let cursor = lastExcluded + 60_000; cursor <= instant.getTime() + 48 * 3600_000; cursor += 60_000) {
    if (!excluded(new Date(cursor))) { firstAllowed = cursor; break; }
    lastExcluded = cursor;
  }
  if (!firstAllowed) throw new Error(`No se pudo resolver el fin de exclusión 8100 para ${code} en 48 horas.`);
  while (firstAllowed - lastExcluded > 1_000) {
    const middle = lastExcluded + Math.max(1_000, Math.floor((firstAllowed - lastExcluded) / 2_000) * 1_000);
    if (excluded(new Date(middle))) lastExcluded = middle;
    else firstAllowed = middle;
  }
  return { allowed: false, continueAt: new Date(firstAllowed) };
}

@Injectable()
export class OmieExclusionService {
  constructor(private readonly prisma: PrismaService, private readonly environment: OmieEnvironmentService) {}

  async saveSnapshot(originalBody: Buffer, contentType: string | null, contentEncoding?: string | null,
    token?: string, attemptId?: string, obtainedAt?: Date) {
    const xml = decodeRefreshBody(originalBody, contentEncoding);
    const rules = parse8100(xml);
    const environment = this.environment.environment();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-8100-${environment}`}))::text`;
      const current = await tx.omieSiom2ExclusionSnapshot.findUnique({ where: { environment } });
      if (token && current?.refreshToken !== token) throw new Error("Lease de actualización 8100 perdido.");
      const effectiveAt = obtainedAt ?? (await tx.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
      await tx.omieSiom2ExclusionSnapshot.upsert({ where: { environment },
        create: { environment, obtainedAt: effectiveAt, originalBody: Uint8Array.from(originalBody), contentType, contentEncoding },
        update: { obtainedAt: effectiveAt, originalBody: Uint8Array.from(originalBody), contentType, contentEncoding,
          refreshToken: null, refreshLeaseUntil: null, refreshFailedAt: null, refreshError: null } });
      await tx.omieSiom2ExclusionRule.deleteMany({ where: { environment } });
      if (rules.length) await tx.omieSiom2ExclusionRule.createMany({ data: rules.map((rule) => ({ environment, ...rule, obtainedAt: effectiveAt })) });
      if (attemptId) await tx.omieSiom2ExclusionAttempt.update({ where: { id: attemptId }, data: { acceptedAt: effectiveAt, validationError: null } });
    });
    return rules.length;
  }

  async recordAttempt(response: { statusCode: number; headers: Record<string, string | string[] | undefined>; rawBody: Buffer }, operationId?: string) {
    const get = (name: string) => {
      const value = Object.entries(response.headers).find(([key]) => key.toLowerCase() === name)?.[1];
      return Array.isArray(value) ? value[0] ?? null : value ?? null;
    };
    return (await this.prisma.omieSiom2ExclusionAttempt.create({ data: {
      environment: this.environment.environment(), operationId, statusCode: response.statusCode,
      contentType: get("content-type"), contentEncoding: get("content-encoding"), originalBody: Uint8Array.from(response.rawBody)
    } })).id;
  }

  async failAttempt(id: string, error: unknown) {
    await this.prisma.omieSiom2ExclusionAttempt.update({ where: { id }, data: {
      validationError: sanitizeDiagnostic(error instanceof Error ? error.message : String(error))
    } });
  }

  async ensureFresh(maxAgeMs: number, refresh: (token: string) => Promise<void>, now: () => Date = () => new Date(),
    pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
    const environment = this.environment.environment();
    while (true) {
      const decision = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-8100-${environment}`}))::text`;
        const snapshot = await tx.omieSiom2ExclusionSnapshot.findUnique({ where: { environment } });
        if (!snapshot) throw new ServiceUnavailableException(`OMIE ${environment}: falta snapshot inicial 8100; bloqueo horario no disponible.`);
        if (snapshot.obtainedAt.getTime() + maxAgeMs > now().getTime()) return { state: "fresh" as const };
        if (snapshot.refreshLeaseUntil && snapshot.refreshLeaseUntil > now()) return {
          state: snapshot.refreshToken ? "waiting" as const : "failed" as const,
          until: snapshot.refreshLeaseUntil, error: snapshot.refreshError
        };
        const token = randomUUID();
        await tx.omieSiom2ExclusionSnapshot.update({ where: { environment }, data: {
          refreshToken: token, refreshLeaseUntil: new Date(now().getTime() + LEASE_MS)
        } });
        return { state: "claimed" as const, token };
      });
      if (decision.state === "fresh") return;
      if (decision.state === "failed") throw new ServiceUnavailableException(
        `OMIE 8100 caducada: actualización fallida (${decision.error}); nuevo intento no antes de ${decision.until!.toISOString()}.`);
      if (decision.state === "waiting") { await pause(POLL_MS); continue; }
      const heartbeat = setInterval(() => { void this.prisma.omieSiom2ExclusionSnapshot.updateMany({
        where: { environment, refreshToken: decision.token }, data: { refreshLeaseUntil: new Date(Date.now() + LEASE_MS) }
      }).catch(() => undefined); }, 5_000);
      try { await refresh(decision.token!); return; }
      catch (error) {
        const message = sanitizeDiagnostic(error instanceof Error ? error.message : String(error));
        await this.prisma.omieSiom2ExclusionSnapshot.updateMany({ where: { environment, refreshToken: decision.token }, data: {
          refreshToken: null, refreshLeaseUntil: new Date(now().getTime() + FAILURE_COOLDOWN_MS),
          refreshFailedAt: now(), refreshError: message
        } });
        throw new ServiceUnavailableException(`OMIE 8100 caducada: actualización fallida (${message}); envío bloqueado.`);
      } finally { clearInterval(heartbeat); }
    }
  }

  async decision(code: string, timeZone: string, now: Date = new Date()) {
    const environment = this.environment.environment();
    const { snapshot, rules } = await this.prisma.$transaction(async (tx) => ({
      snapshot: await tx.omieSiom2ExclusionSnapshot.findUnique({ where: { environment }, select: { obtainedAt: true } }),
      rules: await tx.omieSiom2ExclusionRule.findMany({ where: { environment, code },
        select: { code: true, hourStart: true, hourEnd: true, accessType: true } })
    }), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    if (!snapshot) throw new ServiceUnavailableException(`OMIE ${environment}: falta snapshot 8100.`);
    try { return exclusionDecision(rules, code, now, timeZone); }
    catch (error) { throw new ServiceUnavailableException(error instanceof Error ? error.message : "Restricción 8100 no interpretable."); }
  }

  async isFresh(maxAgeMs: number, now: Date = new Date()) {
    const snapshot = await this.prisma.omieSiom2ExclusionSnapshot.findUnique({
      where: { environment: this.environment.environment() }, select: { obtainedAt: true }
    });
    return Boolean(snapshot && snapshot.obtainedAt.getTime() + maxAgeMs > now.getTime());
  }

  async status(code: string, timeZone: string, maxAgeMs: number, now: Date = new Date()) {
    const environment = this.environment.environment();
    const snapshot = await this.prisma.omieSiom2ExclusionSnapshot.findUnique({ where: { environment },
      select: { obtainedAt: true, refreshToken: true, refreshFailedAt: true, refreshLeaseUntil: true, refreshError: true } });
    if (!snapshot) return { enabled: true, configured: false, snapshotAt: null, rulesStale: true, nextAllowedAt: null };
    const choice = await this.decision(code, timeZone, now);
    return { enabled: true, configured: true, snapshotAt: snapshot.obtainedAt.toISOString(),
      rulesStale: snapshot.obtainedAt.getTime() + maxAgeMs <= now.getTime(),
      refreshState: snapshot.refreshToken ? "updating" : snapshot.refreshFailedAt ? "failed" : "idle",
      refreshError: snapshot.refreshError,
      refreshRetryAt: snapshot.refreshFailedAt && snapshot.refreshLeaseUntil && snapshot.refreshLeaseUntil > now
        ? snapshot.refreshLeaseUntil.toISOString() : null,
      nextAllowedAt: choice.continueAt?.toISOString() ?? null };
  }

  async waitUntilAllowed(code: string, timeZone: string, ensureFresh: () => Promise<void>, onWait: (until: Date) => void,
    now: () => Date = () => new Date(), pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
    while (true) {
      await ensureFresh();
      const choice = await this.decision(code, timeZone, now());
      if (choice.allowed) return;
      onWait(choice.continueAt!);
      await pause(Math.min(WAIT_SLICE_MS, Math.max(1, choice.continueAt!.getTime() - now().getTime())));
    }
  }
}
