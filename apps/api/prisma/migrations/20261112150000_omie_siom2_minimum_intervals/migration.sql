CREATE TABLE "omie_siom2_minimum_snapshots" (
  "environment" VARCHAR(4) NOT NULL PRIMARY KEY,
  "obtained_at" TIMESTAMP(3) NOT NULL,
  "original_body" BYTEA NOT NULL,
  "content_type" VARCHAR(200),
  "refresh_lease_until" TIMESTAMP(3),
  "refresh_token" UUID,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "omie_siom2_minimum_rules" (
  "environment" VARCHAR(4) NOT NULL,
  "code" VARCHAR(20) NOT NULL,
  "title" TEXT,
  "access_type" VARCHAR(20),
  "agent_ms" INTEGER NOT NULL,
  "cert_ms" INTEGER NOT NULL,
  "obtained_at" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("environment", "code"),
  CONSTRAINT "omie_siom2_minimum_rules_nonnegative" CHECK ("agent_ms" >= 0 AND "cert_ms" >= 0)
);
CREATE TABLE "omie_siom2_minimum_gates" (
  "environment" VARCHAR(4) NOT NULL,
  "code" VARCHAR(20) NOT NULL,
  "scope" VARCHAR(10) NOT NULL,
  "identity_hash" VARCHAR(64) NOT NULL,
  "blocked_until" TIMESTAMP(3) NOT NULL,
  "pending_until" TIMESTAMP(3),
  "anchor_at" TIMESTAMP(3) NOT NULL,
  "pending_token" UUID,
  PRIMARY KEY ("environment", "code", "scope", "identity_hash")
);
