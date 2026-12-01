import { Controller, Get, Param, ParseEnumPipe } from "@nestjs/common";
import { OmieRestrictionsReadService, type OmieRestrictionKind } from "./omie-restrictions-read.service";

enum RestrictionKind { Exclusions = "8100", Minimums = "8101" }

@Controller("omie/restrictions")
export class OmieRestrictionsController {
  constructor(private readonly restrictions: OmieRestrictionsReadService) {}

  @Get(":kind")
  read(@Param("kind", new ParseEnumPipe(RestrictionKind)) kind: OmieRestrictionKind) {
    return this.restrictions.read(kind);
  }
}
