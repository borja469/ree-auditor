import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { OmieEnvironmentService } from "./omie-environment.service";

export type OmieRestrictionKind = "8100" | "8101";
type PolicyState = "SIN_SNAPSHOT" | "SIN_POLITICA" | "VIGENTE" | "CADUCADO";

function positiveSeconds(raw: string | undefined): number | null {
  if (!raw?.trim()) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

@Injectable()
export class OmieRestrictionsReadService {
  private readonly policy = {
    "8100": {
      controlActive: process.env.OMIE_SIOM2_8100_BLOCK_ENABLED === "true",
      refreshActive: process.env.OMIE_SIOM2_8100_ON_DEMAND_ENABLED === "true",
      maxAgeSeconds: positiveSeconds(process.env.OMIE_SIOM2_8100_MAX_AGE_SECONDS),
      localTimeZone: process.env.OMIE_SIOM2_8100_TIME_ZONE?.trim() || null
    },
    "8101": {
      controlActive: true,
      refreshActive: process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED === "true",
      maxAgeSeconds: positiveSeconds(process.env.OMIE_SIOM2_8101_MAX_AGE_SECONDS),
      localTimeZone: null
    }
  };

  constructor(private readonly prisma: PrismaService, private readonly environment: OmieEnvironmentService) {}

  async read(kind: OmieRestrictionKind) {
    const environment = this.environment.environment();
    const readAt = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      if (kind === "8100") {
        const snapshot = await tx.omieSiom2ExclusionSnapshot.findUnique({ where: { environment },
          select: { obtainedAt: true, refreshToken: true, refreshFailedAt: true, refreshLeaseUntil: true } });
        const rows = snapshot ? await tx.omieSiom2ExclusionRule.findMany({
          where: { environment, obtainedAt: snapshot.obtainedAt },
          orderBy: [{ code: "asc" }, { hourStart: "asc" }, { hourEnd: "asc" }, { id: "asc" }],
          select: { code: true, title: true, hourStart: true, hourEnd: true, accessType: true }
        }) : [];
        return { snapshot, rows };
      }
      const snapshot = await tx.omieSiom2MinimumSnapshot.findUnique({ where: { environment },
        select: { obtainedAt: true, refreshToken: true, refreshFailedAt: true, refreshLeaseUntil: true } });
      const rows = snapshot ? await tx.omieSiom2MinimumRule.findMany({
        where: { environment, obtainedAt: snapshot.obtainedAt }, orderBy: { code: "asc" },
        select: { code: true, title: true, agentMs: true, certMs: true }
      }) : [];
      return { snapshot, rows };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const policy = this.policy[kind];
    const obtainedAt = result.snapshot?.obtainedAt ?? null;
    const ageMs = obtainedAt ? Math.max(0, readAt.getTime() - obtainedAt.getTime()) : null;
    const policyState: PolicyState = !obtainedAt ? "SIN_SNAPSHOT" : policy.maxAgeSeconds === null
      ? "SIN_POLITICA" : ageMs! > policy.maxAgeSeconds * 1_000 ? "CADUCADO" : "VIGENTE";
    const refreshStatus = !policy.refreshActive ? "DESACTIVADO"
      : result.snapshot?.refreshToken ? "ACTUALIZANDO"
        : result.snapshot?.refreshFailedAt && result.snapshot.refreshLeaseUntil && result.snapshot.refreshLeaseUntil > readAt
          ? "ERROR_EN_PAUSA" : result.snapshot?.refreshFailedAt ? "ULTIMO_INTENTO_FALLIDO" : "EN_ESPERA";
    return {
      environment, queryCode: kind, readAtUtc: readAt.toISOString(),
      obtainedAtUtc: obtainedAt?.toISOString() ?? null, ageMs, rowCount: result.rows.length,
      maxAgeSeconds: policy.maxAgeSeconds, policyState,
      controlActive: policy.controlActive, refreshActive: policy.refreshActive, refreshStatus,
      localTimeZone: kind === "8100" ? policy.localTimeZone : null,
      // The OMIE 8100 response provides clock strings, without a timezone or endpoint rule.
      omieTimeZone: null, omieBoundaryPolicy: null,
      rows: result.rows
    };
  }
}
