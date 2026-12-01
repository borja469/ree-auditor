CREATE TABLE "omie_deferred_downloads" (
  "id" UUID NOT NULL,
  "environment" VARCHAR(4) NOT NULL,
  "request_key" VARCHAR(64) NOT NULL,
  "request" JSONB NOT NULL,
  "run_after" TIMESTAMP(3) NOT NULL,
  "status" VARCHAR(12) NOT NULL DEFAULT 'PENDING',
  "claim_until" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" VARCHAR(500),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "omie_deferred_downloads_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "omie_deferred_downloads_environment_request_key_key"
  ON "omie_deferred_downloads"("environment", "request_key");
CREATE INDEX "omie_deferred_downloads_environment_status_run_after_idx"
  ON "omie_deferred_downloads"("environment", "status", "run_after");
