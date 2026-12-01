ALTER TABLE "omie_siom2_minimum_snapshots"
  ADD COLUMN "refresh_failed_at" TIMESTAMP(3),
  ADD COLUMN "refresh_error" VARCHAR(500),
  ADD COLUMN "invalidated_at" TIMESTAMP(3),
  ADD COLUMN "invalid_reason" VARCHAR(200);
