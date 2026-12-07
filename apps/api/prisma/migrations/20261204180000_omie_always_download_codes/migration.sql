ALTER TABLE "omie_automation_config" ADD COLUMN "always_download_codes" TEXT[] NOT NULL DEFAULT ARRAY['4121', '4125']::TEXT[];
