CREATE TABLE "omie_siom2_catalog_configs" (
  "environment" VARCHAR(4) NOT NULL,
  "code" VARCHAR(16) NOT NULL,
  "item" JSONB,
  "original_body" BYTEA,
  "obtained_at" TIMESTAMP(3),
  "invalidated_at" TIMESTAMP(3),
  "lease_token" UUID,
  "lease_until" TIMESTAMP(3),
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "omie_siom2_catalog_configs_pkey" PRIMARY KEY ("environment", "code")
);
