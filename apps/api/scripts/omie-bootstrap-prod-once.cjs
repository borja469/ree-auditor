// One-time PROD bootstrap. Run from the repository root with the API stopped.
// Sends at most one 8101 and, only after accepting it, one 8100.
require('@nestjs/common').Logger.overrideLogger(false);
const { request } = require('node:https');
const { PrismaService } = require('../dist/prisma/prisma.service');
const { OmieEnvironmentService } = require('../dist/omie-siom2/omie-environment.service');
const { OmieMinimumIntervalService } = require('../dist/omie-siom2/omie-minimum-interval.service');
const { OmieExclusionService } = require('../dist/omie-siom2/omie-exclusion.service');
const { OmieSiom2ClientService } = require('../dist/omie-siom2/omie-siom2-client.service');
const { OmieSoapBuilder } = require('../dist/omie-siom2/soap/omie-soap-builder');
const { OmieXmlSigner } = require('../dist/omie-siom2/signature/omie-xml-signer');

const ENDPOINT = 'https://www.mercado.omie.es/jsiom/webServices/SIOMServiceRouter';
const SERVICE = 'ServicioEjecucionConsultaEncolumnada';
const MAX_BYTES = 10 * 1024 * 1024;

function header(headers, name) {
  const value = Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function checkXmlResponse(response, code) {
  if (response.statusCode !== 200) throw new Error(`${code}: HTTP ${response.statusCode}`);
  const contentType = header(response.headers, 'content-type');
  if (contentType && !/\b(?:text|application)\/(?:[\w.+-]*\+)?xml\b/i.test(contentType)) {
    throw new Error(`${code}: Content-Type no XML (${contentType.slice(0, 80)})`);
  }
  return contentType;
}

function postOnce(url, agent, appId, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      agent, method: 'POST', timeout: timeoutMs,
      headers: {
        AppId: appId, 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: '',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (res) => {
      const chunks = [];
      let bytes = 0;
      res.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > MAX_BYTES) return req.destroy(new Error('Respuesta OMIE supera 10 MiB.'));
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ statusCode: res.statusCode ?? 0, headers: res.headers, rawBody: Buffer.concat(chunks) }));
    });
    req.on('timeout', () => req.destroy(new Error(`Timeout OMIE tras ${timeoutMs} ms.`)));
    req.on('error', reject);
    req.end(body);
  });
}

async function main() {
  const environment = new OmieEnvironmentService();
  const profile = environment.requireProfile();
  if (profile.environment !== 'PROD' || profile.endpoint !== ENDPOINT) throw new Error('Se requiere el perfil OMIE PROD esperado.');
  const block8100 = process.env.OMIE_SIOM2_8100_BLOCK_ENABLED;
  const onDemand8101 = process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED;
  if (!['true', 'false'].includes(block8100) || !['true', 'false'].includes(onDemand8101)) {
    throw new Error('Falta la configuración de los controles 8100/8101.');
  }
  process.env.OMIE_SIOM2_8100_BLOCK_ENABLED = 'false';
  process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED = 'false';
  let db;
  let automationPaused = false;
  try {
    db = new PrismaService();
    const [minimumSnapshot, exclusionSnapshot] = await Promise.all([
      db.omieSiom2MinimumSnapshot.findUnique({ where: { environment: 'PROD' }, select: { obtainedAt: true } }),
      db.omieSiom2ExclusionSnapshot.findUnique({ where: { environment: 'PROD' }, select: { obtainedAt: true } })
    ]);
    if (exclusionSnapshot) throw new Error('Ya existe un snapshot 8100 PROD; bootstrap finalizado.');

    const automation = await db.omieAutomationConfig.findUnique({ where: { id: 1 }, select: { active: true } });
    if (automation?.active) {
      const paused = await db.omieAutomationConfig.updateMany({
        where: { id: 1, active: true }, data: { active: false }
      });
      if (paused.count !== 1) throw new Error('No se pudo pausar la automatización OMIE.');
      automationPaused = true;
      console.log('Automatización OMIE pausada temporalmente.');
    }

    const minimum = new OmieMinimumIntervalService(db, environment);
    const exclusions = new OmieExclusionService(db, environment);
    const client = new OmieSiom2ClientService(new OmieSoapBuilder(), new OmieXmlSigner(), environment, minimum, exclusions);
    const config = client.readConfig();
    const agent = client.getAgent(config);
    if (!minimumSnapshot) {
      const payload8101 = '<MensajeEjecucionConsulta><CodConsulta v="8101"/><Parametros/></MensajeEjecucionConsulta>';
      const signed8101 = await client.createSignedSoapRequest(SERVICE, payload8101);
      console.log('8101: enviando una solicitud inicial a OMIE PROD.');
      const response8101 = await postOnce(new URL(ENDPOINT), agent, config.appId, signed8101, config.timeoutMs);
      const attempt8101 = await minimum.recordRefreshResponse(response8101);
      try {
        const contentType = checkXmlResponse(response8101, '8101');
        const count = await minimum.saveSnapshot(response8101.rawBody, undefined, contentType, undefined,
          header(response8101.headers, 'content-encoding'), attempt8101);
        console.log(`8101: aceptada; reglas=${count}, HTTP=${response8101.statusCode}.`);
      } catch (error) {
        await minimum.markRefreshAttempt(attempt8101, error);
        throw error;
      }
    } else {
      console.log('8101: snapshot PROD existente; no se repite la consulta.');
    }

    console.log('8100: solicitando una vez con el mínimo 8101 ya cargado.');
    const response8100 = await client.invokeRaw(SERVICE,
      '<MensajeEjecucionConsulta><CodConsulta v="8100"/><Parametros/></MensajeEjecucionConsulta>');
    const attempt8100 = await exclusions.recordAttempt(response8100);
    try {
      const contentType = checkXmlResponse(response8100, '8100');
      const count = await exclusions.saveSnapshot(response8100.rawBody, contentType,
        header(response8100.headers, 'content-encoding'), undefined, attempt8100);
      console.log(`8100: aceptada; franjas=${count}, HTTP=${response8100.statusCode}.`);
    } catch (error) {
      await exclusions.failAttempt(attempt8100, error);
      throw error;
    }
  } finally {
    try {
      if (automationPaused) {
        await db.omieAutomationConfig.update({ where: { id: 1 }, data: { active: true } });
        console.log('Automatización OMIE restaurada.');
      }
    } finally {
      try {
        if (db) await db.$disconnect();
      } finally {
        process.env.OMIE_SIOM2_8100_BLOCK_ENABLED = block8100;
        process.env.OMIE_SIOM2_8101_ON_DEMAND_ENABLED = onDemand8101;
      }
    }
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
