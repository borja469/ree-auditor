CREATE TABLE "omie_siom2_exclusion_snapshots" (
  "environment" VARCHAR(4) NOT NULL PRIMARY KEY,
  "obtained_at" TIMESTAMP(3) NOT NULL,
  "original_body" BYTEA NOT NULL,
  "content_type" VARCHAR(200),
  "refresh_lease_until" TIMESTAMP(3),
  "refresh_token" UUID,
  "refresh_failed_at" TIMESTAMP(3),
  "refresh_error" VARCHAR(500),
  "updated_at" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "omie_siom2_exclusion_rules" (
  "id" UUID NOT NULL PRIMARY KEY,
  "environment" VARCHAR(4) NOT NULL,
  "code" VARCHAR(20) NOT NULL,
  "hora_ini" VARCHAR(8) NOT NULL,
  "hora_fin" VARCHAR(8) NOT NULL,
  "tipo_acceso" VARCHAR(50) NOT NULL,
  "obtained_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "omie_siom2_exclusion_rules_environment_code_idx" ON "omie_siom2_exclusion_rules"("environment", "code");
CREATE TABLE "omie_siom2_exclusion_attempts" (
  "id" UUID NOT NULL PRIMARY KEY,
  "environment" VARCHAR(4) NOT NULL,
  "operation_id" UUID,
  "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "status_code" INTEGER NOT NULL,
  "content_type" VARCHAR(200),
  "content_encoding" VARCHAR(100),
  "original_body" BYTEA NOT NULL,
  "accepted_at" TIMESTAMP(3),
  "validation_error" VARCHAR(500)
);
CREATE INDEX "omie_siom2_exclusion_attempts_environment_received_at_idx" ON "omie_siom2_exclusion_attempts"("environment", "received_at");
