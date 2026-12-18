import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Prisma, type OmieBatchJob } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { OmieEnvironmentService } from "../omie-siom2/omie-environment.service";
import { buildAutomationDownloadDates, buildDailyBulkTasks, DEFAULT_ALWAYS_DOWNLOAD_CODES, OmieDescargasService, type OmieControlCodigo, type OmieDownloadDailyBulkItem } from "./omie-descargas.service";
import { DEFAULT_PENDING_DELIVERY_CODES, type PendingDeliveryCode } from "./omie-delivery-policy";

const POLL_MS = 3_000;
const LEASE_MS = 60_000;
const HEARTBEAT_MS = 15_000;
const ACTIVE = ["PENDING", "RUNNING"];

type DayRequest = { fecha: string; force: boolean; skipProcessed?: boolean; alwaysDownloadCodes?: OmieControlCodigo[]; pendingDeliveryCodes?: PendingDeliveryCode[] };
type AutomationRequest = { session: string; daysBack: number; dates: string[]; skipProcessed?: boolean; alwaysDownloadCodes?: OmieControlCodigo[]; pendingDeliveryCodes?: PendingDeliveryCode[] };
type ProgressItem = { fecha: string; item: OmieDownloadDailyBulkItem };

@Injectable()
export class OmieBatchJobService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OmieBatchJobService.name);
  private timer?: NodeJS.Timeout;
  private busy = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly environment: OmieEnvironmentService,
    private readonly downloads: OmieDescargasService
  ) {}

  async onModuleInit() {
    const environment = this.environment.status().active;
    if (!environment) return;
    await this.interruptExpired(environment);
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async enqueueDay(fecha: string, force: boolean, skipProcessed?: boolean, alwaysDownloadCodes?: OmieControlCodigo[]) {
    const environment = this.environment.requireProfile().environment;
    const config = await this.downloads.obtenerAutomatizacion();
    const resolvedSkip = skipProcessed ?? config.skipProcessed;
    const resolvedCodes = [...new Set(alwaysDownloadCodes ?? config.alwaysDownloadCodes ?? DEFAULT_ALWAYS_DOWNLOAD_CODES)].sort();
    const pendingDeliveryCodes = [...new Set(config.pendingDeliveryCodes ?? DEFAULT_PENDING_DELIVERY_CODES)].sort() as PendingDeliveryCode[];
    const request: DayRequest = { fecha, force, skipProcessed: resolvedSkip, alwaysDownloadCodes: resolvedCodes, pendingDeliveryCodes };
    return this.enqueue(environment, "DAY", `DAY|${fecha}|${force}|${resolvedSkip}|${resolvedCodes.join(",")}|${pendingDeliveryCodes.join(",")}`, request, buildDailyBulkTasks(fecha).length);
  }

  async enqueueAutomation(session: string, daysBack: number, runKey?: string, skipProcessed?: boolean, alwaysDownloadCodes?: OmieControlCodigo[]) {
    if (!Number.isSafeInteger(daysBack) || daysBack < 1 || daysBack > 31) {
      throw new BadRequestException("Los días atrás deben estar entre 1 y 31.");
    }
    const environment = this.environment.requireProfile().environment;
    const dates = buildAutomationDownloadDates(daysBack, new Date());
    const config = await this.downloads.obtenerAutomatizacion();
    const resolvedSkip = skipProcessed ?? config.skipProcessed;
    const resolvedCodes = [...new Set(alwaysDownloadCodes ?? config.alwaysDownloadCodes ?? DEFAULT_ALWAYS_DOWNLOAD_CODES)].sort();
    const pendingDeliveryCodes = [...new Set(config.pendingDeliveryCodes ?? DEFAULT_PENDING_DELIVERY_CODES)].sort() as PendingDeliveryCode[];
    const request: AutomationRequest = { session, daysBack, dates, skipProcessed: resolvedSkip, alwaysDownloadCodes: resolvedCodes, pendingDeliveryCodes };
    const key = `AUTOMATION|${runKey ?? "MANUAL"}|${session}|${daysBack}|${dates[0]}|${resolvedSkip}|${resolvedCodes.join(",")}|${pendingDeliveryCodes.join(",")}`;
    return this.enqueue(environment, "AUTOMATION", key, request, dates.length * buildDailyBulkTasks(dates[0]).length);
  }

  async latest() {
    const environment = this.environment.requireProfile().environment;
    return this.prisma.omieBatchJob.findFirst({ where: { environment }, orderBy: { createdAt: "desc" } });
  }

  async list() {
    const environment = this.environment.requireProfile().environment;
    return this.prisma.omieBatchJob.findMany({
      where: { environment }, orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, environment: true, kind: true, status: true, total: true, completed: true,
        current: true, error: true, createdAt: true, startedAt: true, finishedAt: true }
    });
  }

  async get(id: string) {
    const environment = this.environment.requireProfile().environment;
    const job = await this.prisma.omieBatchJob.findFirst({ where: { id, environment } });
    if (!job) throw new NotFoundException("Trabajo OMIE no encontrado en este entorno.");
    return job;
  }

  private async enqueue(environment: string, kind: string, requestKey: string, request: DayRequest | AutomationRequest, total: number) {
    const existing = await this.prisma.omieBatchJob.findFirst({
      where: { environment, requestKey, status: { in: ACTIVE } }, orderBy: { createdAt: "desc" }
    });
    if (existing) return existing;
    try {
      const job = await this.prisma.omieBatchJob.create({ data: {
        environment, kind, requestKey, request: request as Prisma.InputJsonValue, total
      } });
      void this.tick();
      return job;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const duplicate = await this.prisma.omieBatchJob.findFirst({ where: { environment, requestKey, status: { in: ACTIVE } } });
        if (duplicate) return duplicate;
      }
      throw error;
    }
  }

  private async interruptExpired(environment: string) {
    await this.prisma.omieBatchJob.updateMany({
      where: { environment, status: "RUNNING", leaseUntil: { lt: new Date() } },
      data: { status: "INTERRUPTED", finishedAt: new Date(), error: "API interrumpida; el resultado de la consulta en curso requiere revisión antes de repetirla." }
    });
  }

  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const environment = this.environment.status().active;
      if (!environment) return;
      await this.interruptExpired(environment);
      const running = await this.prisma.omieBatchJob.count({ where: { environment, status: "RUNNING" } });
      if (running) return;
      const next = await this.prisma.omieBatchJob.findFirst({
        where: { environment, status: "PENDING" }, orderBy: { createdAt: "asc" }
      });
      if (!next) return;
      const ownerToken = randomUUID();
      try {
        const claimed = await this.prisma.omieBatchJob.updateMany({
          where: { id: next.id, status: "PENDING" },
          data: { status: "RUNNING", ownerToken, startedAt: new Date(), leaseUntil: new Date(Date.now() + LEASE_MS) }
        });
        if (claimed.count !== 1) return;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return;
        throw error;
      }
      await this.run(next, ownerToken);
    } catch (error) {
      this.logger.error(`Error en cola OMIE: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.busy = false;
    }
  }

  private async run(job: OmieBatchJob, ownerToken: string) {
    const results: ProgressItem[] = [];
    let leaseLost = false;
    const heartbeat = setInterval(() => void this.prisma.omieBatchJob.updateMany({
      where: { id: job.id, status: "RUNNING", ownerToken },
      data: { leaseUntil: new Date(Date.now() + LEASE_MS) }
    }).then((updated) => { if (updated.count !== 1) leaseLost = true; }).catch(() => { leaseLost = true; }), HEARTBEAT_MS);
    const onStartItem = async (task: ReturnType<typeof buildDailyBulkTasks>[number], fecha: string) => {
      if (leaseLost) throw new Error("Se perdió la reserva del trabajo OMIE.");
      const current = `${fecha} · ${task.codigoOmie}${task.sesion ? ` / ${task.sesion}` : ""}${task.uOfertante ? ` / ${task.uOfertante}` : ""}`;
      const updated = await this.prisma.omieBatchJob.updateMany({
        where: { id: job.id, status: "RUNNING", ownerToken, leaseUntil: { gt: new Date() } }, data: { current }
      });
      if (updated.count !== 1) throw new Error("Se perdió la reserva del trabajo OMIE.");
    };
    const onItem = async (item: OmieDownloadDailyBulkItem, fecha: string) => {
      if (leaseLost) throw new Error("Se perdió la reserva del trabajo OMIE.");
      results.push({ fecha, item });
      const updated = await this.prisma.omieBatchJob.updateMany({
        where: { id: job.id, status: "RUNNING", ownerToken, leaseUntil: { gt: new Date() } },
        data: { completed: results.length, results: results as unknown as Prisma.InputJsonValue }
      });
      if (updated.count !== 1) throw new Error("Se perdió la reserva del trabajo OMIE.");
    };
    try {
      const request = job.request as DayRequest | AutomationRequest;
      const summary = job.kind === "DAY"
        ? await this.downloads.descargarTodoElDia({ fecha: (request as DayRequest).fecha }, {
          force: (request as DayRequest).force, skipProcessed: (request as DayRequest).skipProcessed,
          alwaysDownloadCodes: (request as DayRequest).alwaysDownloadCodes,
          pendingDeliveryCodes: (request as DayRequest).pendingDeliveryCodes, automation: true,
          onItem: (item) => onItem(item, (request as DayRequest).fecha),
          onStartItem: (task) => onStartItem(task, (request as DayRequest).fecha)
        })
        : await this.downloads.ejecutarAutomatizacion(
          (request as AutomationRequest).session, (request as AutomationRequest).daysBack,
          (item, fecha) => onItem(item, fecha), (request as AutomationRequest).dates, onStartItem,
          (request as AutomationRequest).skipProcessed, (request as AutomationRequest).alwaysDownloadCodes,
          (request as AutomationRequest).pendingDeliveryCodes
        );
      const updated = await this.prisma.omieBatchJob.updateMany({
        where: { id: job.id, status: "RUNNING", ownerToken, leaseUntil: { gt: new Date() } },
        data: { status: summary.errores > 0 || summary.bloqueadas > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED", completed: results.length,
          summary: summary as unknown as Prisma.InputJsonValue, current: null, ownerToken: null,
          leaseUntil: null, finishedAt: new Date() }
      });
      if (updated.count !== 1) throw new Error("Se perdió la reserva al finalizar el trabajo OMIE.");
      this.logger.log(`Trabajo OMIE ${job.id} terminado: ${results.length}/${job.total}, errores=${summary.errores}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.omieBatchJob.updateMany({ where: { id: job.id, status: "RUNNING", ownerToken }, data: {
        status: "INTERRUPTED", error: message, ownerToken: null, leaseUntil: null, finishedAt: new Date()
      } });
      this.logger.error(`Trabajo OMIE ${job.id} interrumpido: ${message}`);
    } finally {
      clearInterval(heartbeat);
    }
  }
}
