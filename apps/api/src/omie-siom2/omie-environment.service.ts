import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { join, resolve } from "node:path";

export type OmieEnvironment = "TEST" | "PROD";
const KNOWN_PROD_ENDPOINT = "https://www.mercado.omie.es/jsiom/webServices/SIOMServiceRouter";

export function profileSettings(environment: OmieEnvironment, source: NodeJS.ProcessEnv = process.env) {
  const prefix = environment === "TEST" ? "OMIE_SIOM2_TEST" : "OMIE_SIOM2";
  const endpoint = source[`${prefix}_ENDPOINT`]?.trim();
  const appId = source[`${prefix}_APPID`]?.trim();
  const agentCode = source[`${prefix}_AGENT_CODE`]?.trim();
  const p12Path = source[`${prefix}_P12_PATH`]?.trim();
  const p12Base64 = source[`${prefix}_P12_BASE64`]?.trim();
  const p12Passphrase = source[`${prefix}_P12_PASSPHRASE`];
  // Compiled and source modules retain the same position under apps/api.
  // Relative paths are anchored at the repository root, never at process.cwd().
  const repositoryRoot = join(__dirname, "../../../..");
  const dataDir = resolve(repositoryRoot, source.DATA_DIR?.trim() || "data");
  const configuredCatalog = environment === "TEST" ? source.OMIE_SIOM2_TEST_CATALOG_PATH?.trim() : source.OMIE_CATALOGO_PATH?.trim();
  const catalogPath = configuredCatalog ? resolve(repositoryRoot, configuredCatalog)
    : join(dataDir, ...(environment === "TEST" ? ["test", "omie-catalogo.json"] : ["omie-catalogo.json"]));
  const missing: string[] = [];
  if (!source.DATABASE_URL?.trim()) missing.push("DATABASE_URL");
  if (!endpoint) missing.push(`${prefix}_ENDPOINT`);
  else {
    try {
      if (new URL(endpoint).protocol !== "https:") missing.push(`${prefix}_ENDPOINT (debe ser HTTPS)`);
    } catch { missing.push(`${prefix}_ENDPOINT (URL no valida)`); }
  }
  if (!p12Path && !p12Base64) missing.push(`${prefix}_P12_PATH o ${prefix}_P12_BASE64`);
  if (!appId) missing.push(`${prefix}_APPID`);
  if (!agentCode) missing.push(`${prefix}_AGENT_CODE`);
  if (!p12Passphrase) missing.push(`${prefix}_P12_PASSPHRASE`);
  if (environment === "TEST" && endpoint) {
    try {
      const testUrl = new URL(endpoint).href;
      if (testUrl === new URL(KNOWN_PROD_ENDPOINT).href || (source.OMIE_SIOM2_ENDPOINT && testUrl === new URL(source.OMIE_SIOM2_ENDPOINT).href)) {
        missing.push("OMIE_SIOM2_TEST_ENDPOINT debe ser distinto del endpoint PROD");
      }
    } catch { /* The selected endpoint validation above reports invalid URLs. */ }
  }
  if (environment === "TEST" && source.OMIE_SIOM2_TEST_BASE_URL?.trim()) {
    try {
      const base = new URL(source.OMIE_SIOM2_TEST_BASE_URL.trim());
      if (base.protocol !== "https:" || base.pathname !== "/" || base.search || base.hash) {
        missing.push("OMIE_SIOM2_TEST_BASE_URL debe ser una base HTTPS sin ruta ni parametros");
      } else if (endpoint && new URL(endpoint).origin !== base.origin) {
        missing.push("OMIE_SIOM2_TEST_ENDPOINT debe pertenecer a OMIE_SIOM2_TEST_BASE_URL");
      }
    } catch { missing.push("OMIE_SIOM2_TEST_BASE_URL (URL no valida)"); }
  }
  if (environment === "PROD" && endpoint && source.OMIE_SIOM2_TEST_ENDPOINT) {
    try {
      if (new URL(endpoint).href === new URL(source.OMIE_SIOM2_TEST_ENDPOINT).href) missing.push("OMIE_SIOM2_ENDPOINT debe ser distinto del endpoint TEST");
    } catch { /* The selected endpoint validation above reports invalid URLs. */ }
  }
  return {
    environment, endpoint, appId, agentCode, p12Path, p12Base64, p12Passphrase, catalogPath, missing,
    rejectUnauthorized: source[`${prefix}_REJECT_UNAUTHORIZED`]?.toLowerCase() !== "false",
    dnsServers: source[`${prefix}_DNS_SERVERS`],
    timeoutMs: source[`${prefix}_TIMEOUT_MS`]
  };
}

@Injectable()
export class OmieEnvironmentService {
  private readonly source: NodeJS.ProcessEnv;
  private readonly selected: OmieEnvironment | null;
  private readonly missingSelection: string[];
  private readonly profile: ReturnType<typeof profileSettings> | null;

  constructor() {
    this.source = { ...process.env };
    const value = this.source.OMIE_ENV?.trim().toUpperCase();
    this.selected = value === "TEST" || value === "PROD" ? value : null;
    this.missingSelection = this.selected ? [] : [value ? `OMIE_ENV=${value} no es valido; usa TEST o PROD` : "OMIE_ENV (TEST o PROD)"];
    this.profile = this.selected ? profileSettings(this.selected, this.source) : null;
  }

  status() {
    return {
      active: this.selected,
      ready: Boolean(this.profile && this.profile.missing.length === 0),
      endpoint: this.profile?.endpoint ?? null,
      catalogPath: this.profile?.catalogPath ?? null,
      missing: [...this.missingSelection, ...(this.profile?.missing ?? [])]
    };
  }

  environment(): OmieEnvironment {
    if (!this.selected) throw new ServiceUnavailableException(`Conexion OMIE bloqueada: ${this.missingSelection.join(", ")}.`);
    return this.selected;
  }

  requireProfile() {
    if (!this.profile || this.profile.missing.length) {
      const missing = [...this.missingSelection, ...(this.profile?.missing ?? [])];
      throw new ServiceUnavailableException(`Conexion OMIE bloqueada: perfil ${this.selected ?? "sin entorno"} incompleto: ${missing.join(", ")}.`);
    }
    return this.profile;
  }

  catalogPath() {
    this.environment();
    return this.profile!.catalogPath;
  }

  catalogOverride(name: string) {
    return this.environment() === "TEST" ? undefined : this.source[name]?.trim() || undefined;
  }
}
