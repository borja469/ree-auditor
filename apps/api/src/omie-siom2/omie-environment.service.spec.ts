import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OmieEnvironmentService, profileSettings } from "./omie-environment.service";
import { OmieSiom2ClientService } from "./omie-siom2-client.service";
import { OmieSoapBuilder } from "./soap/omie-soap-builder";
import { OmieXmlSigner } from "./signature/omie-xml-signer";
import { OmieProgramasService } from "../omie-programas/omie-programas.service";
import { OmiePreciosService } from "../omie-precios/omie-precios.service";
import { OmieTransaccionesService } from "../omie-transacciones/omie-transacciones.service";
import { OmieReerService } from "../omie-reer/omie-reer.service";
import { OmieDescargasService } from "../omie-descargas/omie-descargas.service";

const profileKeys = [
  "OMIE_ENV", "DATABASE_URL", "OMIE_SIOM2_ENDPOINT", "OMIE_SIOM2_APPID", "OMIE_SIOM2_AGENT_CODE", "OMIE_SIOM2_P12_PATH", "OMIE_SIOM2_P12_PASSPHRASE",
  "OMIE_SIOM2_TEST_BASE_URL", "OMIE_SIOM2_TEST_ENDPOINT", "OMIE_SIOM2_TEST_APPID", "OMIE_SIOM2_TEST_AGENT_CODE", "OMIE_SIOM2_TEST_P12_PATH", "OMIE_SIOM2_TEST_P12_PASSPHRASE",
  "OMIE_CATALOGO_PATH"
];

function withEnvironment<T>(values: Record<string, string | undefined>, callback: () => T): T {
  const previous = Object.fromEntries(profileKeys.map((key) => [key, process.env[key]]));
  try {
    for (const key of profileKeys) delete process.env[key];
    process.env.OMIE_SIOM2_APPID = "fictional-prod-app";
    process.env.OMIE_SIOM2_TEST_APPID = "fictional-test-app";
    process.env.OMIE_SIOM2_AGENT_CODE = "fictional-agent";
    process.env.OMIE_SIOM2_TEST_AGENT_CODE = "fictional-agent";
    for (const [key, value] of Object.entries(values)) if (value !== undefined) process.env[key] = value;
    return callback();
  } finally {
    for (const key of profileKeys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

void describe("OMIE fixed deployment environment", () => {
  void it("blocks missing or invalid OMIE_ENV instead of selecting PROD", () => {
    for (const value of [undefined, "OTHER"]) {
      withEnvironment({ OMIE_ENV: value, DATABASE_URL: "postgresql://local/dev" }, () => {
        const environment = new OmieEnvironmentService();
        assert.equal(environment.status().active, null);
        assert.equal(environment.status().ready, false);
        assert.throws(() => environment.requireProfile(), /OMIE_ENV/);
      });
    }
  });

  void it("pins TEST endpoint, certificate and catalog at backend construction", () => {
    withEnvironment({
      OMIE_ENV: "TEST", DATABASE_URL: "postgresql://local/dev",
      OMIE_SIOM2_ENDPOINT: "https://prod.example/siom", OMIE_SIOM2_P12_PATH: "prod.p12", OMIE_SIOM2_P12_PASSPHRASE: "prod-pass",
      OMIE_SIOM2_TEST_ENDPOINT: "https://test.example/siom", OMIE_SIOM2_TEST_P12_PATH: "test.p12", OMIE_SIOM2_TEST_P12_PASSPHRASE: "test-pass",
      OMIE_CATALOGO_PATH: "custom/prod-catalog.json"
    }, () => {
      const environment = new OmieEnvironmentService();
      const client = new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), environment);
      const original = (client as any).readConfig();
      assert.equal(original.endpoint, "https://test.example/siom");
      assert.equal(original.p12Path, "test.p12");
      assert.match((client as any).resolveCatalogoPath(), /data[\\/]test[\\/]omie-catalogo\.json$/);
      process.env.OMIE_ENV = "PROD";
      process.env.OMIE_SIOM2_TEST_ENDPOINT = "https://changed.example/siom";
      assert.equal(environment.status().active, "TEST");
      assert.equal((client as any).readConfig().endpoint, original.endpoint);
    });
  });

  void it("blocks an incomplete TEST profile and a TEST endpoint equal to PROD", () => {
    withEnvironment({ OMIE_ENV: "TEST", DATABASE_URL: "postgresql://local/dev", OMIE_SIOM2_ENDPOINT: "https://prod.example/siom" }, () => {
      const environment = new OmieEnvironmentService();
      assert.equal(environment.status().ready, false);
      assert.ok(environment.status().missing.includes("OMIE_SIOM2_TEST_ENDPOINT"));
      assert.throws(() => environment.requireProfile(), /OMIE_SIOM2_TEST_ENDPOINT/);
    });
    const invalid = profileSettings("TEST", {
      DATABASE_URL: "postgresql://local/dev", OMIE_SIOM2_ENDPOINT: "https://prod.example/siom",
      OMIE_SIOM2_TEST_ENDPOINT: "https://prod.example/siom", OMIE_SIOM2_TEST_P12_PATH: "test.p12", OMIE_SIOM2_TEST_P12_PASSPHRASE: "secret"
    });
    assert.ok(invalid.missing.some((item) => item.includes("distinto del endpoint PROD")));
    const knownProd = profileSettings("TEST", {
      DATABASE_URL: "postgresql://local/dev", OMIE_SIOM2_TEST_ENDPOINT: "https://www.mercado.omie.es/jsiom/webServices/SIOMServiceRouter",
      OMIE_SIOM2_TEST_P12_PATH: "test.p12", OMIE_SIOM2_TEST_P12_PASSPHRASE: "secret"
    });
    assert.ok(knownProd.missing.some((item) => item.includes("distinto del endpoint PROD")));
  });

  void it("blocks both profiles when their AppId is missing", () => {
    for (const environment of ["TEST", "PROD"] as const) {
      const source: NodeJS.ProcessEnv = {
        DATABASE_URL: "postgresql://local/dev",
        [`${environment === "TEST" ? "OMIE_SIOM2_TEST" : "OMIE_SIOM2"}_ENDPOINT`]: "https://example.test/siom",
        [`${environment === "TEST" ? "OMIE_SIOM2_TEST" : "OMIE_SIOM2"}_P12_PATH`]: "test.p12",
        [`${environment === "TEST" ? "OMIE_SIOM2_TEST" : "OMIE_SIOM2"}_P12_PASSPHRASE`]: "test-pass"
      };
      assert.ok(profileSettings(environment, source).missing.includes(`${environment === "TEST" ? "OMIE_SIOM2_TEST" : "OMIE_SIOM2"}_APPID`));
    }
  });

  void it("does not reach the HTTPS sender when the selected AppId is absent", async () => {
    const client = withEnvironment({
      OMIE_ENV: "TEST", DATABASE_URL: "postgresql://local/dev",
      OMIE_SIOM2_TEST_ENDPOINT: "https://test.example/siom",
      OMIE_SIOM2_TEST_APPID: "",
      OMIE_SIOM2_TEST_P12_PATH: "test.p12", OMIE_SIOM2_TEST_P12_PASSPHRASE: "test-pass"
    }, () => new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), new OmieEnvironmentService()));
    let sends = 0;
    (client as any).executeRequestOnce = async () => { sends += 1; };
    await assert.rejects(() => client.request(), /OMIE_SIOM2_TEST_APPID/);
    assert.equal(sends, 0);
  });

  void it("keeps the supplied TEST base pending until the complete SOAP endpoint is confirmed", () => {
    const source = {
      DATABASE_URL: "postgresql://local/dev", OMIE_SIOM2_TEST_BASE_URL: "https://www.pruebas7.omie.es/",
      OMIE_SIOM2_TEST_P12_PATH: "same-certificate.p12", OMIE_SIOM2_TEST_P12_PASSPHRASE: "secret"
    };
    const pending = profileSettings("TEST", source);
    assert.ok(pending.missing.includes("OMIE_SIOM2_TEST_ENDPOINT"));
    const mismatched = profileSettings("TEST", { ...source, OMIE_SIOM2_TEST_ENDPOINT: "https://www.pruebas.omie.es/jsiom/webServices/SIOMServiceRouter" });
    assert.ok(mismatched.missing.some((item) => item.includes("debe pertenecer a OMIE_SIOM2_TEST_BASE_URL")));
  });

  void it("uses one deployment database and distinct catalog paths for DEV and PRO", () => {
    const dev = withEnvironment({
      OMIE_ENV: "TEST", DATABASE_URL: "postgresql://local/dev",
      OMIE_SIOM2_TEST_ENDPOINT: "https://test.example/siom", OMIE_SIOM2_TEST_P12_PATH: "test.p12", OMIE_SIOM2_TEST_P12_PASSPHRASE: "test-pass"
    }, () => new OmieEnvironmentService().status());
    const pro = withEnvironment({
      OMIE_ENV: "PROD", DATABASE_URL: "postgresql://local/prod",
      OMIE_SIOM2_ENDPOINT: "https://prod.example/siom", OMIE_SIOM2_P12_PATH: "prod.p12", OMIE_SIOM2_P12_PASSPHRASE: "prod-pass"
    }, () => new OmieEnvironmentService().status());
    assert.equal(dev.active, "TEST");
    assert.equal(pro.active, "PROD");
    assert.equal(dev.ready, true);
    assert.equal(pro.ready, true);
    assert.notEqual(dev.catalogPath, pro.catalogPath);
  });

  void it("sends simulated auxiliary SOAP requests to the TEST endpoint fixed at startup", async () => {
    const client = withEnvironment({
      OMIE_ENV: "TEST", DATABASE_URL: "postgresql://local/dev",
      OMIE_SIOM2_TEST_ENDPOINT: "https://test.example/siom", OMIE_SIOM2_TEST_P12_PATH: "test.p12", OMIE_SIOM2_TEST_P12_PASSPHRASE: "test-pass"
    }, () => new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), new OmieEnvironmentService()));
    const urls: string[] = [];
    (client as any).getAgent = () => ({});
    (client as any).executeRequestOnce = async (url: URL) => {
      urls.push(url.href);
      return { statusCode: 200, headers: {}, body: "<ok/>" };
    };
    await client.request({ method: "GET" });
    await client.request({ method: "POST" });
    assert.deepEqual(urls, ["https://test.example/siom", "https://test.example/siom"]);
    await assert.rejects(client.request({ url: "https://prod.example/siom" }), /no pertenece al endpoint del entorno activo/);
  });

  void it("shares the fixed SIOM2 client across manual, historical and automatic download services", () => {
    const client = withEnvironment({
      OMIE_ENV: "TEST", DATABASE_URL: "postgresql://local/dev",
      OMIE_SIOM2_TEST_ENDPOINT: "https://test.example/siom", OMIE_SIOM2_TEST_P12_PATH: "test.p12", OMIE_SIOM2_TEST_P12_PASSPHRASE: "test-pass"
    }, () => new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), new OmieEnvironmentService()));
    const prisma = {} as never;
    const programs = new OmieProgramasService(prisma, client);
    const prices = new OmiePreciosService(prisma, client);
    const transactions = new OmieTransaccionesService(prisma, client);
    const reer = new OmieReerService(prisma, client);
    const downloads = new OmieDescargasService(prisma, programs, prices, transactions, reer);
    for (const service of [programs, prices, transactions]) {
      assert.equal((service as any).omieSiom2ClientService, client);
    }
    assert.equal((reer as any).omieSiom2Client, client);
    assert.equal((downloads as any).omieProgramasService, programs);
    assert.equal((downloads as any).omiePreciosService, prices);
    assert.equal((downloads as any).omieTransaccionesService, transactions);
    assert.equal((downloads as any).omieReerService, reer);
    assert.equal((client as any).readConfig().endpoint, "https://test.example/siom");
  });
});
