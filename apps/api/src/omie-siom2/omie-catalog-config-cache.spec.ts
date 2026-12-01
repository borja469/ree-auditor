import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OmieCatalogConfigCacheService } from "./omie-catalog-config-cache.service";
import { OmieSiom2ClientService } from "./omie-siom2-client.service";
import { OmieSoapBuilder } from "./soap/omie-soap-builder";
import { OmieXmlSigner } from "./signature/omie-xml-signer";
import { profileSettings, type OmieEnvironmentService } from "./omie-environment.service";
import { extractOmieConfiguracionConsulta } from "./omie-consultas-catalog.parser";

type Row = { environment: string; code: string; item?: unknown; obtainedAt?: Date; invalidatedAt?: Date | null;
  leaseToken?: string | null; leaseUntil?: Date | null; originalBody?: Uint8Array };

function memoryDb() {
  const rows = new Map<string, Row>();
  let queue = Promise.resolve();
  const key = (environment: string, code: string) => `${environment}:${code}`;
  const table = {
    findUnique: async ({ where }: any) => rows.get(key(where.environment_code.environment, where.environment_code.code)) ?? null,
    upsert: async ({ where, create, update }: any) => {
      const id = key(where.environment_code.environment, where.environment_code.code);
      const row = rows.get(id);
      const next = row ? { ...row, ...update } : { ...create };
      rows.set(id, next);
      return next;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const [id, row] of rows) {
        if (row.environment !== where.environment || row.code !== where.code ||
          (where.leaseToken !== undefined && row.leaseToken !== where.leaseToken)) continue;
        rows.set(id, { ...row, ...data }); count++;
      }
      return { count };
    }
  };
  const db = { omieSiom2CatalogConfig: table, $queryRaw: async () => [{ instant: new Date() }],
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      let unlock!: () => void;
      const previous = queue;
      queue = new Promise<void>((resolve) => { unlock = resolve; });
      await previous;
      try { return await fn(db); } finally { unlock(); }
    } };
  return { db, rows };
}

function configXml(code: string) {
  return `<RespuestaConfiguracionConsulta><Cabecera><CodConsulta v="${code}"/><TipoConsulta v="ENCOL"/></Cabecera><Parametros><Fec n="FechaCasacion"/></Parametros><Columnas><Num n="Periodo"/></Columnas></RespuestaConfiguracionConsulta>`;
}

test("configuration parser accepts the expected SOAP service and rejects a different service", () => {
  const soap = (service: string) => `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${service}>${configXml("5202")}</${service}></soap:Body></soap:Envelope>`;
  assert.equal(extractOmieConfiguracionConsulta(soap("ServicioConsultaConfiguracionConsultaResponse")).codigo, "5202");
  assert.throws(() => extractOmieConfiguracionConsulta(soap("ServicioConsultaDatosUsuarioResponse")), /SOAP inesperada/);
});

test("Docker data root resolves independently of cwd and TEST cannot use PROD override", () => {
  const source = { DATA_DIR: "/app/data", OMIE_CATALOGO_PATH: "/app/data/omie-catalogo.json" };
  const testProfile = profileSettings("TEST", source);
  assert.match(testProfile.catalogPath.replaceAll("\\", "/"), /\/app\/data\/test\/omie-catalogo\.json$/);
  assert.notEqual(testProfile.catalogPath, profileSettings("PROD", source).catalogPath);
  assert.ok(!testProfile.catalogPath.includes("apps/api"));
});

test("existing definition is reused; missing code fetches once across two instances and persists", async () => {
  const dir = await mkdtemp(join(tmpdir(), "omie-config-test-"));
  try {
    const catalogPath = join(dir, "omie-catalogo.json");
    const existing = { codigo: "5302", parametros: [], columnas: [], configuracion: {
      serviceName: "ServicioConsultaConfiguracionConsulta", statusCode: 200, xmlBytes: 50 } };
    await writeFile(catalogPath, JSON.stringify({ generatedAt: new Date().toISOString(), source: { environment: "TEST", directorio: {} }, consultas: [existing] }));
    const { db, rows } = memoryDb();
    const env = { environment: () => "TEST", catalogPath: () => catalogPath } as unknown as OmieEnvironmentService;
    const cache1 = new OmieCatalogConfigCacheService(db as never, env);
    const cache2 = new OmieCatalogConfigCacheService(db as never, env);
    let sends = 0;
    const createClient = (cache: OmieCatalogConfigCacheService) => {
      const client = new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), env, undefined, undefined, cache);
      (client as any).invokeRaw = async (_service: string, payload: string) => {
        sends++;
        assert.match(payload, /CodConsulta v="5202"/);
        await new Promise((resolve) => setTimeout(resolve, 30));
        const body = Buffer.from(configXml("5202"));
        return { statusCode: 200, headers: { "content-type": "text/xml" }, body: body.toString(), rawBody: body };
      };
      (client as any).generarCatalogoConsultas = () => { throw new Error("unexpected full catalogue"); };
      (client as any).consultaDirectorioConsultas = () => { throw new Error("unexpected directory"); };
      return client;
    };
    const first = createClient(cache1), second = createClient(cache2);
    assert.equal((await first.obtenerConsultaCatalogo("5302")).codigo, "5302");
    assert.equal(sends, 0);
    const [a, b] = await Promise.all([first.obtenerConsultaCatalogo("5202"), second.obtenerConsultaCatalogo("5202")]);
    assert.equal(a.codigo, "5202"); assert.equal(b.codigo, "5202"); assert.equal(sends, 1);
    assert.equal((await second.obtenerConsultaCatalogo("5202")).codigo, "5202");
    assert.equal(sends, 1);
    assert.deepEqual(Buffer.from(rows.get("TEST:5202")!.originalBody!), Buffer.from(configXml("5202")));
    const captures = await readdir(join(dir, "config-attempts"));
    assert.equal(captures.length, 1);
    assert.ok((await readFile(join(dir, "config-attempts", captures[0]))).length > 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("invalid renewal preserves prior definition; copied PROD seed is never trusted in TEST", async () => {
  const dir = await mkdtemp(join(tmpdir(), "omie-config-test-"));
  try {
    const catalogPath = join(dir, "omie-catalogo.json");
    await writeFile(catalogPath, JSON.stringify({ generatedAt: new Date().toISOString(), source: { verifiedInTest: false }, consultas: [
      { codigo: "5202", parametros: [], columnas: [], configuracion: { statusCode: 200, serviceName: "ServicioConsultaConfiguracionConsulta", xmlBytes: 1 } }
    ] }));
    const { db, rows } = memoryDb();
    rows.set("PROD:5202", { environment: "PROD", code: "5202", item: { codigo: "5202", descripcion: "PROD" } });
    const env = { environment: () => "TEST", catalogPath: () => catalogPath } as unknown as OmieEnvironmentService;
    const cache = new OmieCatalogConfigCacheService(db as never, env);
    const client = new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), env, undefined, undefined, cache);
    await assert.rejects(() => client.obtenerCatalogoConsultas(), /generación completa/);
    let body = configXml("5202");
    let sends = 0;
    (client as any).invokeRaw = async () => { sends++; return { statusCode: 200, headers: { "content-type": "text/xml" }, body,
      rawBody: Buffer.from(body) }; };
    await client.obtenerConsultaCatalogo("5202");
    assert.equal(sends, 1);
    body = "<html>error</html>";
    await assert.rejects(() => client.obtenerConsultaCatalogo("5202", { regenerar: true }), /Documento inesperado/);
    assert.equal((rows.get("TEST:5202")!.item as any).codigo, "5202");
    assert.deepEqual(Buffer.from(rows.get("TEST:5202")!.originalBody!), Buffer.from(configXml("5202")));
    assert.ok(rows.get("TEST:5202")!.invalidatedAt);
    body = '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><soap:Fault><faultcode>test</faultcode></soap:Fault></soap:Body></soap:Envelope>';
    await assert.rejects(() => client.obtenerConsultaCatalogo("5202"), /SOAP Fault/);
    assert.deepEqual(Buffer.from(rows.get("TEST:5202")!.originalBody!), Buffer.from(configXml("5202")));
    body = configXml("5302");
    await assert.rejects(() => client.obtenerConsultaCatalogo("5202"), /incoherente/);
    assert.deepEqual(Buffer.from(rows.get("TEST:5202")!.originalBody!), Buffer.from(configXml("5202")));
    body = configXml("5202");
    await client.obtenerConsultaCatalogo("5202");
    assert.equal(sends, 5);
    assert.equal((rows.get("PROD:5202")!.item as any).descripcion, "PROD");
  } finally { await rm(dir, { recursive: true, force: true }); }
});
