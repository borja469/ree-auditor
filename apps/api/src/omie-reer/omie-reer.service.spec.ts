import assert from "node:assert/strict";
import test from "node:test";
import { OmieReerService } from "./omie-reer.service";

test("9230 sin XML descargable se registra como error, no como vacio valido", async () => {
  let row: any = null;
  const tx = {
    omieReerOfficialAnnotation: {
      deleteMany: async () => ({}),
      create: async ({ data }: { data: object }) => { row = { id: "test", ...data, fechaCarga: new Date() }; return row; }
    }
  };
  const prisma = {
    omieReerOfficialAnnotation: { findFirst: async () => row },
    $transaction: async (action: (value: typeof tx) => Promise<unknown>) => action(tx)
  };
  const client = { descargarXmlConsulta: async () => { throw new Error("La consulta 9230 no devolvio un XML descargable."); } };
  const service = new OmieReerService(prisma as never, client as never);
  const result = await service.sincronizarOficial9230("2026-11-18", { force: true });
  assert.equal(result.download.estado, "ERROR");
  assert.equal(result.download.registros, 0);
  assert.match(result.download.mensajeError ?? "", /no devolvio un XML descargable/);
});

test("9230 fallida conserva una descarga previa valida", async () => {
  const date = new Date("2026-11-18T00:00:00Z");
  const previous = { id: "test", fecha: date, version: 1, agente: "STROM", codigoDocumento: "9230", periodo: 0,
    estado: "PROCESADO", registros: 5, ficheroOrigen: "prior.xml", hashFichero: "prior", contenidoXml: "<prior/>",
    fechaDescarga: date, fechaCarga: date, mensajeError: null };
  const prisma = { omieReerOfficialAnnotation: { findFirst: async () => previous },
    $transaction: async () => { throw new Error("No se deben borrar datos anteriores."); } };
  const client = { descargarXmlConsulta: async () => { throw new Error("La consulta 9230 no devolvio un XML descargable."); } };
  const service = new OmieReerService(prisma as never, client as never);
  await assert.rejects(() => service.sincronizarOficial9230("2026-11-18", { force: true }), /no devolvio un XML descargable/);
  assert.equal(previous.registros, 5);
});
