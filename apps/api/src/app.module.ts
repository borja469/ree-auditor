import { MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { AnnualReportModule } from "./annual-report/annual-report.module";
import { AuthMiddleware } from "./auth/auth.middleware";
import { AuthModule } from "./auth/auth.module";
import { BillingDashboardModule } from "./billing-dashboard/billing-dashboard.module";
import { EsiosModule } from "./esios/esios.module";
import { ForecastModule } from "./forecast/forecast.module";
import { GasMibgasModule } from "./gas-mibgas/gas-mibgas.module";
import { HealthModule } from "./health/health.module";
import { ImportsModule } from "./imports/imports.module";
import { MercadoModule } from "./mercado/mercado.module";
import { MirModule } from "./mir/mir.module";
import { MibgasPrivateModule } from "./mibgas-private/mibgas-private.module";
import { OmieAnalisisModule } from "./omie-analisis/omie-analisis.module";
import { OmieDescargasModule } from "./omie-descargas/omie-descargas.module";
import { OmieEnvironmentModule } from "./omie-siom2/omie-environment.module";
import { OmieGuaranteesModule } from "./omie-guarantees/omie-guarantees.module";
import { OmiePreciosModule } from "./omie-precios/omie-precios.module";
import { OmieProgramasModule } from "./omie-programas/omie-programas.module";
import { OmieSiom2Module } from "./omie-siom2/omie-siom2.module";
import { OmieTransaccionesModule } from "./omie-transacciones/omie-transacciones.module";
import { PrismaModule } from "./prisma/prisma.module";
import { PricingBaseModule } from "./pricing-base/pricing-base.module";
import { PricingHedgesModule } from "./pricing-hedges/pricing-hedges.module";
import { PricingMeffModule } from "./pricing-meff/pricing-meff.module";
import { ReeLossesModule } from "./ree-losses/ree-losses.module";
import { ReeEsiosPrivateModule } from "./ree-esios-private/ree-esios-private.module";
import { ReeSeieModule } from "./ree-seie/ree-seie.module";
import { SipsModule } from "./sips/sips.module";

@Module({
  imports: [
    AuthModule,
    PrismaModule,
    OmieEnvironmentModule,
    HealthModule,
    AnnualReportModule,
    BillingDashboardModule,
    ImportsModule,
    ReeLossesModule,
    OmieSiom2Module,
    OmieProgramasModule,
    OmiePreciosModule,
    OmieTransaccionesModule,
    OmieAnalisisModule,
    OmieGuaranteesModule,
    OmieDescargasModule,
    GasMibgasModule,
    MibgasPrivateModule,
    MercadoModule,
    ForecastModule,
    MirModule,
    PricingBaseModule,
    PricingMeffModule,
    PricingHedgesModule,
    EsiosModule,
    ReeEsiosPrivateModule,
    ReeSeieModule,
    SipsModule
  ]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuthMiddleware).exclude("health", "auth/login").forRoutes("*");
  }
}
