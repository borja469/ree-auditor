import { Module } from "@nestjs/common";
import { OmieSiom2ClientService } from "./omie-siom2-client.service";
import { OmieSiom2Controller } from "./omie-siom2.controller";
import { OmieXmlSigner } from "./signature/omie-xml-signer";
import { OmieSoapBuilder } from "./soap/omie-soap-builder";
import { PrismaModule } from "../prisma/prisma.module";
import { OmieMinimumIntervalService } from "./omie-minimum-interval.service";
import { OmieExclusionService } from "./omie-exclusion.service";
import { OmieRestrictionsReadService } from "./omie-restrictions-read.service";
import { OmieRestrictionsController } from "./omie-restrictions.controller";
import { OmieDownloadClaimService } from "../omie-descargas/omie-download-claim.service";
import { OmieCatalogConfigCacheService } from "./omie-catalog-config-cache.service";

@Module({
  imports: [PrismaModule],
  controllers: [OmieSiom2Controller, OmieRestrictionsController],
  providers: [OmieSiom2ClientService, OmieSoapBuilder, OmieXmlSigner, OmieMinimumIntervalService, OmieExclusionService, OmieRestrictionsReadService, OmieDownloadClaimService, OmieCatalogConfigCacheService],
  exports: [OmieSiom2ClientService, OmieSoapBuilder, OmieMinimumIntervalService, OmieExclusionService, OmieDownloadClaimService]
})
export class OmieSiom2Module {}
