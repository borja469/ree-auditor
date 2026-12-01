import { ConflictException, Injectable, OnModuleInit } from "@nestjs/common";
import { Prisma, type OmieDownloadClaim } from "@prisma/client";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { OmieEnvironmentService } from "../omie-siom2/omie-environment.service";
import { normalizeOmieEnergiaSesion, normalizeOmieEnergiaUnidad } from "../omie-siom2/omie-energia";
import { PrismaService } from "../prisma/prisma.service";
import type { OmieDownloadExecuteRequest } from "./omie-descargas.service";
import { recordOmieDownloadAttempt } from "../omie-siom2/omie-download-attempt";

const LEASE_MS = 10 * 60_000;
type Ownership = Pick<OmieDownloadClaim, "environment" | "identityKey" | "ownerToken"> & {
  extend: () => Promise<void>; attach: (downloadId: string) => Promise<void> };
const ownership = new AsyncLocalStorage<Ownership>();

function stableObject(value: Record<string, string>) {
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}

/** Identity represents the actual SIOM2 parameters, not the shape of the UI request. */
export function canonicalDownloadIdentity(request: OmieDownloadExecuteRequest, environment: string, agent: string) {
  const code = String(request.codigoOmie);
  const date = request.fecha ?? request.fechaDesde;
  if (!date) throw new Error("La descarga requiere fecha.");
  const session = request.sesion ? normalizeOmieEnergiaSesion(request.sesion) : undefined;
  const unit = normalizeOmieEnergiaUnidad(request.uOfertante);
  let parameters: Record<string, string>;
  switch (code) {
    case "5302": parameters = { UOfertante: unit, FechaPrograma: date, UMedida: "E" }; break;
    case "5608":
      if (!session) throw new Error("La consulta 5608 requiere sesión.");
      parameters = { UOfertante: unit, Fecha: date, Sesion: session, UMedida: "E" }; break;
    case "5219": parameters = { UOfertante: unit, Fecha: date, UMedida: "P" }; break;
    case "5202": parameters = { FechaCasacion: date }; break;
    case "5603":
      if (!session) throw new Error("La consulta 5603 requiere sesión.");
      parameters = { Fecha: date, Sesion: session }; break;
    case "4125": parameters = { Fecha: date, Zona: "ES" }; break;
    case "4121": parameters = { DiaContratoDesde: request.fechaDesde ?? date, DiaContratoHasta: request.fechaHasta ?? request.fechaDesde ?? date }; break;
    case "9230": parameters = { Fecha: date, Version: String(request.version ?? 1), Agente: request.agente?.trim() || "STROM" }; break;
    default: throw new Error(`Código OMIE sin identidad de descarga: ${code}.`);
  }
  const canonical = { environment, agent, code, parameters: stableObject(parameters) };
  return { ...canonical, identityKey: createHash("sha256").update(JSON.stringify(canonical)).digest("hex") };
}

/** Locks the claim only for the duration of a database write, never across network waits. */
export async function fencedTransaction<T>(prisma: PrismaService, action: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  const current = ownership.getStore();
  if (!current) return prisma.$transaction(action);
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ owner_token: string; status: string }>>`
      SELECT owner_token, status FROM omie_download_claims
      WHERE environment = ${current.environment} AND identity_key = ${current.identityKey} FOR UPDATE`;
    if (rows[0]?.owner_token !== current.ownerToken || rows[0]?.status !== "RUNNING") {
      throw new ConflictException("La propiedad de la descarga OMIE ha cambiado; resultado antiguo descartado.");
    }
    return action(tx);
  });
}

export async function fencedWrite<T>(prisma: PrismaService, action: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  if (!ownership.getStore()) return action(prisma as unknown as Prisma.TransactionClient);
  return fencedTransaction(prisma, action);
}

export async function renewOmieDownloadClaimBeforeSend() {
  await ownership.getStore()?.extend();
}

export async function attachOmieDownloadId(downloadId: string) {
  await ownership.getStore()?.attach(downloadId);
}

@Injectable()
export class OmieDownloadClaimService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService, private readonly environment: OmieEnvironmentService) {}

  async onModuleInit() { await this.recoverAbandoned(); }

  private async databaseNow() {
    const rows = await this.prisma.$queryRaw<Array<{ now: Date }>>`SELECT NOW() AS now`;
    return rows[0].now;
  }

  async recoverAbandoned(reference?: Date) {
    const now = reference ?? await this.databaseNow();
    const environment = this.environment.status().active;
    if (!environment) return;
    const expired = await this.prisma.omieDownloadClaim.findMany({ where: { environment, status: "RUNNING",
      leaseUntil: { lte: now } }, take: 500 });
    for (const row of expired) await this.interruptExpired(row, now);
  }

  async claim(request: OmieDownloadExecuteRequest, operationId: string, force = false, scope = "DOWNLOAD") {
    const profile = this.environment.requireProfile();
    const identity = canonicalDownloadIdentity(request, profile.environment, profile.agentCode!);
    if (scope !== "DOWNLOAD") identity.identityKey = createHash("sha256").update(`${scope}:${identity.identityKey}`).digest("hex");
    const token = randomUUID();
    const now = await this.databaseNow();
    const data = { environment: identity.environment, identityKey: identity.identityKey, agent: identity.agent,
      code: identity.code, parameters: identity.parameters, operationId, ownerToken: token,
      status: "RUNNING", leaseUntil: new Date(now.getTime() + LEASE_MS), startedAt: now };
    try { return { acquired: true as const, row: await this.prisma.omieDownloadClaim.create({ data }) }; }
    catch (error) { if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error; }
    const current = await this.prisma.omieDownloadClaim.findUniqueOrThrow({ where: { environment_identityKey: {
      environment: identity.environment, identityKey: identity.identityKey } } });
    if (current.status === "RUNNING" && current.leaseUntil <= now) {
      await this.interruptExpired(current, now);
      const row = await this.prisma.omieDownloadClaim.findUniqueOrThrow({ where: { environment_identityKey: {
        environment: identity.environment, identityKey: identity.identityKey } } });
      return { acquired: false as const, row };
    }
    if (current.status === "RUNNING" || (current.status === "INTERRUPTED" && !force)) return { acquired: false as const, row: current };
    const updated = await this.prisma.omieDownloadClaim.updateMany({ where: {
      environment: identity.environment, identityKey: identity.identityKey, ownerToken: current.ownerToken,
      status: current.status
    }, data: { operationId, ownerToken: token, status: "RUNNING", leaseUntil: data.leaseUntil,
      startedAt: now, finishedAt: null, downloadId: null } });
    if (updated.count === 0) return { acquired: false as const, row: await this.prisma.omieDownloadClaim.findUniqueOrThrow({
      where: { environment_identityKey: { environment: identity.environment, identityKey: identity.identityKey } } }) };
    return { acquired: true as const, row: await this.prisma.omieDownloadClaim.findUniqueOrThrow({
      where: { environment_identityKey: { environment: identity.environment, identityKey: identity.identityKey } } }) };
  }

  claimHistoricalDay(date: string, operationId: string) {
    return this.claim({ codigoOmie: "4121", fechaDesde: date, fechaHasta: date }, operationId, true, "SIOM2_QUERY");
  }

  async run<T>(row: OmieDownloadClaim, action: () => Promise<T>, downloadId: (value: T) => string | undefined): Promise<T> {
    const key = { environment: row.environment, identityKey: row.identityKey, ownerToken: row.ownerToken,
      extend: () => this.extend(row).then(() => undefined),
      attach: (downloadId: string) => this.attach(row, downloadId) };
    const heartbeat = setInterval(() => void this.extend(row).catch(() => undefined), 30_000);
    heartbeat.unref();
    try {
      return await ownership.run(key, async () => {
        try {
          const result = await action();
          await this.finish(row, "DONE", downloadId(result));
          return result;
        } catch (error) {
          await this.finish(row, "ERROR");
          throw error;
        }
      });
    } finally { clearInterval(heartbeat); }
  }

  async extend(row: OmieDownloadClaim) {
    const now = await this.databaseNow();
    const changed = await this.prisma.omieDownloadClaim.updateMany({ where: { environment: row.environment,
      identityKey: row.identityKey, ownerToken: row.ownerToken, status: "RUNNING" },
      data: { leaseUntil: new Date(now.getTime() + LEASE_MS) } });
    if (changed.count !== 1) throw new ConflictException("La descarga OMIE perdió su reclamación.");
  }

  keepAlive(row: OmieDownloadClaim) {
    const timer = setInterval(() => void this.extend(row).catch(() => undefined), 30_000);
    timer.unref();
    return () => clearInterval(timer);
  }

  async complete(row: OmieDownloadClaim, status: "DONE" | "ERROR") {
    await this.finish(row, status);
  }

  private async attach(row: OmieDownloadClaim, downloadId: string) {
    const changed = await this.prisma.omieDownloadClaim.updateMany({ where: { environment: row.environment,
      identityKey: row.identityKey, ownerToken: row.ownerToken, status: "RUNNING" }, data: { downloadId } });
    if (changed.count !== 1) throw new ConflictException("La descarga OMIE perdió su reclamación.");
  }

  private async interruptExpired(row: OmieDownloadClaim, now: Date) {
    const changed = await this.prisma.omieDownloadClaim.updateMany({ where: { environment: row.environment,
      identityKey: row.identityKey, ownerToken: row.ownerToken, status: "RUNNING", leaseUntil: { lte: now } },
      data: { status: "INTERRUPTED", finishedAt: now } });
    if (changed.count !== 1 || !row.downloadId) return;
    const message = "Intento interrumpido; resultado de OMIE no verificable. No se repitió la consulta.";
    const where = { id: row.downloadId, estado: "DESCARGANDO" as const };
    if (["5302", "5608", "5219"].includes(row.code)) {
      await this.prisma.omieDownload.updateMany({ where, data: { estado: "ERROR", mensajeError: message } });
    } else if (["5202", "5603", "4125"].includes(row.code)) {
      await this.prisma.omiePriceDownload.updateMany({ where, data: { estado: "ERROR", mensajeError: message } });
    } else if (row.code === "4121") {
      await this.prisma.omieTransactionDownload.updateMany({ where, data: { estado: "ERROR", mensajeError: message } });
    }
    const kind = row.code === "4121" ? "transacciones" : row.code === "5219" ? "incrementos"
      : ["5302", "5608"].includes(row.code) ? "programas" : "precios";
    if (row.code !== "9230") await recordOmieDownloadAttempt({ kind, downloadId: row.downloadId,
      operationId: row.operationId, startedAt: row.startedAt, outcome: "INTERRUPTED", reason: message });
  }

  private async finish(row: OmieDownloadClaim, status: string, downloadId?: string) {
    const changed = await this.prisma.omieDownloadClaim.updateMany({ where: { environment: row.environment,
      identityKey: row.identityKey, ownerToken: row.ownerToken, status: "RUNNING" },
      data: { status, finishedAt: new Date(), ...(downloadId ? { downloadId } : {}) } });
    if (changed.count !== 1) throw new ConflictException("La descarga OMIE perdió su reclamación.");
  }
}
