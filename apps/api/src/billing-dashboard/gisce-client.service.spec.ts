import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { GisceClientService } from "./gisce-client.service";

describe("GISCE transient gateway errors", () => {
  it("retries a GET after a 502 and returns the successful response", async () => {
    const client = new GisceClientService({ cmGisceConfig: { findUnique: async () => null } } as never);
    (client as any).cachedToken = { token: "test-token", expiresAtMs: null, source: "fallback_env" };
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return calls === 1
        ? new Response("<html><body>502 Bad Gateway</body></html>", { status: 502 })
        : new Response(JSON.stringify({ items: [] }), { status: 200 });
    };
    try {
      assert.deepEqual(await client.requestWithToken("/GiscedataFacturacioFactura", { method: "GET" }), { items: [] });
      assert.equal(calls, 2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("stops after bounded retries and omits the gateway HTML from the error", async () => {
    const client = new GisceClientService({ cmGisceConfig: { findUnique: async () => null } } as never);
    (client as any).cachedToken = { token: "test-token", expiresAtMs: null, source: "fallback_env" };
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response("<html><body>502 Bad Gateway</body></html>", { status: 502 });
    };
    try {
      await assert.rejects(
        client.requestWithToken("/GiscedataFacturacioFactura", { method: "GET" }),
        (error: Error) => error.message.includes("Error GISCE 502: respuesta HTML") && !error.message.includes("<html>")
      );
      assert.equal(calls, 3);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("GISCE temporary diagnostics", () => {
  it("identifies the request that times out without logging its filter or token", async () => {
    const client = new GisceClientService({ cmGisceConfig: { findUnique: async () => ({ timeoutMs: 1000 }) } } as never);
    (client as any).cachedToken = { token: "secret-test-token", expiresAtMs: null, source: "fallback_env" };
    const logs: string[] = [];
    (client as any).logger.log = (message: string) => logs.push(message);
    (client as any).logger.warn = (message: string) => logs.push(message);
    const originalFetch = globalThis.fetch;
    const originalFlag = process.env.GISCE_DIAGNOSTIC_LOG;
    const originalPath = process.env.GISCE_DIAGNOSTIC_LOG_PATH;
    const diagnosticPath = join(tmpdir(), `gisce-diagnostic-${randomUUID()}.log`);
    delete process.env.GISCE_DIAGNOSTIC_LOG;
    process.env.GISCE_DIAGNOSTIC_LOG_PATH = diagnosticPath;
    globalThis.fetch = async (_url, options) => new Promise<Response>((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    });
    try {
      await assert.rejects(
        client.requestWithToken("/GiscedataFacturacioFactura?offset=80&limit=80&filter=secret-cups", { method: "GET" }),
        (error: Error) => error.message.includes("Tiempo de espera agotado")
      );
      assert.match(logs.join("\n"), /endpoint=\/GiscedataFacturacioFactura offset=80 limit=80/);
      assert.match(logs.join("\n"), /result=TIMEOUT status=none/);
      assert.doesNotMatch(logs.join("\n"), /secret-cups|secret-test-token/);
      const fileLog = readFileSync(diagnosticPath, "utf8");
      assert.match(fileLog, /result=TIMEOUT status=none/);
      assert.doesNotMatch(fileLog, /secret-cups|secret-test-token/);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalFlag === undefined) delete process.env.GISCE_DIAGNOSTIC_LOG;
      else process.env.GISCE_DIAGNOSTIC_LOG = originalFlag;
      if (originalPath === undefined) delete process.env.GISCE_DIAGNOSTIC_LOG_PATH;
      else process.env.GISCE_DIAGNOSTIC_LOG_PATH = originalPath;
      if (existsSync(diagnosticPath)) unlinkSync(diagnosticPath);
    }
  });
});

describe("GISCE invoice enrichment", () => {
  it("reuses names included in the invoice schema and fetches only missing names", async () => {
    const client = new GisceClientService({ cmGisceConfig: { findUnique: async () => null } } as never);
    const requested: Array<{ path: string; ids: number[] }> = [];
    (client as any).fetchByIds = async (path: string, ids: number[]) => {
      requested.push({ path, ids });
      return path === "/GiscedataPolissaTarifa" ? [{ id: 3, name: "3.0TD" }] : [];
    };
    const invoices = [
      { id: 1, cups_id: { id: 1, name: "CUPS" }, polissa_id: { id: 2, name: "POLISSA" }, tarifa_acces_id: { id: 3, name: "3.0TD" }, invoice_line: [] },
      { id: 2, cups_id: { id: 1, name: "CUPS" }, polissa_id: { id: 2, name: "POLISSA" }, tarifa_acces_id: { id: 3 }, invoice_line: [] }
    ];
    const result = await (client as any).enrichInvoices(invoices);
    assert.deepEqual(requested.find((entry) => entry.path === "/GiscedataPolissaTarifa")?.ids, [3]);
    assert.deepEqual(requested.find((entry) => entry.path === "/GiscedataCupsPs")?.ids, []);
    assert.deepEqual(requested.find((entry) => entry.path === "/GiscedataPolissa")?.ids, []);
    assert.equal(result[0].tarifa_acces_id.name, "3.0TD");
    assert.equal(result[1].tarifa_acces_id.name, "3.0TD");
  });
});
