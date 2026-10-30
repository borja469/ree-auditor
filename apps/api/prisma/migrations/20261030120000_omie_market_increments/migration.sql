ALTER TYPE "OmieTipoDocumento" ADD VALUE 'INC';

CREATE TABLE "omie_incrementos" (
    "id" UUID NOT NULL,
    "fecha_programa" DATE NOT NULL,
    "u_ofertante" TEXT NOT NULL,
    "periodo" INTEGER NOT NULL,
    "inc1_mwh" DECIMAL(20,6),
    "inc2_mwh" DECIMAL(20,6),
    "inc3_mwh" DECIMAL(20,6),
    "download_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "omie_incrementos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "omie_incrementos_fecha_programa_u_ofertante_periodo_key" ON "omie_incrementos"("fecha_programa", "u_ofertante", "periodo");
CREATE INDEX "omie_incrementos_download_id_idx" ON "omie_incrementos"("download_id");
ALTER TABLE "omie_incrementos" ADD CONSTRAINT "omie_incrementos_download_id_fkey" FOREIGN KEY ("download_id") REFERENCES "omie_downloads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
