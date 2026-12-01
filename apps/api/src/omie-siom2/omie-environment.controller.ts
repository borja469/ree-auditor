import { Controller, Get } from "@nestjs/common";
import { OmieEnvironmentService } from "./omie-environment.service";

@Controller("omie/environment")
export class OmieEnvironmentController {
  constructor(private readonly environment: OmieEnvironmentService) {}

  @Get()
  status() { return this.environment.status(); }

}
