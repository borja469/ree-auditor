import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { canonicalDownloadIdentity, fencedWrite, OmieDownloadClaimService } from "./omie-download-claim.service";

test("canonical identity normalizes optional values and keeps distinguishing parameters", () => {
  const id = (request: Parameters<typeof canonicalDownloadIdentity>[0]) =>
    canonicalDownloadIdentity(request, "TEST", "AGENT").identityKey;
  assert.equal(id({ codigoOmie: "5202", fecha: "2026-11-12" }),
    id({ codigoOmie: "5202", fechaDesde: "2026-11-12", sesion: undefined, uOfertante: undefined }));
  assert.equal(id({ codigoOmie: "5608", fecha: "2026-11-12", sesion: "2" }),
    id({ codigoOmie: "5608", fechaDesde: "2026-11-12", sesion: "02", uOfertante: "STROC01" }));
  assert.notEqual(id({ codigoOmie: "5608", fecha: "2026-11-12", sesion: "02" }),
    id({ codigoOmie: "5608", fecha: "2026-11-12", sesion: "03" }));
  assert.notEqual(id({ codigoOmie: "5302", fecha: "2026-11-12", uOfertante: "STROC01" }),
    id({ codigoOmie: "5302", fecha: "2026-11-12", uOfertante: "STRRE01" }));
  assert.notEqual(id({ codigoOmie: "5302", fecha: "2026-11-12" }),
    canonicalDownloadIdentity({ codigoOmie: "5302", fecha: "2026-11-12" }, "PROD", "AGENT").identityKey);
  assert.notEqual(id({ codigoOmie: "4121", fechaDesde: "2026-11-12", fechaHasta: "2026-11-13" }),
    id({ codigoOmie: "4121", fechaDesde: "2026-11-12", fechaHasta: "2026-11-14" }));
});

test("PostgreSQL claim is shared, survives waits, and fences a late owner", { skip: process.env.OMIE_CLAIM_INTEGRATION_TEST !== "1" }, async () => {
  const prisma = new PrismaClient();
  const agent = `TEST_${randomUUID().replace(/-/g, "")}`;
  const environment = { requireProfile: () => ({ environment: "TEST", agentCode: agent }),
    status: () => ({ active: "TEST" }) };
  const first = new OmieDownloadClaimService(prisma as never, environment as never);
  const second = new OmieDownloadClaimService(prisma as never, environment as never);
  const request = { codigoOmie: "5202" as const, fecha: "2099-11-12" };
  try {
    const simultaneous = await Promise.all([first.claim(request, randomUUID()), second.claim(request, randomUUID(), true)]);
    assert.equal(simultaneous.filter((entry) => entry.acquired).length, 1);
    const owned = simultaneous.find((entry) => entry.acquired)!.row;
    const blocked = simultaneous.find((entry) => !entry.acquired)!.row;
    assert.equal(blocked.operationId, owned.operationId);
    assert.equal(blocked.status, "RUNNING");
    const different = await second.claim({ ...request, fecha: "2099-11-13" }, randomUUID());
    assert.equal(different.acquired, true);
    const dayOne = await first.claimHistoricalDay("2099-11-12", randomUUID());
    const sameDay = await second.claimHistoricalDay("2099-11-12", randomUUID());
    const dayTwo = await second.claimHistoricalDay("2099-11-13", randomUUID());
    assert.equal(dayOne.acquired, true);
    assert.equal(sameDay.acquired, false);
    assert.equal(dayTwo.acquired, true);
    await first.extend(owned);
    const longWait = await second.claim(request, randomUUID(), true);
    assert.equal(longWait.acquired, false);
    await prisma.omieDownloadClaim.update({ where: { environment_identityKey: {
      environment: owned.environment, identityKey: owned.identityKey } },
      data: { leaseUntil: new Date(Date.now() - 1000) } });
    const interrupted = await second.claim(request, randomUUID(), true);
    assert.equal(interrupted.acquired, false);
    assert.equal(interrupted.row.status, "INTERRUPTED");
    const resumed = await second.claim(request, randomUUID(), true);
    assert.equal(resumed.acquired, true);
    assert.notEqual(resumed.row.ownerToken, owned.ownerToken);
    await assert.rejects(() => first.run(owned, () => fencedWrite(prisma as never,
      (tx) => tx.omieDownloadClaim.update({ where: { environment_identityKey: {
        environment: owned.environment, identityKey: owned.identityKey } }, data: { status: "DONE" } })),
    () => owned.identityKey), /propiedad|reclamación/i);
    assert.equal((await prisma.omieDownloadClaim.findUniqueOrThrow({ where: { environment_identityKey: {
      environment: owned.environment, identityKey: owned.identityKey } } })).ownerToken, resumed.row.ownerToken);
    await prisma.omieDownloadClaim.update({ where: { environment_identityKey: {
      environment: different.row.environment, identityKey: different.row.identityKey } },
      data: { leaseUntil: new Date(Date.now() - 1000) } });
    await first.recoverAbandoned(new Date());
    assert.equal((await prisma.omieDownloadClaim.findUniqueOrThrow({ where: { environment_identityKey: {
      environment: different.row.environment, identityKey: different.row.identityKey } } })).status, "INTERRUPTED");
  } finally {
    await prisma.omieDownloadClaim.deleteMany({ where: { environment: "TEST", agent } });
    await prisma.$disconnect();
  }
});
