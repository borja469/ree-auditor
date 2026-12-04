import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import * as forge from "node-forge";
import { OmieSiom2ClientService } from "./omie-siom2-client.service";
import type { OmieSiom2RequestOptions, OmieSiom2Response } from "./omie-siom2.types";
import { OmieXmlSigner } from "./signature/omie-xml-signer";
import { OmieSoapBuilder } from "./soap/omie-soap-builder";
import { OmieEnvironmentService } from "./omie-environment.service";

const https = require("node:https") as typeof import("node:https");

beforeEach(() => {
  process.env.OMIE_ENV = "PROD";
  process.env.OMIE_SIOM2_APPID = "fictional-prod-app";
  process.env.OMIE_SIOM2_AGENT_CODE = "fictional-agent";
  process.env.OMIE_SIOM2_ENDPOINT ||= "https://www.mercado.omie.es/jsiom/webServices/SIOMServiceRouter";
  process.env.DATABASE_URL ||= "postgresql://local/test";
});

const PASS_PHRASE = "test-passphrase";
const P12_BUFFER = createTestPkcs12(PASS_PHRASE);
const OMIE_ENV_KEYS = ["OMIE_SIOM2_P12_PATH", "OMIE_SIOM2_P12_BASE64", "OMIE_SIOM2_P12_PASSPHRASE"] as const;
const CONSULTA_DATOS_USUARIO_XML = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">',
  "<soapenv:Body>",
  '<ns2:ServicioConsultaDatosUsuarioResponse xmlns:ns2="http://www.omel.es/SIOMServiceRouter">',
  "<return>",
  "<codigoAgente>AGENTE01</codigoAgente>",
  '<unidad codigo="U1"><rol>VENDEDOR</rol></unidad>',
  '<unidad codigo="U2"><rol>COMPRADOR</rol></unidad>',
  "</return>",
  "</ns2:ServicioConsultaDatosUsuarioResponse>",
  "</soapenv:Body>",
  "</soapenv:Envelope>"
].join("");

void describe("OMIE intraday session barrier", () => {
  void it("rejects sessions 04 to 07 before catalog refresh or any SOAP request", async () => {
    const service = createService();
    let catalogCalls = 0;
    (service as any).obtenerConsultaCatalogo = async () => { catalogCalls += 1; throw new Error("catalog called"); };
    for (const code of ["5608", "5603"]) {
      for (const sesion of ["04", "05", "06", "07"]) {
        await assert.rejects(() => service.ejecutarConsultaEncolumnada(code, { Sesion: sesion }), /no está habilitada/);
      }
    }
    assert.equal(catalogCalls, 0);
  });
});

void describe("OmieSiom2ClientService.createSignedSoapRequest", () => {
  let previousEnv: Record<(typeof OMIE_ENV_KEYS)[number], string | undefined>;

  beforeEach(() => {
    previousEnv = snapshotOmieEnv();
    clearOmieCertificateEnv();
  });

  afterEach(() => {
    restoreOmieEnv(previousEnv);
  });

  void it("generates a signed SOAP request for ServicioConsultaDatosUsuario", async () => {
    configurePkcs12Env();

    const signedSoap = await createService().createSignedSoapRequest("ServicioConsultaDatosUsuario");

    assert.match(signedSoap, /<ServicioConsultaDatosUsuario\b/);
    assert.doesNotMatch(signedSoap, /fictional-prod-app|<AppId\b/i);
    assertSignedOmieSoap(signedSoap);
  });

  void it("generates a signed SOAP request with payload for ServicioAltaOfertasMD", async () => {
    configurePkcs12Env();

    const signedSoap = await createService().createSignedSoapRequest(
      "ServicioAltaOfertasMD",
      "<MensajeOfertasMD><Oferta id=\"1\"/></MensajeOfertasMD>"
    );

    assert.match(signedSoap, /<ServicioAltaOfertasMD\b/);
    assert.match(signedSoap, /<MensajeOfertasMD><Oferta id="1"\/><\/MensajeOfertasMD>/);
    assertSignedOmieSoap(signedSoap);
  });

  void it("throws a clear error when the PKCS12 certificate is not configured", async () => {
    await assert.rejects(() => createService().createSignedSoapRequest("ServicioConsultaDatosUsuario"), {
      name: "ServiceUnavailableException",
      message: /OMIE_SIOM2_P12_PATH o OMIE_SIOM2_P12_BASE64/
    });
  });
});

void describe("OmieSiom2ClientService.invokeRaw", () => {
  let previousEnv: Record<(typeof OMIE_ENV_KEYS)[number], string | undefined>;

  beforeEach(() => {
    previousEnv = snapshotOmieEnv();
    clearOmieCertificateEnv();
  });

  afterEach(() => {
    restoreOmieEnv(previousEnv);
  });

  void it("sends the signed SOAP as a raw POST and returns the raw response", async () => {
    configurePkcs12Env();
    const service = new CapturingOmieSiom2ClientService();

    const response = await service.invokeRaw("ServicioConsultaDatosUsuario");

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.headers, {
      "content-type": "text/xml; charset=utf-8",
      "set-cookie": ["session=abc"]
    });
    assert.equal(response.body, "<soapenv:Envelope>raw response</soapenv:Envelope>");
    assert.equal(service.lastRequest?.method, "POST");
    assert.equal(service.lastRequest?.headers?.["Content-Type"], "text/xml; charset=utf-8");
    assert.equal(service.lastRequest?.headers?.SOAPAction, "");
    assert.equal(typeof service.lastRequest?.body, "string");
    assertSignedOmieSoap(String(service.lastRequest?.body));
  });

  void it("testConnection invokes ServicioConsultaDatosUsuario without payload", async () => {
    const service = new TestConnectionOmieSiom2ClientService();

    const response = await service.testConnection();

    assert.equal(response.statusCode, 204);
    assert.equal(response.body, "ok");
    assert.deepEqual(service.signedRequestArgs, {
      serviceName: "ServicioConsultaDatosUsuario",
      xmlPayload: undefined
    });
    assert.equal(service.lastRequest?.method, "POST");
    assert.equal(service.lastRequest?.headers?.SOAPAction, "");
    assert.equal(service.lastRequest?.body, "<signed-soap/>");
  });

  void it("testConnectionJson returns the raw XML and a parsed JSON object", async () => {
    const service = new TestConnectionJsonOmieSiom2ClientService();

    const response = await service.testConnectionJson();

    assert.equal(response.statusCode, 200);
    assert.equal(response.serviceName, "ServicioConsultaDatosUsuario");
    assert.equal(response.xml, CONSULTA_DATOS_USUARIO_XML);
    assert.deepEqual(response.json, {
      "soapenv:Envelope": {
        $attributes: {
          "xmlns:soapenv": "http://schemas.xmlsoap.org/soap/envelope/"
        },
        "soapenv:Body": {
          "ns2:ServicioConsultaDatosUsuarioResponse": {
            $attributes: {
              "xmlns:ns2": "http://www.omel.es/SIOMServiceRouter"
            },
            return: {
              codigoAgente: "AGENTE01",
              unidad: [
                {
                  $attributes: {
                    codigo: "U1"
                  },
                  rol: "VENDEDOR"
                },
                {
                  $attributes: {
                    codigo: "U2"
                  },
                  rol: "COMPRADOR"
                }
              ]
            }
          }
        }
      }
    });
    assert.deepEqual(service.signedRequestArgs, {
      serviceName: "ServicioConsultaDatosUsuario",
      xmlPayload: undefined
    });
  });

  void it("base service methods invoke their corresponding OMIE service without payload and parse XML", async () => {
    const cases: Array<{
      serviceName: string;
      invoke: (service: TestConnectionJsonOmieSiom2ClientService) => Promise<{ serviceName: string; statusCode: number; xml: string; json: unknown }>;
    }> = [
      {
        serviceName: "ServicioConsultaDatosUsuario",
        invoke: (service) => service.consultaDatosUsuario()
      },
      {
        serviceName: "ServicioConsultaFechaHora",
        invoke: (service) => service.consultaFechaHora()
      },
      {
        serviceName: "ServicioConsultaMercados",
        invoke: (service) => service.consultaMercados()
      },
      {
        serviceName: "ServicioConsultaDirectorioConsultas",
        invoke: (service) => service.consultaDirectorioConsultas()
      }
    ];

    for (const testCase of cases) {
      const service = new TestConnectionJsonOmieSiom2ClientService();

      const response = await testCase.invoke(service);

      assert.equal(response.statusCode, 200);
      assert.equal(response.serviceName, testCase.serviceName);
      assert.equal(response.xml, CONSULTA_DATOS_USUARIO_XML);
      assert.equal(typeof response.json, "object");
      assert.deepEqual(service.signedRequestArgs, {
        serviceName: testCase.serviceName,
        xmlPayload: undefined
      });
    }
  });

  void it("consultaConfiguracionConsulta invokes OMIE with CodConsulta payload and parses XML", async () => {
    const service = new TestConnectionJsonOmieSiom2ClientService();

    const response = await service.consultaConfiguracionConsulta(" 5159 ");

    assert.equal(response.statusCode, 200);
    assert.equal(response.serviceName, "ServicioConsultaConfiguracionConsulta");
    assert.equal(response.xml, CONSULTA_DATOS_USUARIO_XML);
    assert.deepEqual(service.signedRequestArgs, {
      serviceName: "ServicioConsultaConfiguracionConsulta",
      xmlPayload: '<CodConsulta v="5159"/>'
    });
  });

  void it("consultaConfiguracionConsulta escapes CodConsulta as XML attribute payload", async () => {
    const service = new TestConnectionJsonOmieSiom2ClientService();

    await service.consultaConfiguracionConsulta('5"&<>\'');

    assert.deepEqual(service.signedRequestArgs, {
      serviceName: "ServicioConsultaConfiguracionConsulta",
      xmlPayload: '<CodConsulta v="5&quot;&amp;&lt;&gt;&apos;"/>'
    });
  });
});

void describe("OmieSiom2ClientService.request retry behavior", { concurrency: false }, () => {
  void it("reserves by query code before the common POST and leaves auxiliary services outside 8101", async () => {
    configurePkcs12Env();
    const service = createService();
    const limitedSoap = await service.createSignedSoapRequest("ServicioEjecucionConsultaEncolumnada",
      '<MensajeEjecucionConsulta><CodConsulta v="5302"/><Parametros><Fec n="Fecha" v="2026-01-01"/></Parametros></MensajeEjecucionConsulta>');
    const auxiliarySoap = await service.createSignedSoapRequest("ServicioConsultaDatosUsuario");
    const ownRefreshSoap = await service.createSignedSoapRequest("ServicioEjecucionConsultaEncolumnada",
      '<MensajeEjecucionConsulta><CodConsulta v="8101"/><Parametros/></MensajeEjecucionConsulta>');
    const reserved: string[] = [];
    const finished: string[] = [];
    let posts = 0;
    (service as any).minimumIntervals = {
      waitForTurn: async (code: string) => { reserved.push(code); return { token: "test", environment: "PROD", code, keys: [] }; },
      finish: async (reservation: { code: string }) => { finished.push(reservation.code); },
      extendPending: async () => undefined
    };
    (service as any).getAgent = () => {
      (service as any).minimumIdentity = { agentCode: "fictional-agent", certificateFingerprint: "a".repeat(64) };
      return {};
    };
    (service as any).executeRequestOnce = async () => {
      posts++;
      return { statusCode: 200, statusMessage: "OK", headers: {}, body: "<ok/>", rawBody: Buffer.from("<ok/>") };
    };
    await service.request({ method: "POST", body: limitedSoap });
    await service.request({ method: "POST", body: auxiliarySoap });
    await service.request({ method: "POST", body: ownRefreshSoap });
    assert.deepEqual(reserved, ["5302", "8101"]);
    assert.deepEqual(finished, ["5302", "8101"]);
    assert.equal(posts, 3);
  });

  void it("checks freshness before each coded reservation and skips it for 8101 itself", async () => {
    const previous = process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED;
    process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED = "true";
    configurePkcs12Env();
    const service = createService();
    const checked: number[] = [];
    let posts = 0;
    (service as any).minimumIntervals = {
      ensureFresh: async (maxAgeMs: number) => { checked.push(maxAgeMs); },
      isFresh: async () => true,
      waitForTurn: async (code: string, _identity: unknown, _timeout: number, _onWait: unknown, beforeReserve?: () => Promise<void>) => {
        if (code !== "8101") { await beforeReserve?.(); await beforeReserve?.(); }
        return { token: "test", environment: "PROD", code, keys: [] };
      },
      finish: async () => undefined,
      extendPending: async () => undefined
    };
    (service as any).getAgent = () => {
      (service as any).minimumIdentity = { agentCode: "fictional-agent", certificateFingerprint: "a".repeat(64) };
      return {};
    };
    (service as any).executeRequestOnce = async () => {
      posts++;
      return { statusCode: 200, statusMessage: "OK", headers: {}, body: "<ok/>", rawBody: Buffer.from("<ok/>") };
    };
    try {
      await service.request({ method: "POST", body: '<MensajeEjecucionConsulta><CodConsulta v="5202"/></MensajeEjecucionConsulta>' });
      await service.request({ method: "POST", body: '<MensajeEjecucionConsulta><CodConsulta v="8101"/></MensajeEjecucionConsulta>' });
      assert.deepEqual(checked, [60_000, 60_000]);
      assert.equal(posts, 2);
    } finally {
      if (previous === undefined) delete process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED;
      else process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED = previous;
    }
  });

  void it("invalidates rules on verifiable HTTP 429 without replaying the rejected query", async () => {
    configurePkcs12Env();
    const service = createService();
    const invalidated: string[] = [];
    let posts = 0;
    (service as any).minimumIntervals = {
      waitForTurn: async (code: string) => ({ token: "test", environment: "PROD", code, keys: [] }),
      finish: async () => undefined,
      extendPending: async () => undefined,
      invalidateForFrequency: async (code: string, reason: string) => { invalidated.push(`${code}:${reason}`); }
    };
    (service as any).getAgent = () => {
      (service as any).minimumIdentity = { agentCode: "fictional-agent", certificateFingerprint: "a".repeat(64) };
      return {};
    };
    (service as any).executeRequestOnce = async () => {
      posts++;
      return { statusCode: 429, statusMessage: "Too Many Requests", headers: {}, body: "", rawBody: Buffer.alloc(0) };
    };
    await service.request({ method: "POST", body: '<MensajeEjecucionConsulta><CodConsulta v="5202"/></MensajeEjecucionConsulta>' });
    assert.deepEqual(invalidated, ["5202:HTTP 429"]);
    assert.equal(posts, 1);
  });
  void it("applies Retry-After before the next 8101 POST through the shared barrier", async () => {
    configurePkcs12Env();
    const service = createService();
    const events: string[] = [];
    let until: Date | undefined;
    (service as any).minimumIntervals = {
      waitForRetryBarrier: async () => { events.push("barrier-check"); },
      waitForTurn: async () => ({ token: "test", environment: "PROD", code: "8101", keys: [] }),
      finish: async () => undefined,
      extendPending: async () => undefined,
      extendRetryBarrier: async (date: Date) => { until = date; },
      invalidateForFrequency: async () => undefined
    };
    (service as any).getAgent = () => {
      (service as any).minimumIdentity = { agentCode: "fictional-agent", certificateFingerprint: "a".repeat(64) };
      return {};
    };
    (service as any).executeRequestOnce = async () => {
      events.push("post");
      return { statusCode: 429, statusMessage: "Too Many Requests", headers: { "retry-after": "120" }, body: "", rawBody: Buffer.alloc(0) };
    };
    const before = Date.now();
    await service.request({ method: "POST", body: '<MensajeEjecucionConsulta><CodConsulta v="8101"/></MensajeEjecucionConsulta>' });
    assert.deepEqual(events, ["barrier-check", "barrier-check", "post"]);
    assert.ok(until && until.getTime() >= before + 120_000);
  });
  let previousEnv: Record<(typeof OMIE_ENV_KEYS)[number], string | undefined>;

  beforeEach(() => {
    previousEnv = snapshotOmieEnv();
    configurePkcs12Env();
  });

  afterEach(() => {
    restoreOmieEnv(previousEnv);
  });

  void it("retries transient DNS errors and succeeds on the second attempt", async () => {
    const harness = createRetryHarness([
      { kind: "error", code: "EAI_AGAIN", message: "getaddrinfo EAI_AGAIN www.mercado.omie.es" },
      { kind: "success", body: "<ok>second</ok>" }
    ]);

    try {
      const response = await harness.service.request({ method: "POST" });

      assert.equal(harness.calls.length, 2);
      assert.equal(response.body, "<ok>second</ok>");
      assert.equal(response.statusCode, 200);
      assert.equal(harness.logs.some((entry) => entry.message.includes("host=www.mercado.omie.es")), true);
      assert.equal(harness.logs.some((entry) => entry.message.includes("attempt=2/3")), true);
      assert.equal(harness.logs.some((entry) => entry.message.includes("code=EAI_AGAIN")), true);
      assert.equal(harness.logs.some((entry) => entry.message.includes("durationMs=")), true);
    } finally {
      harness.restore();
    }
  });

  void it("uses one attempt when retries are disabled for an isolated validation", async () => {
    const previous = process.env.OMIE_SIOM2_DISABLE_RETRIES;
    process.env.OMIE_SIOM2_DISABLE_RETRIES = "true";
    const harness = createRetryHarness([
      { kind: "error", code: "EAI_AGAIN", message: "temporary DNS error" },
      { kind: "success", body: "<ok>unexpected retry</ok>" }
    ]);
    try {
      await assert.rejects(() => harness.service.request({ method: "POST" }), { message: "temporary DNS error" });
      assert.equal(harness.calls.length, 1);
      assert.equal(harness.logs.some((entry) => entry.message.includes("attempt=1/1")), true);
    } finally {
      harness.restore();
      if (previous === undefined) delete process.env.OMIE_SIOM2_DISABLE_RETRIES;
      else process.env.OMIE_SIOM2_DISABLE_RETRIES = previous;
    }
  });

  void it("succeeds on the first attempt without retries", async () => {
    const harness = createRetryHarness([{ kind: "success", body: "<ok>first</ok>" }]);

    try {
      const response = await harness.service.request({ method: "POST" });

      assert.equal(harness.calls.length, 1);
      assert.equal(response.body, "<ok>first</ok>");
      assert.equal(response.statusCode, 200);
      const sentHeaders = (harness.calls[0].options as { headers: Record<string, string> }).headers;
      assert.equal(sentHeaders.AppId, "fictional-prod-app");
      assert.equal(harness.logs.some((entry) => entry.message.includes("attempt=1/3")), true);
      assert.equal(harness.logs.some((entry) => entry.message.includes("retry")), false);
    } finally {
      harness.restore();
    }
  });

  void it("uses the active profile AppId and replaces a caller supplied value", async () => {
    const previous = {
      environment: process.env.OMIE_ENV,
      endpoint: process.env.OMIE_SIOM2_TEST_ENDPOINT,
      appId: process.env.OMIE_SIOM2_TEST_APPID,
      path: process.env.OMIE_SIOM2_TEST_P12_PATH,
      base64: process.env.OMIE_SIOM2_TEST_P12_BASE64,
      passphrase: process.env.OMIE_SIOM2_TEST_P12_PASSPHRASE
    };
    try {
      process.env.OMIE_ENV = "TEST";
      process.env.OMIE_SIOM2_TEST_ENDPOINT = "https://test.example/siom";
      process.env.OMIE_SIOM2_TEST_APPID = "fictional-test-app";
      process.env.OMIE_SIOM2_TEST_AGENT_CODE = "fictional-agent";
      process.env.OMIE_SIOM2_TEST_P12_BASE64 = P12_BUFFER.toString("base64");
      process.env.OMIE_SIOM2_TEST_P12_PASSPHRASE = PASS_PHRASE;
      const service = createService();
      const sent: Array<{ url: string; headers: Record<string, string> }> = [];
      (service as any).getAgent = () => ({});
      (service as any).executeRequestOnce = async (url: URL, options: { headers: Record<string, string> }) => {
        sent.push({ url: url.href, headers: options.headers });
        return { statusCode: 200, headers: {}, body: "<ok/>" };
      };
      await service.request({ headers: { appid: "wrong-value" } });
      assert.equal(sent.length, 1);
      assert.equal(sent[0].url, "https://test.example/siom");
      assert.deepEqual(Object.keys(sent[0].headers).filter((key) => key.toLowerCase() === "appid"), ["AppId"]);
      assert.equal(sent[0].headers.AppId, "fictional-test-app");
    } finally {
      for (const [key, value] of Object.entries({
        OMIE_ENV: previous.environment,
        OMIE_SIOM2_TEST_ENDPOINT: previous.endpoint,
        OMIE_SIOM2_TEST_APPID: previous.appId,
        OMIE_SIOM2_TEST_P12_PATH: previous.path,
        OMIE_SIOM2_TEST_P12_BASE64: previous.base64,
        OMIE_SIOM2_TEST_P12_PASSPHRASE: previous.passphrase
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  void it("retries EAI_AGAIN up to three attempts and preserves the original message", async () => {
    const harness = createRetryHarness([
      { kind: "error", code: "EAI_AGAIN", message: "getaddrinfo EAI_AGAIN www.mercado.omie.es" },
      { kind: "error", code: "EAI_AGAIN", message: "getaddrinfo EAI_AGAIN www.mercado.omie.es" },
      { kind: "error", code: "EAI_AGAIN", message: "getaddrinfo EAI_AGAIN www.mercado.omie.es" }
    ]);

    try {
      await assert.rejects(() => harness.service.request({ method: "POST" }), {
        message: "getaddrinfo EAI_AGAIN www.mercado.omie.es"
      });
      assert.equal(harness.calls.length, 3);
      assert.equal(harness.logs.some((entry) => entry.message.includes("attempt=3/3")), true);
      assert.equal(harness.logs.some((entry) => entry.message.includes("final failure")), true);
    } finally {
      harness.restore();
    }
  });

  void it("retries ENOTFOUND and succeeds on the second attempt", async () => {
    const harness = createRetryHarness([
      { kind: "error", code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND www.mercado.omie.es" },
      { kind: "success", body: "<ok>enotfound</ok>" }
    ]);

    try {
      const response = await harness.service.request({ method: "POST" });

      assert.equal(harness.calls.length, 2);
      assert.equal(response.body, "<ok>enotfound</ok>");
    } finally {
      harness.restore();
    }
  });

  void it("retries ECONNRESET and succeeds on the second attempt", async () => {
    const harness = createRetryHarness([
      { kind: "error", code: "ECONNRESET", message: "socket hang up" },
      { kind: "success", body: "<ok>reset</ok>" }
    ]);

    try {
      const response = await harness.service.request({ method: "POST" });

      assert.equal(harness.calls.length, 2);
      assert.equal(response.body, "<ok>reset</ok>");
    } finally {
      harness.restore();
    }
  });

  void it("retries ETIMEDOUT and succeeds on the second attempt", async () => {
    const harness = createRetryHarness([
      { kind: "timeout", message: "Timeout conectando con SIOM2 tras 30000 ms." },
      { kind: "success", body: "<ok>timeout</ok>" }
    ]);

    try {
      const response = await harness.service.request({ method: "POST" });

      assert.equal(harness.calls.length, 2);
      assert.equal(response.body, "<ok>timeout</ok>");
      assert.equal(harness.logs.some((entry) => entry.message.includes("code=ETIMEDOUT")), true);
    } finally {
      harness.restore();
    }
  });

  void it("retries ENOTFOUND up to three attempts and propagates the final error", async () => {
    const harness = createRetryHarness([
      { kind: "error", code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND www.mercado.omie.es" },
      { kind: "error", code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND www.mercado.omie.es" },
      { kind: "error", code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND www.mercado.omie.es" }
    ]);

    try {
      await assert.rejects(() => harness.service.request({ method: "POST" }), {
        message: "getaddrinfo ENOTFOUND www.mercado.omie.es"
      });
      assert.equal(harness.calls.length, 3);
    } finally {
      harness.restore();
    }
  });

  void it("does not retry non-retriable errors", async () => {
    const harness = createRetryHarness([
      { kind: "error", code: "EACCES", message: "SOAP error" }
    ]);

    try {
      await assert.rejects(() => harness.service.request({ method: "POST" }), {
        message: "SOAP error"
      });
      assert.equal(harness.calls.length, 1);
      assert.equal(harness.logs.some((entry) => entry.message.includes("attempt=1/3")), true);
      assert.equal(harness.logs.some((entry) => entry.message.includes("retry")), false);
    } finally {
      harness.restore();
    }
  });

  void it("retries after an internal timeout and succeeds on the next attempt", async () => {
    const harness = createRetryHarness([
      { kind: "timeout", message: "Timeout conectando con SIOM2 tras 30000 ms." },
      { kind: "success", body: "<ok>timeout-retry</ok>" }
    ]);

    try {
      const response = await harness.service.request({ method: "POST" });

      assert.equal(harness.calls.length, 2);
      assert.equal(response.body, "<ok>timeout-retry</ok>");
      assert.equal(harness.logs.some((entry) => entry.message.includes("code=ETIMEDOUT")), true);
    } finally {
      harness.restore();
    }
  });

  void it("logs host attempt code and duration", async () => {
    const harness = createRetryHarness([
      { kind: "error", code: "EAI_AGAIN", message: "getaddrinfo EAI_AGAIN www.mercado.omie.es" },
      { kind: "success", body: "<ok>logs</ok>" }
    ]);

    try {
      await harness.service.request({ method: "POST" });

      const joined = harness.logs.map((entry) => entry.message).join("\n");
      assert.match(joined, /host=/);
      assert.match(joined, /attempt=/);
      assert.match(joined, /code=/);
      assert.match(joined, /durationMs=/);
    } finally {
      harness.restore();
    }
  });
});

function createService() {
  return new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), new OmieEnvironmentService());
}

type RetryOutcome =
  | {
      kind: "success";
      statusCode?: number;
      statusMessage?: string;
      headers?: Record<string, string | string[]>;
      body?: string;
    }
  | {
      kind: "error";
      code?: string;
      message: string;
    }
  | {
      kind: "timeout";
      message: string;
    };

function createRetryHarness(outcomes: RetryOutcome[]) {
  const calls: Array<{ url: string; options: unknown }> = [];
  const logs: Array<{ level: string; message: string }> = [];
  const service = createService();
  const requestMock = mock.method(
    https,
    "request",
    ((url: unknown, options: unknown, callback: (response: unknown) => void) => {
      calls.push({ url: String(url), options });
      const outcome = outcomes[Math.min(calls.length, outcomes.length) - 1];
      const request = new EventEmitter() as EventEmitter & {
        write: () => void;
        end: () => void;
        destroy: (error?: Error) => void;
      };

      request.write = () => undefined;
      request.destroy = (error?: Error) => {
        if (error) {
          request.emit("error", error);
        }
      };
      request.end = () => {
        if (outcome.kind === "success") {
          const response = new EventEmitter() as EventEmitter & {
            statusCode?: number;
            statusMessage?: string;
            headers: Record<string, string | string[]>;
          };
          response.statusCode = outcome.statusCode ?? 200;
          response.statusMessage = outcome.statusMessage ?? "OK";
          response.headers = outcome.headers ?? { "content-type": "text/xml; charset=utf-8" };
          callback(response);
          response.emit("data", Buffer.from(outcome.body ?? "<ok/>", "utf8"));
          response.emit("end");
          return;
        }

        if (outcome.kind === "error") {
          const error = Object.assign(new Error(outcome.message), { code: outcome.code });
          request.emit("error", error);
          return;
        }

        request.emit("timeout");
      };

      return request;
    }) as unknown as typeof https.request
  );
  const timeoutMock = mock.method(globalThis, "setTimeout", ((callback: (...args: unknown[]) => void, _ms?: number, ...args: unknown[]) => {
    callback(...args);
    return 0 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout);

  (service as unknown as { logger: { log: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void; debug: (...args: unknown[]) => void } }).logger = {
    log: (...args: unknown[]) => {
      logs.push({ level: "log", message: formatLogMessage(args) });
    },
    warn: (...args: unknown[]) => {
      logs.push({ level: "warn", message: formatLogMessage(args) });
    },
    error: (...args: unknown[]) => {
      logs.push({ level: "error", message: formatLogMessage(args) });
    },
    debug: (...args: unknown[]) => {
      logs.push({ level: "debug", message: formatLogMessage(args) });
    }
  };

  return {
    service,
    calls,
    logs,
    restore: () => {
      requestMock.mock.restore();
      timeoutMock.mock.restore();
    }
  };
}

function formatLogMessage(args: unknown[]) {
  return args
    .map((arg) => {
      if (typeof arg === "string") {
        return arg;
      }
      if (arg instanceof Error) {
        return `${arg.name}: ${arg.message}`;
      }
      if (typeof arg === "object" && arg !== null) {
        return JSON.stringify(arg);
      }
      return String(arg);
    })
    .join(" ");
}

class CapturingOmieSiom2ClientService extends OmieSiom2ClientService {
  lastRequest?: OmieSiom2RequestOptions;

  constructor() {
    super(new OmieSoapBuilder(), new OmieXmlSigner(), new OmieEnvironmentService());
  }

  override async request(options: OmieSiom2RequestOptions = {}): Promise<OmieSiom2Response> {
    this.lastRequest = options;
    const body = "<soapenv:Envelope>raw response</soapenv:Envelope>";
    return {
      statusCode: 200,
      statusMessage: "OK",
      headers: {
        "content-type": "text/xml; charset=utf-8",
        "set-cookie": ["session=abc"],
        "x-empty": undefined
      },
      body,
      rawBody: Buffer.from(body, "utf8")
    };
  }
}

class TestConnectionOmieSiom2ClientService extends CapturingOmieSiom2ClientService {
  signedRequestArgs?: {
    serviceName: string;
    xmlPayload?: string;
  };

  override async createSignedSoapRequest(serviceName: string, xmlPayload?: string): Promise<string> {
    this.signedRequestArgs = { serviceName, xmlPayload };
    return "<signed-soap/>";
  }

  override async request(options: OmieSiom2RequestOptions = {}): Promise<OmieSiom2Response> {
    this.lastRequest = options;
    return {
      statusCode: 204,
      statusMessage: "No Content",
      headers: {},
      body: "ok",
      rawBody: Buffer.from("ok", "utf8")
    };
  }
}

class TestConnectionJsonOmieSiom2ClientService extends TestConnectionOmieSiom2ClientService {
  override async request(options: OmieSiom2RequestOptions = {}): Promise<OmieSiom2Response> {
    this.lastRequest = options;
    return {
      statusCode: 200,
      statusMessage: "OK",
      headers: {},
      body: CONSULTA_DATOS_USUARIO_XML,
      rawBody: Buffer.from(CONSULTA_DATOS_USUARIO_XML, "utf8")
    };
  }
}

function configurePkcs12Env() {
  process.env.OMIE_SIOM2_P12_BASE64 = P12_BUFFER.toString("base64");
  process.env.OMIE_SIOM2_P12_PASSPHRASE = PASS_PHRASE;
}

function assertSignedOmieSoap(signedSoap: string) {
  assert.match(signedSoap, /<soapenv:Envelope\b/);
  assert.match(signedSoap, /<soapenv:Header\b/);
  assert.match(signedSoap, /<SOAP-SEC:Signature\b/);
  assert.match(signedSoap, /<ds:Signature\b/);
  assert.match(signedSoap, /<ds:SignedInfo\b/);
  assert.match(signedSoap, /<ds:SignatureValue>/);
  assert.match(signedSoap, /<ds:KeyInfo>/);
  assert.match(signedSoap, /<ds:X509Certificate>/);
  assert.match(signedSoap, /<soapenv:Body\b/);
  assert.match(signedSoap, /\bSOAP-SEC:id="DS-OMEL"/);
  assert.match(signedSoap, /<ds:Reference\b[^>]*\bURI="#DS-OMEL"/);
}

function snapshotOmieEnv() {
  return Object.fromEntries(OMIE_ENV_KEYS.map((key) => [key, process.env[key]])) as Record<(typeof OMIE_ENV_KEYS)[number], string | undefined>;
}

function clearOmieCertificateEnv() {
  for (const key of OMIE_ENV_KEYS) {
    delete process.env[key];
  }
}

function restoreOmieEnv(previous: Record<(typeof OMIE_ENV_KEYS)[number], string | undefined>) {
  for (const key of OMIE_ENV_KEYS) {
    const value = previous[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

function createTestPkcs12(passphrase: string) {
  const keys = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date("2026-01-01T00:00:00.000Z");
  cert.validity.notAfter = new Date("2027-01-01T00:00:00.000Z");
  cert.setSubject([{ name: "commonName", value: "OMIE SIOM2 Client Test" }]);
  cert.setIssuer([{ name: "commonName", value: "OMIE SIOM2 Client Test" }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, cert, passphrase, {
    algorithm: "3des",
    friendlyName: "omie-siom2-client-test",
    generateLocalKeyId: true
  });

  return Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), "binary");
}
