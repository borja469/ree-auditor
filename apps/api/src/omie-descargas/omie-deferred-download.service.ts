import { Injectable, OnModuleInit } from "@nestjs/common";
import { Prisma, type OmieDeferredDownload } from "@prisma/client";
import { OmieEnvironmentService } from "../omie-siom2/omie-environment.service";
import { PrismaService } from "../prisma/prisma.service";
import type { OmieDownloadExecuteRequest } from "./omie-descargas.service";
import { canonicalDownloadIdentity } from "./omie-download-claim.service";

const LEASE_MS = 10 * 60_000;

@Injectable()
export class OmieDeferredDownloadService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService, private readonly environment: OmieEnvironmentService) {}

  async onModuleInit() {
    const environment = this.environment.status().active;
    if (!environment) return;
    await this.prisma.omieDeferredDownload.updateMany({ where: { environment, status: "RUNNING",
      claimUntil: { lte: new Date() } }, data: { status: "INTERRUPTED",
      lastError: "Ejecución interrumpida; resultado no verificado. Revisión manual necesaria." } });
  }

  async enqueue(request: OmieDownloadExecuteRequest, runAfter: Date): Promise<OmieDeferredDownload> {
    const profile = this.environment.requireProfile();
    const environment = profile.environment;
    const requestKey = canonicalDownloadIdentity(request, environment, profile.agentCode!).identityKey;
    const where = { environment_requestKey: { environment, requestKey } };
    const current = await this.prisma.omieDeferredDownload.findUnique({ where });
    if (current) {
      if (current.status === "RUNNING") {
        if (current.claimUntil && current.claimUntil <= new Date()) {
          await this.prisma.omieDeferredDownload.updateMany({ where: { id: current.id, status: "RUNNING", claimUntil: { lte: new Date() } },
            data: { status: "INTERRUPTED", lastError: "Ejecución interrumpida; resultado no verificado. Revisión manual necesaria." } });
        }
        return this.prisma.omieDeferredDownload.findUniqueOrThrow({ where });
      }
      if (current.status === "INTERRUPTED") return current;
      await this.prisma.omieDeferredDownload.updateMany({
        where: { id: current.id, OR: [{ status: { not: "RUNNING" } }, { claimUntil: { lte: new Date() } }] },
        data: { request: request as unknown as Prisma.InputJsonValue, runAfter, status: "PENDING", claimUntil: null, lastError: null }
      });
      return this.prisma.omieDeferredDownload.findUniqueOrThrow({ where });
    }
    try {
      return await this.prisma.omieDeferredDownload.create({ data: {
        environment, requestKey, request: request as unknown as Prisma.InputJsonValue, runAfter
      } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return this.enqueue(request, runAfter);
      throw error;
    }
  }

  async claimDue(now = new Date()): Promise<OmieDeferredDownload | null> {
    const environment = this.environment.requireProfile().environment;
    const eligible = { environment, runAfter: { lte: now }, status: "PENDING" };
    const rows = await this.prisma.omieDeferredDownload.findMany({ where: eligible, orderBy: { runAfter: "asc" }, take: 10 });
    for (const row of rows) {
      const claimed = await this.prisma.omieDeferredDownload.updateMany({
        where: { id: row.id, ...eligible },
        data: { status: "RUNNING", claimUntil: new Date(now.getTime() + LEASE_MS), attempts: { increment: 1 } }
      });
      if (claimed.count === 1) return this.prisma.omieDeferredDownload.findUniqueOrThrow({ where: { id: row.id } });
    }
    return null;
  }

  async extendClaim(id: string) {
    await this.prisma.omieDeferredDownload.updateMany({ where: { id, status: "RUNNING" },
      data: { claimUntil: new Date(Date.now() + LEASE_MS) } });
  }

  async finish(id: string) {
    await this.prisma.omieDeferredDownload.update({ where: { id }, data: { status: "DONE", claimUntil: null, lastError: null } });
  }

  async coalesce(id: string, operationId: string) {
    await this.prisma.omieDeferredDownload.updateMany({ where: { id, status: "RUNNING" },
      data: { status: "COALESCED", claimUntil: null, lastError: `Atendida por operación equivalente ${operationId}.` } });
  }

  async defer(id: string, runAfter: Date) {
    await this.prisma.omieDeferredDownload.update({ where: { id }, data: { status: "PENDING", runAfter, claimUntil: null, lastError: null } });
  }

  async fail(id: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await this.prisma.omieDeferredDownload.update({ where: { id }, data: {
      status: "ERROR", claimUntil: null,
      lastError: message.replace(/https?:\/\/\S+/g, "[URL]").replace(/[A-Za-z0-9+/=]{24,}/g, "[REDACTED]").slice(0, 500)
    } });
  }
}
