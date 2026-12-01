import { Module } from "@nestjs/common";
import { OmiePreciosModule } from "../omie-precios/omie-precios.module";
import { OmieProgramasModule } from "../omie-programas/omie-programas.module";
import { OmieReerModule } from "../omie-reer/omie-reer.module";
import { OmieTransaccionesModule } from "../omie-transacciones/omie-transacciones.module";
import { OmieDescargasSchedulerService } from "./omie-descargas-scheduler.service";
import { OmieDescargasController } from "./omie-descargas.controller";
import { OmieDescargasService } from "./omie-descargas.service";
import { OmieDeferredDownloadService } from "./omie-deferred-download.service";
import { OmieSiom2Module } from "../omie-siom2/omie-siom2.module";
import { OmieBatchJobService } from "./omie-batch-job.service";

@Module({
  imports: [OmieProgramasModule, OmiePreciosModule, OmieTransaccionesModule, OmieReerModule, OmieSiom2Module],
  controllers: [OmieDescargasController],
  providers: [OmieDescargasSchedulerService, OmieDescargasService, OmieDeferredDownloadService, OmieBatchJobService]
})
export class OmieDescargasModule {}
