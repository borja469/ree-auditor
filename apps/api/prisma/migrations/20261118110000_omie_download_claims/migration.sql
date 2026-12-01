CREATE TABLE "omie_download_claims" (
  "environment" VARCHAR(4) NOT NULL,
  "identity_key" VARCHAR(64) NOT NULL,
  "agent" VARCHAR(100) NOT NULL,
  "code" VARCHAR(16) NOT NULL,
  "parameters" JSONB NOT NULL,
  "operation_id" UUID NOT NULL,
  "owner_token" UUID NOT NULL,
  "status" VARCHAR(16) NOT NULL,
  "lease_until" TIMESTAMP(3) NOT NULL,
  "download_id" UUID,
  "started_at" TIMESTAMP(3) NOT NULL,
  "finished_at" TIMESTAMP(3),
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "omie_download_claims_pkey" PRIMARY KEY ("environment", "identity_key")
);
CREATE INDEX "omie_download_claims_environment_status_lease_until_idx"
  ON "omie_download_claims"("environment", "status", "lease_until");
