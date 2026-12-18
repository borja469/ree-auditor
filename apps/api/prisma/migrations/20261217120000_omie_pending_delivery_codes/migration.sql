ALTER TABLE "omie_automation_config"
ADD COLUMN "pending_delivery_codes" TEXT[] NOT NULL DEFAULT ARRAY['4121', '4125', '5219']::TEXT[];

UPDATE "omie_automation_config"
SET "always_download_codes" = array_remove(array_remove("always_download_codes", '4121'), '4125');

ALTER TABLE "omie_automation_config"
ALTER COLUMN "always_download_codes" SET DEFAULT ARRAY[]::TEXT[];
