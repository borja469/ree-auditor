import { Global, Module } from "@nestjs/common";
import { OmieEnvironmentController } from "./omie-environment.controller";
import { OmieEnvironmentService } from "./omie-environment.service";

@Global()
@Module({
  controllers: [OmieEnvironmentController],
  providers: [OmieEnvironmentService],
  exports: [OmieEnvironmentService]
})
export class OmieEnvironmentModule {}
