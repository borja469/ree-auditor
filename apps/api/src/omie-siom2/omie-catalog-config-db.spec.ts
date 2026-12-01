import assert from "node:assert/strict";
import { test } from "node:test";
import { PrismaService } from "../prisma/prisma.service";
import { OmieCatalogConfigCacheService } from "./omie-catalog-config-cache.service";
import type { OmieEnvironmentService } from "./omie-environment.service";

test("PostgreSQL shares one configuration claim across two API instances", async (t) => {
  if (process.env.OMIE_CATALOG_DB_TEST !== "1") { t.skip("enable only against DEV PostgreSQL"); return; }
  require("dotenv").config({ path: "../../.env" });
  const db = new PrismaService();
  const environment = "TEST", code = "9999";
  const env = { environment: () => environment } as unknown as OmieEnvironmentService;
  const first = new OmieCatalogConfigCacheService(db, env);
  const second = new OmieCatalogConfigCacheService(db, env);
  await db.omieSiom2CatalogConfig.deleteMany({ where: { environment, code } });
  try {
    let sends = 0;
    const transport = async () => {
      sends++;
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { item: { codigo: code, parametros: [], columnas: [], configuracion: {
        serviceName: "ServicioConsultaConfiguracionConsulta", statusCode: 200, xmlBytes: 10 } }, originalBody: Buffer.from("simulated") };
    };
    const [a, b] = await Promise.all([first.getOrFetch(code, transport), second.getOrFetch(code, transport)]);
    assert.equal(a.codigo, code); assert.equal(b.codigo, code); assert.equal(sends, 1);
    const row = await db.omieSiom2CatalogConfig.findUniqueOrThrow({ where: { environment_code: { environment, code } } });
    assert.equal(row.obtainedAt instanceof Date, true);
    assert.deepEqual(Buffer.from(row.originalBody!), Buffer.from("simulated"));
  } finally {
    await db.omieSiom2CatalogConfig.deleteMany({ where: { environment, code } });
    await db.$disconnect();
  }
});
