CREATE TABLE "omie_siom2_refresh_attempts" (
  "id" UUID NOT NULL,
  "environment" VARCHAR(4) NOT NULL,
  "operation_id" UUID,
  "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "status_code" INTEGER NOT NULL,
  "content_type" VARCHAR(200),
  "content_encoding" VARCHAR(100),
  "original_body" BYTEA NOT NULL,
  "accepted_at" TIMESTAMP(3),
  "validation_error" VARCHAR(500),
  CONSTRAINT "omie_siom2_refresh_attempts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "omie_siom2_refresh_attempts_environment_received_at_idx"
  ON "omie_siom2_refresh_attempts"("environment", "received_at");
CREATE TABLE "omie_siom2_retry_barriers" (
  "environment" VARCHAR(4) NOT NULL,
  "blocked_until" TIMESTAMP(3) NOT NULL,
  "reason" VARCHAR(200),
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "omie_siom2_retry_barriers_pkey" PRIMARY KEY ("environment")
);
