import { BadRequestException, HttpException, HttpStatus } from "@nestjs/common";
import type { PrismaService } from "../prisma/prisma.service";

export type OmiePublicationRule = { code: string; session: string | null; dayOffset: number; time: string };
export const DEFAULT_PUBLICATION_RULES: OmiePublicationRule[] = [
  { code: "5202", session: null, dayOffset: -1, time: "13:10" },
  { code: "5603", session: "01", dayOffset: -1, time: "15:30" },
  { code: "5603", session: "02", dayOffset: -1, time: "22:30" },
  { code: "5603", session: "03", dayOffset: 0, time: "10:30" }
];

export function parsePublicationRules(value: unknown): OmiePublicationRule[] {
  if (!Array.isArray(value) || value.length > 12) throw new BadRequestException("Las reglas de publicación deben ser una lista de hasta 12 reglas.");
  const keys = new Set<string>();
  return value.map((row) => {
    if (!row || typeof row !== "object" || !["5302", "5608", "5219", "5202", "5603", "4125", "4121", "9230"].includes(row.code)) {
      throw new BadRequestException("Consulta no válida en las reglas de publicación.");
    }
    const needsSession = row.code === "5603" || row.code === "5608";
    if (needsSession ? !["01", "02", "03"].includes(row.session) : row.session !== null) {
      throw new BadRequestException("La sesión debe ser 01, 02 o 03 para 5603/5608 y null para las demás consultas.");
    }
    if (![-1, 0, 1].includes(row.dayOffset) || typeof row.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)) {
      throw new BadRequestException("Indica día anterior, mismo día o día siguiente y una hora válida HH:mm.");
    }
    const key = `${row.code}:${row.session}`;
    if (keys.has(key)) throw new BadRequestException("No se puede repetir una consulta y sesión en las reglas de publicación.");
    keys.add(key);
    return { code: row.code, session: row.session, dayOffset: row.dayOffset, time: row.time };
  });
}

export async function readPublicationRules(prisma: PrismaService): Promise<OmiePublicationRule[]> {
  const config = await prisma.omieAutomationConfig.findUnique({ where: { id: 1 }, select: { publicationRules: true } });
  return config ? parsePublicationRules(config.publicationRules) : DEFAULT_PUBLICATION_RULES;
}

const madridClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});

export class OmiePublicationPendingError extends HttpException {
  constructor(readonly availableFrom: string) {
    super({ status: "ESPERANDO_PUBLICACION", availableFrom,
      message: `Esperando publicación. Consulta habilitada desde ${availableFrom} (Europe/Madrid). Se comprobará en la próxima ejecución general o manual.` }, HttpStatus.CONFLICT);
  }
}

/** Operational publication windows, relative to the delivery date. Never schedules retries. */
export function assertOmiePublicationReady(code: string, deliveryDate: string | undefined, session?: string | null, now = new Date(), rules = DEFAULT_PUBLICATION_RULES): void {
  const normalizedSession = code === "5603" || code === "5608" ? session?.padStart(2, "0") || null : null;
  const rule = rules.find((item) => item.code === code && item.session === normalizedSession);
  if (!rule) return;
  const date = new Date(`${deliveryDate}T00:00:00Z`);
  if (!deliveryDate || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== deliveryDate) {
    throw new BadRequestException("Fecha de entrega no válida.");
  }
  date.setUTCDate(date.getUTCDate() + rule.dayOffset);
  const availableFrom = `${date.toISOString().slice(0, 10)} ${rule.time}`;
  if (madridClock.format(now) < availableFrom) throw new OmiePublicationPendingError(availableFrom);
}
