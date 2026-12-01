import assert from "node:assert/strict";
import test from "node:test";
import { OmieRestrictionsReadService } from "./omie-restrictions-read.service";

test("8100 read selects the active environment and only the accepted snapshot rows", async () => {
  const previous = process.env.OMIE_SIOM2_8100_BLOCK_ENABLED;
  process.env.OMIE_SIOM2_8100_BLOCK_ENABLED = "false";
  const obtainedAt = new Date(Date.now() - 120_000);
  const calls: string[] = [];
  const prisma = { $transaction: async (work: (tx: any) => unknown) => work({
    omieSiom2ExclusionSnapshot: { findUnique: async ({ where, select }: any) => {
      calls.push(`snapshot:${where.environment}`);
      assert.deepEqual(Object.keys(select).sort(), ["obtainedAt", "refreshFailedAt", "refreshLeaseUntil", "refreshToken"].sort());
      return { obtainedAt, refreshToken: null, refreshFailedAt: null, refreshLeaseUntil: null };
    } },
    omieSiom2ExclusionRule: { findMany: async ({ where, select }: any) => {
      calls.push(`rules:${where.environment}`);
      assert.equal(where.obtainedAt, obtainedAt);
      assert.deepEqual(Object.keys(select).sort(), ["code", "title", "hourStart", "hourEnd", "accessType"].sort());
      return [{ code: "5202", title: "Precio MD", hourStart: "11:00:00", hourEnd: "12:00:00", accessType: "AMBAS" }];
    } }
  }) };
  try {
    const service = new OmieRestrictionsReadService(prisma as never, { environment: () => "TEST" } as never);
    const result = await service.read("8100");
    assert.deepEqual(calls, ["snapshot:TEST", "rules:TEST"]);
    assert.equal(result.obtainedAtUtc, obtainedAt.toISOString());
    assert.equal(result.rowCount, 1);
    assert.equal(result.controlActive, false);
    assert.equal(result.omieTimeZone, null);
    assert.equal(result.omieBoundaryPolicy, null);
    assert.equal(JSON.stringify(result).includes("originalBody"), false);
    assert.equal(JSON.stringify(result).includes("appId"), false);
  } finally {
    if (previous === undefined) delete process.env.OMIE_SIOM2_8100_BLOCK_ENABLED;
    else process.env.OMIE_SIOM2_8100_BLOCK_ENABLED = previous;
  }
});

test("8101 read keeps exact minimums and an empty snapshot does not request OMIE", async () => {
  const obtainedAt = new Date();
  let omieCalls = 0;
  const prisma = { $transaction: async (work: (tx: any) => unknown) => work({
    omieSiom2MinimumSnapshot: { findUnique: async () => ({ obtainedAt, refreshToken: null, refreshFailedAt: null, refreshLeaseUntil: null }) },
    omieSiom2MinimumRule: { findMany: async () => [{ code: "5202", title: null, agentMs: 1234, certMs: 5607 }] }
  }) };
  const service = new OmieRestrictionsReadService(prisma as never, { environment: () => "TEST" } as never);
  const result = await service.read("8101");
  assert.equal(result.rowCount, 1);
  assert.deepEqual(result.rows, [{ code: "5202", title: null, agentMs: 1234, certMs: 5607 }]);
  assert.equal(result.controlActive, true);
  assert.equal(omieCalls, 0);
  const empty = new OmieRestrictionsReadService({ $transaction: async (work: (tx: any) => unknown) => work({
    omieSiom2MinimumSnapshot: { findUnique: async () => null }
  }) } as never, { environment: () => "PROD" } as never);
  const noSnapshot = await empty.read("8101");
  assert.equal(noSnapshot.environment, "PROD");
  assert.equal(noSnapshot.policyState, "SIN_SNAPSHOT");
  assert.deepEqual(noSnapshot.rows, []);
  assert.equal(omieCalls, 0);
});
