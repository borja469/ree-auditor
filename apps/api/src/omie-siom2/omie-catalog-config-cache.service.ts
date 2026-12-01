import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { OmieEnvironmentService } from "./omie-environment.service";
import type { OmieConsultaCatalogoItem } from "./omie-siom2.types";

const LEASE_MS = 90_000;
const POLL_MS = 250;
const WAIT_MS = 180_000;

/** Individual SIOM2 definitions are deployment data. No official expiry is assumed. */
@Injectable()
export class OmieCatalogConfigCacheService {
  constructor(private readonly prisma: PrismaService, private readonly environment: OmieEnvironmentService) {}

  async getOrFetch(code: string, fetch: () => Promise<{ item: OmieConsultaCatalogoItem; originalBody: Buffer }>,
    catalogItem?: OmieConsultaCatalogoItem, catalogGeneratedAt?: string): Promise<OmieConsultaCatalogoItem> {
    const environment = this.environment.environment();
    const started = Date.now();
    while (true) {
      const decision = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`omie-config-${environment}-${code}`}))::text`;
        const current = await tx.omieSiom2CatalogConfig.findUnique({ where: { environment_code: { environment, code } } });
        if (current?.item && !current.invalidatedAt) {
          if (catalogItem && catalogGeneratedAt && current.obtainedAt &&
            Date.parse(catalogGeneratedAt) > current.obtainedAt.getTime()) return { state: "cached" as const, item: catalogItem };
          return { state: "cached" as const, item: current.item };
        }
        if (!current && catalogItem) return { state: "cached" as const, item: catalogItem };
        const now = (await tx.$queryRaw<Array<{ instant: Date }>>`SELECT CURRENT_TIMESTAMP AS instant`)[0].instant;
        if (current?.leaseToken && current.leaseUntil && current.leaseUntil > now) return { state: "waiting" as const };
        const token = randomUUID();
        await tx.omieSiom2CatalogConfig.upsert({ where: { environment_code: { environment, code } },
          create: { environment, code, leaseToken: token, leaseUntil: new Date(now.getTime() + LEASE_MS) },
          update: { leaseToken: token, leaseUntil: new Date(now.getTime() + LEASE_MS) } });
        return { state: "claimed" as const, token };
      });
      if (decision.state === "cached") return decision.item as OmieConsultaCatalogoItem;
      if (decision.state === "waiting") {
        if (Date.now() - started > WAIT_MS) throw new ServiceUnavailableException(`Configuración ${code}: otra instancia sigue obteniéndola; espera agotada.`);
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        continue;
      }
      const token = decision.token;
      const heartbeat = setInterval(() => { void this.extend(environment, code, token); }, 5_000);
      try {
        const fetched = await fetch();
        const accepted = await this.prisma.omieSiom2CatalogConfig.updateMany({
          where: { environment, code, leaseToken: token },
          data: { item: fetched.item as unknown as Prisma.InputJsonValue,
            originalBody: Uint8Array.from(fetched.originalBody), obtainedAt: new Date(), invalidatedAt: null,
            leaseToken: null, leaseUntil: null }
        });
        if (accepted.count !== 1) throw new ServiceUnavailableException(`Configuración ${code}: la propiedad de la actualización cambió; respuesta descartada.`);
        return fetched.item;
      } catch (error) {
        await this.prisma.omieSiom2CatalogConfig.updateMany({ where: { environment, code, leaseToken: token },
          data: { leaseToken: null, leaseUntil: null } });
        throw error;
      } finally { clearInterval(heartbeat); }
    }
  }

  /** Explicit renewal; the old validated definition remains available for diagnosis. */
  async invalidate(code: string) {
    const environment = this.environment.environment();
    await this.prisma.omieSiom2CatalogConfig.upsert({ where: { environment_code: { environment, code } },
      create: { environment, code, invalidatedAt: new Date() }, update: { invalidatedAt: new Date() } });
  }

  private async extend(environment: string, code: string, token: string) {
    try {
      await this.prisma.omieSiom2CatalogConfig.updateMany({ where: { environment, code, leaseToken: token },
        data: { leaseUntil: new Date(Date.now() + LEASE_MS) } });
    } catch { /* A failed heartbeat leaves the fenced lease to expire. */ }
  }
}
