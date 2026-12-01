import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { randomUUID, createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { DOMParser } from "@xmldom/xmldom";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { PrismaService } from "../prisma/prisma.service";
import { extractOmieConsultaEncolumnada } from "./omie-consulta-encolumnada.parser";
import { OmieEnvironmentService, type OmieEnvironment } from "./omie-environment.service";
import { validateRespuestaElements } from "./omie-encolumnada-validation";

// Operational safety margin, not an OMIE rule. Response completion is an upper
// bound for server receipt; a failed request is held until after its timeout.
export const OMIE_MINIMUM_MARGIN_MS = 1000;
// Local safeguard for control queries omitted from a valid 8101 catalog.
// This is not an interval supplied by OMIE.
export const OMIE_CONTROL_FLOOR_MS = 60_000;
const NO_PUBLISHED_MINIMUM = { agentMs: 0, certMs: 0 };
const MAX_WAIT_SLICE_MS = 30_000;

function controlFloor(code: string) {
  return code === "8100" || code === "8101" ? { agentMs: OMIE_CONTROL_FLOOR_MS, certMs: OMIE_CONTROL_FLOOR_MS } : null;
}

export type OmieMinimumIdentity = { agentCode: string; certificateFingerprint: string };
export type OmieMinimumReservation = { token: string; environment: OmieEnvironment; code: string; keys: Array<{ scope: string; identityHash: string }> };
export type OmieMinimumDecision = { reservation?: OmieMinimumReservation; continueAt?: Date };
export type OmieRefreshDecision = { state: "fresh" | "claimed" | "waiting" | "failed"; token?: string; retryAt?: Date; error?: string };
const REFRESH_LEASE_MS = 90_000;
const REFRESH_FAILURE_COOLDOWN_MS = 60_000;
const REFRESH_POLL_MS = 250;

@Injectable()
export class OmieMinimumIntervalService {
  constructor(private readonly prisma: PrismaService, private readonly environment: OmieEnvironmentService) {}

  async recordRefreshResponse(response: { statusCode: number; headers: Record<string, string | string[] | undefined>; rawBody: Buffer }, operationId?: string) {
    const environment = this.environment.environment();
    const contentType = headerValue(response.headers, "content-type");
    const contentEncoding = headerValue(response.headers, "content-encoding");
    const attempt = await this.prisma.omieSiom2RefreshAttempt.create({ data: {
      environment, operationId, statusCode: response.statusCode, contentType, contentEncoding,
      originalBody: Uint8Array.from(response.rawBody)
    } });
    return attempt.id;
  }

  async markRefreshAttempt(id: string, error?: unknown) {
    const validationError = error ? sanitizeDiagnostic(error instanceof Error ? error.message : String(error)) : null;
    await this.prisma.omieSiom2RefreshAttempt.update({ where: { id }, data: {
      acceptedAt: error ? null : new Date(), validationError
    } });
  }

  async saveSnapshot(originalBody: Buffer, obtainedAt: Date | undefined, contentType: string | null, token?: string,
    contentEncoding?: string | null, attemptId?: string) {
    const xml = decodeRefreshBody(originalBody, contentEncoding);
    validateExecuted8101(xml);
    const table = extractOmieConsultaEncolumnada(xml);
    if (!table?.filas.length) {
      throw new Error("Respuesta 8101 sin filas válidas.");
    }
    const rows = table.filas.map((row) => {
      if (!/^\d+$/.test(row.CdConsult ?? "") || !/^\d+$/.test(row.TMinAge ?? "") || !/^\d+$/.test(row.TMinCert ?? "")) {
        throw new Error("Respuesta 8101 con código o mínimos no numéricos.");
      }
      const agentMs = Number(row.TMinAge), certMs = Number(row.TMinCert);
      if (!Number.isSafeInteger(agentMs) || !Number.isSafeInteger(certMs)) throw new Error("Mínimo 8101 fuera de rango.");
      return { code: row.CdConsult, title: row.Titulo ?? null, accessType: row.TipoAcceso ?? null, agentMs, certMs };
    });
    if (new Set(rows.map((row) => row.code)).size !== rows.length) throw new Error("Respuesta 8101 con códigos duplicados.");
    const environment = this.environment.environment();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-8101-${environment}`}))::text`;
      const effectiveAt = obtainedAt ?? (await tx.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
      if (token) {
        const current = await tx.omieSiom2MinimumSnapshot.findUnique({ where: { environment } });
        if (current?.refreshToken !== token) throw new Error("Lease de actualización 8101 perdido; respuesta descartada.");
      }
      await tx.omieSiom2MinimumSnapshot.upsert({
        where: { environment },
        create: { environment, obtainedAt: effectiveAt, originalBody: Uint8Array.from(originalBody), contentType },
        update: { obtainedAt: effectiveAt, originalBody: Uint8Array.from(originalBody), contentType, refreshLeaseUntil: null,
          refreshToken: null, refreshFailedAt: null, refreshError: null, invalidatedAt: null, invalidReason: null }
      });
      await tx.omieSiom2MinimumRule.deleteMany({ where: { environment, code: { notIn: rows.map((row) => row.code) } } });
      for (const row of rows) {
        await tx.omieSiom2MinimumRule.upsert({
          where: { environment_code: { environment, code: row.code } },
          create: { environment, ...row, obtainedAt: effectiveAt },
          update: { ...row, obtainedAt: effectiveAt }
        });
      }
      if (attemptId) await tx.omieSiom2RefreshAttempt.update({ where: { id: attemptId }, data: { acceptedAt: effectiveAt, validationError: null } });
    });
    return rows.length;
  }

  async claimRefresh(maxAgeMs: number, now?: Date): Promise<OmieRefreshDecision> {
    const environment = this.environment.environment();
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-8101-${environment}`}))::text`;
      const instant = now ?? (await tx.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
      const snapshot = await tx.omieSiom2MinimumSnapshot.findUnique({ where: { environment } });
      if (!snapshot) throw new ServiceUnavailableException(`OMIE ${environment}: no existe respuesta inicial 8101; envíos bloqueados.`);
      if (!snapshot.invalidatedAt && snapshot.obtainedAt.getTime() + maxAgeMs > instant.getTime()) return { state: "fresh" };
      if (snapshot.refreshLeaseUntil && snapshot.refreshLeaseUntil > instant) {
        if (snapshot.refreshToken) return { state: "waiting", retryAt: snapshot.refreshLeaseUntil };
        return { state: "failed", retryAt: snapshot.refreshLeaseUntil, error: snapshot.refreshError ?? "Actualización 8101 en pausa tras un fallo." };
      }
      const token = randomUUID();
      await tx.omieSiom2MinimumSnapshot.update({ where: { environment }, data: {
        refreshLeaseUntil: new Date(instant.getTime() + REFRESH_LEASE_MS), refreshToken: token
      } });
      return { state: "claimed", token };
    });
  }

  async extendRefresh(token: string) {
    const environment = this.environment.environment();
    const instant = (await this.prisma.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
    await this.prisma.omieSiom2MinimumSnapshot.updateMany({ where: { environment, refreshToken: token },
      data: { refreshLeaseUntil: new Date(instant.getTime() + REFRESH_LEASE_MS) } });
  }

  async failRefresh(token: string, error: string, now?: Date) {
    const environment = this.environment.environment();
    const instant = now ?? (await this.prisma.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
    await this.prisma.omieSiom2MinimumSnapshot.updateMany({ where: { environment, refreshToken: token },
      data: { refreshLeaseUntil: new Date(instant.getTime() + REFRESH_FAILURE_COOLDOWN_MS), refreshToken: null,
        refreshFailedAt: instant, refreshError: error.slice(0, 500) } });
  }

  async ensureFresh(maxAgeMs: number, refresh: (token: string) => Promise<void>, now?: () => Date,
    pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
    while (true) {
      const decision = await this.claimRefresh(maxAgeMs, now?.());
      if (decision.state === "fresh") return;
      if (decision.state === "failed") {
        throw new ServiceUnavailableException(`OMIE 8101 caducada: actualización fallida (${decision.error}); nuevo intento no antes de ${decision.retryAt!.toISOString()}.`);
      }
      if (decision.state === "waiting") {
        await pause(REFRESH_POLL_MS);
        continue;
      }
      const token = decision.token!;
      const heartbeat = setInterval(() => { void this.extendRefresh(token).catch(() => undefined); }, 5_000);
      try {
        await refresh(token);
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await this.failRefresh(token, message, now?.());
        throw new ServiceUnavailableException(`OMIE 8101 caducada: actualización fallida (${message}); envío bloqueado.`);
      } finally { clearInterval(heartbeat); }
    }
  }

  async invalidateForFrequency(code: string, reason: string, now?: Date) {
    const environment = this.environment.environment();
    const instant = now ?? (await this.prisma.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
    await this.prisma.omieSiom2MinimumSnapshot.updateMany({ where: { environment },
      data: { invalidatedAt: instant, invalidReason: `${code}: ${reason}`.slice(0, 200) } });
  }

  async extendRetryBarrier(until: Date, reason: string) {
    const environment = this.environment.environment();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-retry-${environment}`}))::text`;
      const existing = await tx.omieSiom2RetryBarrier.findUnique({ where: { environment } });
      if (existing && existing.blockedUntil >= until) return;
      await tx.omieSiom2RetryBarrier.upsert({ where: { environment },
        create: { environment, blockedUntil: until, reason: reason.slice(0, 200) },
        update: { blockedUntil: until, reason: reason.slice(0, 200) } });
    });
  }

  async waitForRetryBarrier(onWait: (until: Date) => void, now: () => Date = () => new Date(),
    pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
    while (true) {
      const environment = this.environment.environment();
      const barrier = await this.prisma.omieSiom2RetryBarrier.findUnique({ where: { environment } });
      if (!barrier || barrier.blockedUntil <= now()) return;
      onWait(barrier.blockedUntil);
      await pause(Math.min(MAX_WAIT_SLICE_MS, Math.max(1, barrier.blockedUntil.getTime() - now().getTime())));
    }
  }

  async reserve(code: string, identity: OmieMinimumIdentity, timeoutMs: number, now?: Date): Promise<OmieMinimumDecision> {
    const environment = this.environment.environment();
    const keys = [
      { scope: "AGENT", identityHash: digest(`agent:${identity.agentCode}`) },
      { scope: "CERT", identityHash: identity.certificateFingerprint.toLowerCase() }
    ];
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-8101-${environment}-${code}`}))::text`;
      const instant = now ?? (await tx.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
      const storedRule = await tx.omieSiom2MinimumRule.findUnique({ where: { environment_code: { environment, code } } });
      const snapshot = !storedRule
        ? await tx.omieSiom2MinimumSnapshot.findUnique({ where: { environment }, select: { obtainedAt: true } }) : null;
      const rule = storedRule ?? (snapshot ? controlFloor(code) ?? NO_PUBLISHED_MINIMUM : null);
      if (!rule) throw new ServiceUnavailableException(`OMIE ${environment}: no existe respuesta inicial 8101; envío bloqueado.`);
      const gates = await Promise.all(keys.map(({ scope, identityHash }) => tx.omieSiom2MinimumGate.findUnique({
        where: { environment_code_scope_identityHash: { environment, code, scope, identityHash } }
      })));
      const effectiveUntil = gates.map((gate, index) => {
        if (!gate) return instant;
        const minimum = index === 0 ? rule.agentMs : rule.certMs;
        return new Date(Math.max(gate.blockedUntil.getTime(), gate.anchorAt.getTime() + minimum + OMIE_MINIMUM_MARGIN_MS, gate.pendingUntil?.getTime() ?? 0));
      });
      const continueAt = new Date(Math.max(...effectiveUntil.map((date) => date.getTime())));
      if (continueAt.getTime() > instant.getTime()) return { continueAt };
      const token = randomUUID();
      // Worst-case hold while a request may reach OMIE but has not responded.
      const pendingUntil = new Date(instant.getTime() + timeoutMs);
      for (let i = 0; i < keys.length; i++) {
        const { scope, identityHash } = keys[i];
        const minimum = i === 0 ? rule.agentMs : rule.certMs;
        const blockedUntil = new Date(pendingUntil.getTime() + minimum + OMIE_MINIMUM_MARGIN_MS);
        await tx.omieSiom2MinimumGate.upsert({
          where: { environment_code_scope_identityHash: { environment, code, scope, identityHash } },
          create: { environment, code, scope, identityHash, anchorAt: pendingUntil, pendingUntil, pendingToken: token, blockedUntil },
          update: { anchorAt: pendingUntil, pendingUntil, pendingToken: token, blockedUntil }
        });
      }
      return { reservation: { token, environment, code, keys } };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async finish(reservation: OmieMinimumReservation, responseReceived: boolean, now?: Date) {
    if (!responseReceived) return; // Keep the conservative hold after any ambiguous transport error.
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-8101-${reservation.environment}-${reservation.code}`}))::text`;
      const instant = now ?? (await tx.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
      const rule = await tx.omieSiom2MinimumRule.findUnique({ where: { environment_code: { environment: reservation.environment, code: reservation.code } } })
        ?? controlFloor(reservation.code) ?? NO_PUBLISHED_MINIMUM;
      if (!rule) return;
      for (const { scope, identityHash } of reservation.keys) {
        const gate = await tx.omieSiom2MinimumGate.findUnique({ where: {
          environment_code_scope_identityHash: { environment: reservation.environment, code: reservation.code, scope, identityHash }
        } });
        if (gate?.pendingToken !== reservation.token) continue;
        const minimum = scope === "AGENT" ? rule.agentMs : rule.certMs;
        await tx.omieSiom2MinimumGate.update({
          where: { environment_code_scope_identityHash: { environment: reservation.environment, code: reservation.code, scope, identityHash } },
          data: { anchorAt: instant, pendingUntil: null, pendingToken: null, blockedUntil: new Date(instant.getTime() + minimum + OMIE_MINIMUM_MARGIN_MS) }
        });
      }
    });
  }

  async cancelBeforeSend(reservation: OmieMinimumReservation) {
    // A reservation is only removed before executeRequestOnce. Never clear an ambiguous send.
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-8101-${reservation.environment}-${reservation.code}`}))::text`;
      for (const key of reservation.keys) {
        await tx.omieSiom2MinimumGate.deleteMany({ where: {
          environment: reservation.environment, code: reservation.code, scope: key.scope,
          identityHash: key.identityHash, pendingToken: reservation.token
        } });
      }
    });
  }

  async extendPending(reservation: OmieMinimumReservation, timeoutMs: number) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-8101-${reservation.environment}-${reservation.code}`}))::text`;
      const instant = (await tx.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
      const rule = await tx.omieSiom2MinimumRule.findUnique({ where: {
        environment_code: { environment: reservation.environment, code: reservation.code }
      } }) ?? controlFloor(reservation.code) ?? NO_PUBLISHED_MINIMUM;
      if (!rule) return;
      const pendingUntil = new Date(instant.getTime() + timeoutMs);
      for (const { scope, identityHash } of reservation.keys) {
        const minimum = scope === "AGENT" ? rule.agentMs : rule.certMs;
        await tx.omieSiom2MinimumGate.updateMany({ where: {
          environment: reservation.environment, code: reservation.code, scope, identityHash, pendingToken: reservation.token
        }, data: {
          anchorAt: pendingUntil, pendingUntil,
          blockedUntil: new Date(pendingUntil.getTime() + minimum + OMIE_MINIMUM_MARGIN_MS)
        } });
      }
    });
  }

  async status(code: string, identity: OmieMinimumIdentity, maxAgeMs?: number) {
    const environment = this.environment.environment();
    const [rule, snapshot, retryBarrier] = await Promise.all([
      this.prisma.omieSiom2MinimumRule.findUnique({ where: { environment_code: { environment, code } } }),
      this.prisma.omieSiom2MinimumSnapshot.findUnique({ where: { environment } }),
      this.prisma.omieSiom2RetryBarrier.findUnique({ where: { environment } })
    ]);
    const effectiveRule = rule ?? (snapshot ? controlFloor(code) ?? NO_PUBLISHED_MINIMUM : null);
    if (!effectiveRule) return { environment, code, configured: false, nextAllowedAt: null };
    const keys = [
      { scope: "AGENT", identityHash: digest(`agent:${identity.agentCode}`), minimum: effectiveRule.agentMs },
      { scope: "CERT", identityHash: identity.certificateFingerprint.toLowerCase(), minimum: effectiveRule.certMs }
    ];
    const gates = await Promise.all(keys.map(({ scope, identityHash }) => this.prisma.omieSiom2MinimumGate.findUnique({
      where: { environment_code_scope_identityHash: { environment, code, scope, identityHash } }
    })));
    const nextAllowedAt = gates.reduce((latest, gate, index) => gate
      ? Math.max(latest, gate.blockedUntil.getTime(), gate.anchorAt.getTime() + keys[index].minimum + OMIE_MINIMUM_MARGIN_MS, gate.pendingUntil?.getTime() ?? 0)
      : latest, retryBarrier?.blockedUntil.getTime() ?? 0);
    const rulesStale = Boolean(maxAgeMs !== undefined && (!snapshot || Boolean(snapshot.invalidatedAt) || snapshot.obtainedAt.getTime() + maxAgeMs <= Date.now()));
    return { environment, code, configured: true, agentMs: effectiveRule.agentMs, certMs: effectiveRule.certMs,
      minimumSource: rule ? "OMIE_8101" : controlFloor(code) ? "LOCAL_CONTROL_FLOOR" : "NO_OMIE_RULE",
      obtainedAt: (rule?.obtainedAt ?? snapshot!.obtainedAt).toISOString(), nextAllowedAt: nextAllowedAt ? new Date(nextAllowedAt).toISOString() : null,
      pendingResponse: gates.some((gate) => Boolean(gate?.pendingToken && gate.pendingUntil && gate.pendingUntil > new Date())),
      rulesStale,
      refreshState: snapshot?.refreshToken ? "updating" : rulesStale && snapshot?.refreshFailedAt ? "failed" : "idle",
      refreshRetryAt: snapshot?.refreshFailedAt && snapshot.refreshLeaseUntil && snapshot.refreshLeaseUntil > new Date()
        ? snapshot.refreshLeaseUntil.toISOString() : null,
      refreshError: snapshot?.refreshError ?? null, invalidReason: snapshot?.invalidReason ?? null };
  }

  async waitForTurn(code: string, identity: OmieMinimumIdentity, timeoutMs: number, onWait: (continueAt: Date) => void,
    beforeReserve?: () => Promise<void>) {
    while (true) {
      if (beforeReserve) await beforeReserve();
      const decision = await this.reserve(code, identity, timeoutMs);
      if (decision.reservation) return decision.reservation;
      const continueAt = decision.continueAt!;
      onWait(continueAt);
      await new Promise((resolve) => setTimeout(resolve, Math.min(MAX_WAIT_SLICE_MS, Math.max(1, continueAt.getTime() - Date.now()))));
    }
  }

  async isFresh(maxAgeMs: number, now: Date = new Date()) {
    const snapshot = await this.prisma.omieSiom2MinimumSnapshot.findUnique({
      where: { environment: this.environment.environment() }, select: { obtainedAt: true, invalidatedAt: true }
    });
    return Boolean(snapshot && !snapshot.invalidatedAt && snapshot.obtainedAt.getTime() + maxAgeMs > now.getTime());
  }
}

function digest(value: string) { return createHash("sha256").update(value).digest("hex"); }

function headerValue(headers: Record<string, string | string[] | undefined>, name: string) {
  const value = Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export function sanitizeDiagnostic(message: string) {
  let safe = message;
  for (const secret of [process.env.OMIE_SIOM2_TEST_APPID, process.env.OMIE_SIOM2_APPID,
    process.env.OMIE_SIOM2_TEST_P12_PASSPHRASE, process.env.OMIE_SIOM2_P12_PASSPHRASE]) {
    if (secret) safe = safe.replaceAll(secret, "[REDACTED]");
  }
  return safe.replace(/https?:\/\/\S+/g, "[URL]").replace(/[A-Za-z0-9+/=]{24,}/g, "[REDACTED]").slice(0, 500);
}

export function decodeRefreshBody(body: Buffer, encoding?: string | null) {
  const normalized = encoding?.trim().toLowerCase();
  const decoded = normalized === "gzip" ? gunzipSync(body) : normalized === "deflate" ? inflateSync(body)
    : normalized === "br" ? brotliDecompressSync(body) : !normalized || normalized === "identity" ? body
      : (() => { throw new Error(`Codificación HTTP 8101 no admitida: ${normalized}`); })();
  return decoded.toString("utf8");
}

function validateExecuted8101(xml: string) {
  const errors: string[] = [];
  const doc = new DOMParser({ onError: (level, message) => { if (level !== "warning") errors.push(message); } }).parseFromString(xml, "text/xml");
  if (errors.length || !doc.documentElement) throw new Error(`XML 8101 no válido: ${errors.join("; ") || "sin raíz"}`);
  const elements = Array.from(doc.getElementsByTagName("*"));
  if (elements.some((element) => element.localName === "Fault")) throw new Error("La respuesta 8101 contiene SOAP Fault.");
  const response = elements.find((element) => element.localName === "RespuestaEjecucionConsultaEncolumnada");
  if (response) validateRespuestaElements(response, "8101");
  const children = response ? Array.from(response.childNodes).filter((node) => node.nodeType === 1) : [];
  const execution = children.find((node) => node.localName === "MensajeEjecucionConsulta");
  const code = children.find((node) => node.localName === "CodConsulta") ??
    (execution && Array.from(execution.childNodes).find((node) => node.nodeType === 1 && node.localName === "CodConsulta"));
  if (!response || !code || (code as unknown as { getAttribute(name: string): string | null }).getAttribute("v") !== "8101") {
    throw new Error("La respuesta recibida no es una ejecución 8101 válida.");
  }
}
