import assert from "node:assert/strict";
import { it } from "node:test";
import { assertOmiePublicationReady, OmiePublicationPendingError, DEFAULT_PUBLICATION_RULES, parsePublicationRules } from "./omie-publication-policy";
import { OmieDescargasService } from "./omie-descargas.service";
import { OmiePreciosService } from "../omie-precios/omie-precios.service";
import { OmieDescargasController } from "./omie-descargas.controller";

void it("guarda una nueva regla 5302, la recupera y la aplica incluso al forzar", async () => {
  let saved: any = { active: false, skipProcessed: true, alwaysDownloadCodes: [], pendingDeliveryCodes: [],
    publicationRules: DEFAULT_PUBLICATION_RULES, daysBack: 3, session1: "06:00", session2: "12:00", session3: "18:00", lastRunKey: null, lastRunAt: null };
  const prisma = { omieAutomationConfig: {
    upsert: async ({ update }: any) => (saved = { ...saved, ...update }),
    findUnique: async () => saved
  } };
  const service = new OmieDescargasService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  const controller = new OmieDescargasController(service, {} as never);
  const publicationRules = [...DEFAULT_PUBLICATION_RULES, { code: "5302", session: null, dayOffset: -1, time: "14:00" }];
  await controller.guardarAutomatizacion({ publicationRules });
  const reloaded = new OmieDescargasService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  assert.deepEqual((await reloaded.obtenerAutomatizacion()).publicationRules, publicationRules);
  await assert.rejects(() => reloaded.ejecutarDescarga({ codigoOmie: "5302", fecha: "2099-01-01" }, { force: true }), OmiePublicationPendingError);
  // An old client saving other settings must preserve rules; removing all rules is explicit.
  await controller.guardarAutomatizacion({ active: false });
  assert.deepEqual(saved.publicationRules, publicationRules);
  await controller.guardarAutomatizacion({ publicationRules: [] });
  assert.deepEqual((await reloaded.obtenerAutomatizacion()).publicationRules, []);
});

void it("valida códigos, sesiones, duplicados, días y horas antes de guardar", () => {
  const rule = { code: "5302", session: null, dayOffset: -1, time: "14:00" };
  for (const invalid of [null, {}, [rule, rule], [{ ...rule, code: "9999" }], [{ ...rule, dayOffset: 2 }],
    [{ ...rule, time: "24:00" }], [{ ...rule, time: "" }], [{ ...rule, session: "01" }], [{ ...rule, code: "5608" }]]) {
    assert.throws(() => parsePublicationRules(invalid));
  }
  const custom = parsePublicationRules([{ ...rule, code: "5608", session: "02" }]);
  assert.throws(() => assertOmiePublicationReady("5608", "2099-01-01", "02", new Date(), custom), OmiePublicationPendingError);
  assert.doesNotThrow(() => assertOmiePublicationReady("5608", "2099-01-01", "01", new Date(), custom));
  assert.doesNotThrow(() => assertOmiePublicationReady("5202", "2099-01-01", null, new Date(), []));
});

void it("habilita cada mercado en el límite de Madrid, incluidos cambios de hora y año", () => {
  for (const [date, code, session, utc] of [
    ["2027-01-01", "5202", "", "2026-12-31T12:10:00Z"],
    ["2026-12-18", "5603", "01", "2026-12-17T14:30:00Z"],
    ["2026-12-18", "5603", "02", "2026-12-17T21:30:00Z"],
    ["2026-12-18", "5603", "03", "2026-12-18T09:30:00Z"],
    ["2026-03-30", "5202", "", "2026-03-29T11:10:00Z"],
    ["2026-10-25", "5603", "03", "2026-10-25T09:30:00Z"]
  ]) {
    const boundary = new Date(utc);
    assert.throws(() => assertOmiePublicationReady(code, date, session, new Date(+boundary - 1)), OmiePublicationPendingError);
    assert.doesNotThrow(() => assertOmiePublicationReady(code, date, session, boundary));
  }
  for (const code of ["4121", "4125", "5219", "5302", "5608"]) {
    assert.doesNotThrow(() => assertOmiePublicationReady(code, "2099-01-01"));
  }
  assert.throws(() => assertOmiePublicationReady("5202", "2026-02-30"), /no válida/);
});

void it("rechaza el forzado anticipado antes de reclamar, guardar o consultar OMIE", async () => {
  const service = new OmieDescargasService({ omieAutomationConfig: { findUnique: async () => null } } as never, {} as never, {} as never, {} as never, {} as never);
  for (const codigoOmie of ["5202", "5603"] as const) {
    await assert.rejects(() => service.ejecutarDescarga({ codigoOmie, fecha: "2099-01-01", sesion: "01" }, { force: true }), OmiePublicationPendingError);
  }
  const precios = new OmiePreciosService({ omieAutomationConfig: { findUnique: async () => null }, omiePriceDownload: { findFirst: async () => null } } as never, {} as never);
  await assert.rejects(() => precios.sincronizarMercadoDiario("2099-01-01", { force: true }), OmiePublicationPendingError);
  await assert.rejects(() => precios.sincronizarMercadoIntradiario("2099-01-01", "03", { force: true }), OmiePublicationPendingError);
});

void it("registra esperas en el lote sin errores, llamadas ni reintentos diferidos", async () => {
  const service = new OmieDescargasService({} as never, {} as never, {} as never, {} as never, {} as never);
  service.ejecutarDescarga = async (request) => {
    assertOmiePublicationReady(request.codigoOmie, request.fecha ?? request.fechaDesde, request.sesion);
    return { message: "Ya existe descarga procesada", download: { registros: 0, id: "existing" } } as never;
  };
  const result = await service.descargarTodoElDia({ fecha: "2099-01-01" }, { skipProcessed: true, alwaysDownloadCodes: [], deferExcluded: true });
  assert.equal(result.resultados.filter(item => item.estado === "ESPERANDO_PUBLICACION").length, 4);
  assert.equal(result.errores, 0);
  assert.equal(result.bloqueadas, 0);
  assert.equal(result.aplazadas, 0);
  assert.equal(result.totalConsultasEjecutadas, 0);
});
