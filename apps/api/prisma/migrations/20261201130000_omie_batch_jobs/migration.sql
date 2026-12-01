CREATE TABLE "omie_batch_jobs" (
    "id" UUID NOT NULL,
    "environment" VARCHAR(4) NOT NULL,
    "request_key" VARCHAR(160) NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "request" JSONB NOT NULL,
    "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    "total" INTEGER NOT NULL,
    "completed" INTEGER NOT NULL DEFAULT 0,
    "current" VARCHAR(200),
    "results" JSONB NOT NULL DEFAULT '[]',
    "summary" JSONB,
    "error" TEXT,
    "owner_token" UUID,
    "lease_until" TIMESTAMP(3),
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "omie_batch_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "omie_batch_jobs_environment_status_created_at_idx"
    ON "omie_batch_jobs"("environment", "status", "created_at");

CREATE UNIQUE INDEX "omie_batch_jobs_one_running_per_environment"
    ON "omie_batch_jobs"("environment") WHERE "status" = 'RUNNING';

CREATE UNIQUE INDEX "omie_batch_jobs_one_active_request"
    ON "omie_batch_jobs"("environment", "request_key")
    WHERE "status" IN ('PENDING', 'RUNNING');
