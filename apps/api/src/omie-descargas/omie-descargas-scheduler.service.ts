import { ConflictException, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from "@nestjs/common";
import { OmieDescargasService } from "./omie-descargas.service";
import type { OmieDownloadExecuteRequest } from "./omie-descargas.service";
import { OmieDeferredDownloadService } from "./omie-deferred-download.service";
import { OmieEnvironmentService } from "../omie-siom2/omie-environment.service";
import { OmieExclusionDeferredError } from "../omie-siom2/omie-exclusion.service";
import { OmieBatchJobService } from "./omie-batch-job.service";

const SCHEDULER_INTERVAL_MS = 60_000;

@Injectable()
export class OmieDescargasSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OmieDescargasSchedulerService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly omieDescargasService: OmieDescargasService, private readonly environment: OmieEnvironmentService,
    private readonly deferred: OmieDeferredDownloadService, @Optional() private readonly jobs?: OmieBatchJobService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), SCHEDULER_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private async tick() {
    if (this.running) {
      return;
    }

    const now = new Date();
    const madridTime = madridDateParts(now);
    this.running = true;
    try {
      const config = await this.omieDescargasService.obtenerAutomatizacion();
      const runKey = `${madridTime.date}-${madridTime.time}`;
      if (!config.active) return;
      await this.runDeferred();
      if (!config.sessions.includes(madridTime.time)) return;
      const active = this.environment.requireProfile().environment;
      if (!(await this.omieDescargasService.tryClaimAutomationRun(runKey))) return;
      this.logger.log(`Iniciando automatismo OMIE ${active} ${madridTime.time}: ${config.daysBack} dias, modo forzado.`);
      const job = await this.jobs!.enqueueAutomation(madridTime.time, config.daysBack, runKey);
      this.logger.log(`Automatismo OMIE ${active} ${madridTime.time} encolado: trabajo ${job.id}.`);
    } catch (error) {
      this.logger.error(`Error en automatismo OMIE: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }

  private async runDeferred() {
    for (let index = 0; index < 20; index += 1) {
      const config = await this.omieDescargasService.obtenerAutomatizacion();
      if (!config.active) return;
      const task = await this.deferred.claimDue();
      if (!task) return;
      const heartbeat = setInterval(() => void this.deferred.extendClaim(task.id).catch(() =>
        this.logger.error(`No se pudo prolongar la tarea OMIE aplazada ${task.id}.`)), 30_000);
      try {
        const response = await this.omieDescargasService.ejecutarDescarga(task.request as unknown as OmieDownloadExecuteRequest, { force: true });
        if (response.download.estado === "ERROR") await this.deferred.fail(task.id, response.download.mensajeError ?? "Descarga OMIE fallida.");
        else await this.deferred.finish(task.id);
      } catch (error) {
        if (error instanceof OmieExclusionDeferredError) await this.deferred.defer(task.id, error.nextAllowedAt);
        else if (error instanceof ConflictException) {
          const state = error.getResponse() as { operationId?: string; status?: string };
          if (state.status === "RUNNING") await this.deferred.coalesce(task.id, state.operationId ?? "desconocida");
          else await this.deferred.fail(task.id, "Descarga equivalente interrumpida; requiere revisión manual.");
        }
        else await this.deferred.fail(task.id, error);
      } finally { clearInterval(heartbeat); }
    }
  }
}

function madridDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "00";
  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    time: `${value("hour")}:${value("minute")}`
  };
}
