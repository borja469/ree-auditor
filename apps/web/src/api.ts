import { beginLoading, withGlobalLoading } from "./loading";

export type ReeFileType = "REGANECU" | "REGANECUQH" | "SEIE";
export type ReeVersion = "A1" | "C1" | "A2" | "C2" | "A3" | "C3" | "A4" | "C4" | "A5" | "C5";
export type ReeSettlementType = "A" | "C";
export type MedperFileType = "MEDPERQH";
export type ReeKFactorFileType = "KESTIMQH" | "KREALQH";
export type OmieTipoDocumento = "PVD" | "PHF" | "INC";
export type OmieTipoPrecio = "MD" | "MI" | "XBID";
export type OmieDownloadModulo = "Programas" | "Precios" | "Transacciones" | "REER Oficial";
export type OmieDownloadCodigo = "5302" | "5608" | "5219" | "5202" | "5603" | "4125" | "4121" | "9230";
export type OmieDownloadDocumentType = OmieTipoDocumento | OmieTipoPrecio | "TRANSACCIONES" | "REER_OFICIAL_9230";
export type OmieDownloadEstado = "PENDIENTE" | "DESCARGANDO" | "DESCARGADO" | "PROCESADO" | "SIN_DATOS" | "ERROR";
export type BillingInvoiceStatus = "IMPORTED" | "PROCESSING" | "READY" | "WARNING" | "ERROR";

export type SipsCapabilities = { admin: boolean; holder: boolean };
export type SipsConfig = { environment: "production" | "preproduction"; keyConfigured: boolean; secretConfigured: boolean; connectionStatus: string; lastConnectionTest: string | null };
export type SipsConsumption = { cups: string; dateFrom: string; dateTo: string; tariff: string; readingType: string; magnitudes: Record<"active" | "inductive" | "capacitive" | "demand", Array<number | null>>; totals: { active: number; inductive: number; capacitive: number; demandMax: number }; raw: Record<string, string> };
export type SipsStored = { cups: string; ps: { fields: Record<string, string> } | null; consumptions: SipsConsumption[]; queries: Array<{ kind: string; status: string; queriedAt: string; recordCount: number; errorCode?: string | null; message: string }> };
export type SipsHistory = { cups: string; distributor: string; tariff: string; lastQuery: string; psStatus?: string; psErrorCode?: string | null; consumptionStatus?: string; consumptionErrorCode?: string | null };
export type SipsHistoryPage = { items: SipsHistory[]; page: number; pageSize: number; total: number };

export const getSipsCapabilities = () => getJson<SipsCapabilities>("/sips/capabilities");
export const getSipsConfig = () => getJson<SipsConfig>("/sips/config");
export const saveSipsConfig = (config: { environment: string; consumerKey?: string; consumerSecret?: string }) => sendJson<SipsConfig>("/sips/config", "PUT", "Guardando configuración CNMC", REQUEST_TIMEOUT_MS, config);
export const testSipsConfig = () => sendJson<{ status: string; message: string; testedAt: string }>("/sips/config/test", "POST", "Probando conexión CNMC", REQUEST_TIMEOUT_MS * 2);
export const getSipsHistory = (page = 1) => getJson<SipsHistoryPage>(`/sips/history?page=${page}`);
export const validateSipsCups = (cups: string) => getJson<{ cups: string; valid: boolean; code?: "CUPS_FORMATO_INVALIDO" | "CUPS_CONTROL_INVALIDO" }>(`/sips/validate/${encodeURIComponent(cups)}`, true);
export const getSipsStored = (cups: string) => getJson<SipsStored>(`/sips/${encodeURIComponent(cups)}`);
export const consultSips = (cups: string) => sendJson<{ results: { ps: { status: string; count: number; errorCode?: string }; consumption: { status: string; count: number; errorCode?: string } }; data: SipsStored }>(`/sips/${encodeURIComponent(cups)}/consult`, "POST", "Consultando SIPS", REQUEST_TIMEOUT_MS * 3);

export type AnnualReportMetricKind = "energy" | "currency" | "price" | "text";
export type AnnualReportMetricRow = {
  key: string;
  label: string;
  kind: AnnualReportMetricKind;
  months: Array<number | string | null>;
  total: number | string | null;
  editable?: {
    type: "OS" | "OM" | "REMIT";
  };
};
export type AnnualReportTable = {
  key: "peninsula" | "seie";
  title: string;
  missingMonths: Array<{
    month: number;
    label: string;
    missing: string[];
  }>;
  rows: AnnualReportMetricRow[];
};
export type AnnualReportResponse = {
  year: number;
  availableYears: number[];
  months: string[];
  missingMonths: Array<{
    month: number;
    label: string;
    missing: string[];
  }>;
  rows: AnnualReportMetricRow[];
  tables?: AnnualReportTable[];
};

export type ReeFile = {
  id: string;
  fileName: string;
  containerFileName?: string | null;
  fileHash: string;
  tipoArchivo: ReeFileType;
  version: ReeVersion;
  settlementCode?: ReeVersion;
  settlementType: ReeSettlementType;
  settlementNumber: number;
  fechaLiquidacion: string;
  sujetoEic: string;
  encoding: string;
  delimiter: string;
  status: "IMPORTED" | "FAILED" | "DUPLICATED";
  errorMessage?: string | null;
  importedAt: string;
  totalRecords: number;
  validRecords: number;
  invalidRecords: number;
  duplicatedRecords: number;
};

export type ImportResponse = {
  summary: {
    uploadedFiles: number;
    sourceFiles: number;
    importedFiles: number;
    failedFiles: number;
    duplicatedFiles: number;
    recordsImported: number;
    validRecords: number;
    invalidRecords: number;
    duplicatedRecords: number;
  };
  results: Array<{
    fileName: string;
    status: "IMPORTED" | "FAILED" | "DUPLICATE";
    file?: ReeFile;
    recordsImported: number;
    validRecords: number;
    invalidRecords: number;
    duplicatedRecords: number;
    errors: Array<{
      sourceFileName: string;
      lineNumber: number;
      message: string;
    }>;
  }>;
  files: ReeFile[];
};

export type MedperFile = {
  id: string;
  fileName: string;
  containerFileName?: string | null;
  fileHash: string;
  tipoArchivo: MedperFileType;
  version: string;
  fechaInicio: string;
  fechaFin: string;
  sujetoEic: string;
  encoding: string;
  delimiter: string;
  status: "IMPORTED" | "FAILED" | "DUPLICATED";
  errorMessage?: string | null;
  importedAt: string;
  totalRecords: number;
  validRecords: number;
  invalidRecords: number;
  duplicatedRecords: number;
};

export type MedperImportResponse = Omit<ImportResponse, "results" | "files"> & {
  results: Array<{
    fileName: string;
    status: "IMPORTED" | "FAILED" | "DUPLICATE";
    file?: MedperFile;
    recordsImported: number;
    validRecords: number;
    invalidRecords: number;
    duplicatedRecords: number;
    errors: Array<{
      sourceFileName: string;
      lineNumber: number;
      message: string;
    }>;
  }>;
  files: MedperFile[];
};

export type ReeLossesImportResponse = Omit<ImportResponse, "files"> & {
  results: Array<{
    id?: string;
    fileName: string;
    status: "IMPORTED" | "FAILED";
    tipoArchivo?: ReeKFactorFileType | null;
    version?: ReeVersion | null;
    settlementCode?: ReeVersion | null;
    settlementType?: ReeSettlementType | null;
    settlementNumber?: number | null;
    fechaInicio?: string | null;
    fechaFin?: string | null;
    importedAt?: string;
    recordsImported: number;
    validRecords: number;
    invalidRecords: number;
    duplicatedRecords: number;
    errors: Array<{
      sourceFileName: string;
      lineNumber: number;
      message: string;
    }>;
  }>;
};

export type ReeLossesImportFile = {
  id: string;
  fileName: string;
  containerFileName?: string | null;
  fileHash?: string | null;
  tipoArchivo: ReeKFactorFileType | null;
  version: ReeVersion | null;
  settlementCode?: ReeVersion | null;
  settlementType?: ReeSettlementType | null;
  settlementNumber?: number | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  status: "IMPORTED" | "FAILED" | "DUPLICATED";
  errorMessage?: string | null;
  importedAt: string;
  totalRecords: number;
  validRecords: number;
  invalidRecords: number;
  duplicatedRecords: number;
};

export type ReeDownloadCenterSummaryRow = {
  month: string;
  module: "REGANECU" | "MEDPER" | "K REE" | "SEIE";
  status: "correct" | "error" | "pending" | "incomplete" | "duplicated" | "warning";
  label: string | null;
  loads: number;
  records: number;
  latestLoad: string | null;
};

export type ReeLqDownloadResult = {
  source: "REE_ESIOS";
  service: "ServicioLQ";
  family: "liquicomun" | "liqui-empresa";
  settlementCode: ReeVersion;
  settlementType: ReeSettlementType;
  settlementNumber: number;
  settlementLabel: "Avance" | "Cierre";
  month: string;
  requestedPublicationDate: string;
  owner: string | null;
  selectedMessage: {
    code: string;
    messageId: string;
    version: number | null;
    status: string | null;
    messageType: string | null;
    owner: string | null;
    applicationStart: string | null;
    applicationEnd: string | null;
    messageDate: string | null;
    applicationDate: string | null;
    filename: string | null;
  };
  downloaded: {
    code: string;
    messageId: string;
    messageVersion: number | null;
    zipName: string;
    payloadBytes: number;
    sha256: string;
    totalFiles: number;
  };
  selectedFiles: Array<{
    name: string;
    hash: string;
    size: number;
    status: "IMPORTED" | "SKIPPED" | "FAILED";
    reason?: string;
    validRecords?: number;
  }>;
  importResponse: unknown;
};

export type ReeLqSyncRangeResult = {
  source: "REE_ESIOS";
  service: "ServicioLQ";
  from: string;
  to: string;
  count: number;
  results: Array<
    | ReeLqDownloadResult
    | {
        source: "REE_ESIOS";
        service: "ServicioLQ";
        requestedPublicationDate: string;
        status: "FAILED" | "SKIPPED";
        errorMessage: string;
      }
  >;
};

export type ReeLqSettlement = ReeVersion;
export type ReeLqSettlementFilter = "ALL" | "ADVANCES" | "CLOSURES" | ReeLqSettlement;
export type ReeLqMessageSummary = {
  code: string;
  messageId: string;
  messageType: string | null;
  owner: string | null;
  publicationDate: string | null;
  messageDate: string | null;
  downloadedAt?: string | null;
  fileVersion: number;
};
export type ReeLqMonthlyMatrixCell = {
  month: string;
  settlement: ReeLqSettlement;
  settlementCode?: ReeLqSettlement;
  settlementType?: ReeSettlementType;
  settlementNumber?: number;
  settlementLabel?: "Avance" | "Cierre";
  liquicomun: ReeLqMessageSummary | null;
  liquiEmpresa: ReeLqMessageSummary | null;
};
export type ReeLqMonthlyMatrixResponse = {
  source: "REE_ESIOS";
  service: "ServicioLQ";
  from: string;
  to: string;
  owner: string;
  months: string[];
  settlements: ReeLqSettlement[];
  cells: ReeLqMonthlyMatrixCell[];
};
export type ReeLqMonthlyPairDownloadBlob = {
  blob: Blob;
  fileName: string;
};

export type ReeLqAutomationConfig = {
  active: boolean;
  scheduleTime: string;
  daysBack: number;
  owner: string;
  syncLiquiEmpresa: boolean;
  syncLiquicomun: boolean;
  lastRunKey: string | null;
  lastRunAt: string | null;
  lastRunAtUtc: string | null;
};

export type ReeLqAutomationRunResponse = {
  id: string;
  trigger: "manual" | "scheduled";
  status: "SUCCESS" | "ERROR";
  startedAt: string;
  finishedAt: string;
  executionTimeMs: number;
  publicationFrom: string;
  publicationTo: string;
  daysBack: number;
  owner: string;
  syncLiquiEmpresa: boolean;
  syncLiquicomun: boolean;
  totalPublications: number;
  importedFiles: number;
  skippedFiles: number;
  failedItems: number;
  errorMessage: string | null;
  results: Array<{
    family: "liquicomun" | "liqui-empresa";
    settlementCode: ReeVersion;
    settlementType: ReeSettlementType;
    settlementNumber: number;
    settlementLabel: "Avance" | "Cierre";
    month: string;
    requestedPublicationDate: string;
    messageId: string;
    code: string;
    messageDate: string | null;
    totalFiles: number;
    selectedFiles: number;
    importedFiles: number;
    skippedFiles: number;
    failedFiles: number;
  }>;
};

export type ReeLqAutomationRunHistoryRow = Omit<ReeLqAutomationRunResponse, "finishedAt" | "executionTimeMs" | "results"> & {
  finishedAt: string | null;
  executionTimeMs: number | null;
  settlements?: ReeVersion[];
};

export type ImportHistoryKind = "reganecu" | "medper";
export type ImportHistoryIssue = {
  sourceFileName: string;
  lineNumber: number;
  message: string;
  rawLine?: string | null;
};
export type ImportHistoryRecordCounts = {
  total: number;
  reganecu: number;
  reganecuQh: number;
  medperup: number;
  medperqh: number;
};
export type ImportHistoryPreviewRow = Record<string, string | number | boolean | null | undefined>;
export type ImportHistoryDetail = {
  kind: ImportHistoryKind;
  file: ReeFile | MedperFile;
  recordCounts: ImportHistoryRecordCounts;
  errors: ImportHistoryIssue[];
  preview: ImportHistoryPreviewRow[];
};
export type ImportHistoryLogs = {
  kind: ImportHistoryKind;
  file: ReeFile | MedperFile;
  recordCounts: ImportHistoryRecordCounts;
  errors: ImportHistoryIssue[];
  lines: string[];
  text: string;
};
export type DeleteImportFileResponse = {
  kind: ImportHistoryKind;
  deletedFileId: string;
  deletedFileName: string;
  deletedRecords: number;
};

export type BillingInvoiceRow = {
  id: string;
  gisceInvoiceId: number;
  invoiceNumber: string | null;
  cups: string;
  polissaNumber: string | null;
  invoiceDate: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  tariffCode: string | null;
  priceListId?: number | null;
  priceListName?: string | null;
  documentType?: "INVOICE" | "CREDIT_NOTE";
  economicSign?: number;
  processingStatus: BillingInvoiceStatus;
  processingMessage: string | null;
  billedEnergyKwh?: number | null;
  expectedIntervals: number;
  f1Intervals: number;
  f5dIntervals: number;
  p1Intervals: number;
  p5dIntervals: number;
  profiledIntervals: number;
  missingIntervals: number;
  f1Pct: number;
  f5dPct: number;
  p1Pct: number;
  p5dPct: number;
  profilePct: number;
  realCoveragePct: number;
  issueCount: number;
  curveIssueCount?: number;
  costIssueCount?: number;
  marginIssueCount?: number;
  totalIssueCount?: number;
  pfTotalKwh?: number | null;
  bcTotalKwh?: number | null;
  curveSummaryText?: string | null;
  costRunId?: string | null;
  costStatus?: string | null;
  totalCostEur?: number | null;
  associatedRevenueEur?: number | null;
  associatedCostEur?: number | null;
  marginEur?: number | null;
  marginEurMwh?: number | null;
  marginStatus?: "READY" | "WARNING" | "NOT_AVAILABLE" | null;
  marginCalculatedAt?: string | null;
  globalStatus?: string | null;
  energyByPeriod: Record<string, number>;
};

export type BillingInvoicesResponse = {
  total: number;
  page: number;
  pageSize: number;
  hasNext: boolean;
  summary: {
    invoices: number;
    ready: number;
    withF1: number;
    withF5d: number;
    withP1: number;
    withP5d: number;
    withProfile: number;
    withIssues: number;
  };
  rows: BillingInvoiceRow[];
};

export type BillingOperationalBalanceUnit = "COUNT" | "EUR" | "EUR_MWH" | "KWH" | "PERCENT";
export type BillingOperationalBalanceCell = {
  value: number | null;
  invoiceCount: number;
  calculatedInvoiceCount: number;
  missingInvoiceCount: number;
  warningInvoiceCount: number;
};
export type BillingOperationalBalanceRow = {
  key: string;
  label: string;
  unit: BillingOperationalBalanceUnit;
  level: number;
  months: BillingOperationalBalanceCell[];
  total: BillingOperationalBalanceCell;
  children?: BillingOperationalBalanceRow[];
};
export type BillingOperationalBalanceResponse = {
  year: number;
  availableYears: number[];
  months: string[];
  rows: BillingOperationalBalanceRow[];
  calculationVersion?: string;
  calculatedAt?: string | null;
  fromCache?: boolean;
  filters?: { cups: string; tariff: string; invoicingMode: string };
};

export type BillingImportBatch = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  executionTimeMs: number | null;
  invoiceDateFrom: string;
  invoiceDateTo: string;
  giscePages: number;
  totalFound: number;
  processedCount: number;
  createdCount: number;
  updatedCount: number;
  unchangedCount: number;
  errorCount: number;
  status: string;
  message: string | null;
};

export type BillingJobStatus = "QUEUED" | "RUNNING" | "SUCCESS" | "ERROR" | "CANCELLED";
export type BillingJobType = "IMPORT_INVOICES" | "PROCESS_PENDING" | "CALCULATE_MARGINS" | "CALCULATE_COSTS_AND_MARGINS" | "FULL_RECALCULATION";
export type BillingJob = {
  id: string;
  type: BillingJobType;
  status: BillingJobStatus;
  requestedBy: string | null;
  params: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  totalItems: number;
  processedItems: number;
  successCount: number;
  warningCount: number;
  errorCount: number;
  currentItem: string | null;
  message: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BillingDeleteInvoicesResponse = {
  invoiceDateFrom: string;
  invoiceDateTo: string;
  deletedInvoices: number;
  deletedLines: number;
  deletedF1Raw: number;
  deletedF5dRaw: number;
  deletedP1Raw: number;
  deletedP5dRaw: number;
  deletedCurveRows: number;
};

export type BillingInvoiceDetail = BillingInvoiceRow & {
  compatibleInvoicingModes: Array<{ id: number; name: string }>;
  lines: Array<{
    id: string;
    accountId: number | null;
    accountName: string | null;
    lineName: string | null;
    quantity: number | null;
    priceUnit: number | null;
    priceSubtotal: number | null;
  }>;
  curveSummary: {
    expectedIntervals: number;
    f1Intervals: number;
    f5dIntervals: number;
    p1Intervals: number;
    p5dIntervals: number;
    profiledIntervals: number;
    missingIntervals: number;
    realCoveragePct: number;
    profilePct: number;
    pfTotalKwh: number;
    bcTotalKwh: number | null;
  };
  reconciliation: Array<{ period: string; invoiceKwh: number; curveKwh: number; differenceKwh: number; differencePct: number | null }>;
  issues: Array<{ code?: string; datetime?: string | null; period?: string | null; detail?: Record<string, unknown> }>;
};

export type BillingInvoiceCurveResponse = {
  total: number;
  page: number;
  pageSize: number;
  items: Array<{
    id: string;
    datetime: string;
    tariffPeriod: string;
    consumptionMeterKwh: number | null;
    consumptionSource: string;
    sourceRawId: string | null;
    sourceResolutionMinutes: number | null;
    profileType: string | null;
    profileVersionId: string | null;
    profileRowId: string | null;
    lossVersion: string | null;
    lossSourceId: string | null;
    lossPercentage: number | null;
    consumptionPfKwh: number | null;
    consumptionBcKwh: number | null;
  }>;
};

export type BillingCostRun = {
  id: string;
  invoiceId: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "WARNING" | "ERROR";
  startedAt: string;
  completedAt: string | null;
  calculationVersion: string;
  totalOmieEur: number | null;
  totalLiquidationsEur: number | null;
  totalRegulatedEur: number | null;
  totalConfiguredEur?: number | null;
  totalTollsChargesEur?: number | null;
  totalTollsChargesPowerEur?: number | null;
  totalDerivedEur?: number | null;
  totalCostEur: number | null;
  intervalsCount: number;
  okIntervalsCount: number;
  warningIntervalsCount: number;
  errorIntervalsCount: number;
  incidentsCount: number;
  message: string | null;
};

export type BillingCostComponentCode = "OMIE_MD" | "CAD" | "PC3" | "BS3" | "RAD3" | "RETH" | "PC3_CONFIG" | "EFIH" | "TOLLS_CHARGES_ENERGY" | "TOLLS_CHARGES_POWER" | "BONO_SOCIAL" | "OTROS" | "IMU";
export type BillingCostComponent = {
  componentCode: BillingCostComponentCode;
  energyBasis: "BC" | "PF" | "ECONOMIC_AMOUNT" | "CONTRACTED_POWER";
  energyKwh: number | null;
  energyMwh: number | null;
  priceEurMwh: number | null;
  baseAmountEur: number | null;
  percentage: number | null;
  costEur: number | null;
  sourceTable: string | null;
  sourceRowId: string | null;
  sourceVersion: ReeVersion | null;
  regulatedPriceVersionId: string | null;
  regulatedPriceVersionName: string | null;
  sourceValidFrom: string | null;
  sourceValidTo: string | null;
  sourceTariffCode: string | null;
  sourceTariffPeriod: string | null;
  sourceResolutionMinutes: number | null;
  status: "OK" | "WARNING" | "ERROR";
  incidentCode: string | null;
};

export type BillingCostsResponse = {
  status: "NOT_CALCULATED" | "COSTS_READY" | "PENDING" | "PROCESSING" | "COMPLETED" | "WARNING" | "ERROR";
  latestRun: BillingCostRun | null;
  componentSummary: Array<{
    componentCode: BillingCostComponentCode;
    nature: "ENERGY" | "POWER";
    calculationBasis: "BC" | "PF" | "ECONOMIC_AMOUNT" | "CONTRACTED_POWER" | null;
    costEur: number;
    weightedPriceEurMwh: number | null;
    intervals: number;
    incidents: number;
    versions: string[];
  }>;
  totals: {
    omieEur: number | null;
    liquidationsEur: number | null;
    regulatedEur: number | null;
    configuredEnergyEur?: number | null;
    tollsChargesEur?: number | null;
    tollsChargesPowerEur?: number | null;
    derivedEur?: number | null;
    totalCostEur: number | null;
  } | null;
  powerDetails?: Array<{
    componentCode: "TOLLS_CHARGES_POWER";
    calculationBasis: "CONTRACTED_POWER";
    tariffCode: string | null;
    tariffPeriod: string | null;
    contractedPowerKw: number | null;
    startDate: string;
    endDate: string;
    billedDays: number;
    yearDays: number | null;
    annualPriceEurKwYear: number | null;
    costEur: number | null;
    sourceTable: string | null;
    sourceRowId: string | null;
    regulatedPriceVersionId: string | null;
    regulatedPriceVersionName: string | null;
    sourceValidFrom: string | null;
    sourceValidTo: string | null;
    status: "OK" | "WARNING" | "ERROR";
    incidentCode: string | null;
  }>;
  liquidationVersions: Array<{ componentCode: BillingCostComponentCode; versions: string[] }>;
};

export type BillingCostIntervalsResponse = {
  total: number;
  page: number;
  pageSize: number;
  run?: BillingCostRun;
  items: Array<{
    id: string;
    datetime: string;
    tariffPeriod: string;
    bcKwh: number | null;
    pfKwh: number | null;
    liquidationsCostEur: number | null;
    regulatedCostEur: number | null;
    configuredCostEur?: number | null;
    tollsChargesCostEur?: number | null;
    derivedCostEur?: number | null;
    totalCostEur: number | null;
    status: "OK" | "WARNING" | "ERROR";
    incidentCodes: string[];
    components: BillingCostComponent[];
  }>;
};

export type IndexedPriceHistoryComponent = {
  componentCode: BillingCostComponentCode;
  label: string;
  priceEurMwh: number | null;
  percentage: number | null;
  costEur: number | null;
  status: "OK" | "WARNING" | "ERROR";
  incidentCode: string | null;
};

export type IndexedPriceHistoryHourDetail = {
  date: string;
  hour: number;
  period: string;
  totalEurMwh: number;
  initialProfile: number | null;
  weightedProduct: number | null;
  incidents: string[];
  components: IndexedPriceHistoryComponent[];
};

export type IndexedPriceHistoryResponse = {
  dateFrom: string;
  dateTo: string;
  calculationVersion?: string;
  calculatedAt?: string | null;
  fromCache?: boolean;
  componentCodes: BillingCostComponentCode[];
  tariffs: Array<{
    tariffCode: string;
    periods: string[];
    rows: Array<{
      month: string;
      values: Record<string, { priceEurMwh: number | null; hours: number; incidents: string[] }>;
    }>;
    details: Record<string, IndexedPriceHistoryHourDetail[]>;
  }>;
};

export type RegulatedPriceCode = "RETH" | "EFIH" | "PC3" | "TOLLS_CHARGES" | "BONO_SOCIAL" | "OTROS" | "IMU";
export type RegulatedPeriodPriceRow = {
  tariffCode: string;
  p1EurMwh: number | null;
  p2EurMwh: number | null;
  p3EurMwh: number | null;
  p4EurMwh: number | null;
  p5EurMwh: number | null;
  p6EurMwh: number | null;
  energyBasis?: string;
  unit?: string;
};
export type RegulatedTollsChargesRow = {
  tariffCode: string;
  powerP1EurKwYear: number | null;
  powerP2EurKwYear: number | null;
  powerP3EurKwYear: number | null;
  powerP4EurKwYear: number | null;
  powerP5EurKwYear: number | null;
  powerP6EurKwYear: number | null;
  energyP1EurMwh: number | null;
  energyP2EurMwh: number | null;
  energyP3EurMwh: number | null;
  energyP4EurMwh: number | null;
  energyP5EurMwh: number | null;
  energyP6EurMwh: number | null;
  energyBasis?: string;
  energyUnit?: string;
  powerBasis?: string;
  powerUnit?: string;
};
export type RegulatedPriceVersion = {
  id: string;
  code: RegulatedPriceCode;
  name: string;
  validFrom: string;
  validTo: string | null;
  notes: string | null;
  status: "CURRENT" | "FUTURE" | "FINISHED";
  createdAt: string;
  updatedAt: string;
  reth: { priceEurMwh: number; energyBasis: string; unit: string } | null;
  efih: { priceEurMwh: number; energyBasis: string; unit: string } | null;
  socialBonus: { priceEurMwh: number | null; energyBasis: string; unit: string } | null;
  other: { priceEurMwh: number | null; energyBasis: string; unit: string } | null;
  imu: { percentage: number | null; basis: string; unit: string } | null;
  pc3: RegulatedPeriodPriceRow[];
  tollsCharges: RegulatedTollsChargesRow[];
};
export type RegulatedPriceVersionInput = {
  code: RegulatedPriceCode;
  name: string;
  validFrom: string;
  validTo?: string | null;
  notes?: string | null;
  reth?: { priceEurMwh: number | null };
  efih?: { priceEurMwh: number | null };
  socialBonus?: { priceEurMwh: number | null };
  other?: { priceEurMwh: number | null };
  imu?: { percentage: number | null };
  pc3?: RegulatedPeriodPriceRow[];
  tollsCharges?: RegulatedTollsChargesRow[];
};

export type BillingGisceConfig = {
  baseUrl: string;
  username: string | null;
  passwordConfigured: boolean;
  timeoutMs: number;
  invoiceDateField: string;
  invoiceStartField: string;
  invoiceEndField: string;
  updatedAt: string | null;
  authSource: "database" | "environment" | "fallback_token" | "missing";
};

export type BillingGisceConfigInput = {
  baseUrl?: string | null;
  username?: string | null;
  password?: string | null;
  timeoutMs?: number | null;
  invoiceDateField?: string | null;
  invoiceStartField?: string | null;
  invoiceEndField?: string | null;
};

export type BillingGisceConnectionTest = {
  tokenEndpoint: {
    ok: boolean;
    httpStatus: number | null;
    tokenReceived: boolean;
    errorType?: string;
    message?: string;
  };
  fieldsGet?: {
    ok: boolean;
    fieldNames: string[];
    confirmedFields: Record<string, boolean>;
    errorType?: string;
    message?: string;
  };
};

export type OmieProgramaPeriodo = {
  fecha: string;
  periodo: number;
  descripcionPeriodo: string;
  clave: string;
  energiaMWh: number;
};

export type OmieProgramaResponse = {
  fecha: string;
  tipoPrograma: OmieTipoDocumento;
  sesion: string | null;
  uOfertante: string;
  resolucion: "PT15M";
  totalEnergiaMWh: number;
  ultimaDescarga: string | null;
  periodos: OmieProgramaPeriodo[];
};

export type OmieProgramaSyncResponse = {
  message?: string;
  download: OmieDownloadControlRow;
  programa: OmieProgramaResponse;
};

export type OmieProgramaEvolucionPeriodo = OmieProgramaPeriodo & {
  pvd: number | null;
  sesiones: Record<string, number | null>;
  diferencias: Record<string, number | null>;
};

export type OmieProgramaEvolucionResponse = {
  fecha: string;
  resolucion: "PT15M";
  uOfertante: string;
  pvd: OmieProgramaResponse | null;
  phf: OmieProgramaResponse[];
  sesiones?: OmieProgramaResponse[];
  diferencias?: Array<{
    desde: string;
    hasta: string;
    periodos: Array<{
      periodo: number;
      energiaDesde: number | null;
      energiaHasta: number | null;
      diferencia: number | null;
    }>;
  }>;
  periodos: OmieProgramaEvolucionPeriodo[];
};

export type OmieDownloadControlRow = {
  id: string;
  origen: "programas" | "precios" | "transacciones" | "reer-oficial";
  modulo: OmieDownloadModulo;
  consulta: string;
  codigoOmie: OmieDownloadCodigo;
  descripcion: string;
  tipoDocumento: OmieDownloadDocumentType;
  fechaPrograma: string;
  fechaHasta: string | null;
  sesion: string | null;
  version: number | null;
  uOfertante: string | null;
  fechaDescarga: string | null;
  estado: OmieDownloadEstado;
  registros: number;
  hashContenido: string | null;
  nombreFichero: string | null;
  mensajeError: string | null;
  parametrosUtilizados: Record<string, string | number | null>;
  tiempoEjecucionMs: number | null;
  rawXmlDisponible: boolean;
  rawJsonDisponible: boolean;
  logDisponible: boolean;
  createdAt: string;
  updatedAt: string;
};

export type OmieDownloadControlFilters = {
  fechaDesde?: string;
  fechaHasta?: string;
  modulo?: OmieDownloadModulo | "";
  codigoOmie?: OmieDownloadCodigo | "";
  tipoDocumento?: OmieDownloadDocumentType | "";
  estado?: OmieDownloadEstado | "";
  sesion?: string;
};

export type OmieDownloadDetail = OmieDownloadControlRow & {
  rawXml: string | null;
  rawJson: OmieTransactionJsonValue | null;
  log: string[];
};

export type OmieDownloadExecuteRequest = {
  codigoOmie: OmieDownloadCodigo;
  fecha?: string;
  fechaDesde?: string;
  fechaHasta?: string;
  sesion?: string;
  version?: number;
  agente?: string;
  uOfertante?: "STROC01" | "STRRE01";
};

export type OmieDownloadExecuteResponse = {
  message: string;
  download: OmieDownloadDetail;
  result: unknown;
};

export type OmieDailyBulkDownloadItem = {
  codigoOmie: OmieDownloadCodigo;
  modulo: OmieDownloadModulo;
  consulta: string;
  sesion: string | null;
  uOfertante: "STROC01" | "STRRE01" | null;
  estado: "PROCESADO" | "PENDIENTE" | "SIN_DATOS" | "ERROR" | "OMITIDO" | "BLOQUEADA" | "APLAZADA" | "ESPERANDO_PUBLICACION";
  registros: number;
  mensaje: string;
  downloadId: string | null;
};

export type OmieDailyBulkDownloadResponse = {
  fecha: string;
  force: boolean;
  totalConsultas: number;
  totalConsultasEjecutadas: number;
  procesadas: number;
  sinDatos: number;
  errores: number;
  omitidas: number;
  bloqueadas: number;
  aplazadas: number;
  tiempoTotalMs: number;
  resultados: OmieDailyBulkDownloadItem[];
};

export type OmieBatchJob = {
  id: string;
  environment: "TEST" | "PROD";
  kind: "DAY" | "AUTOMATION";
  request: { fecha: string; force: boolean; skipProcessed?: boolean; alwaysDownloadCodes?: OmieDownloadCodigo[]; pendingDeliveryCodes?: Array<"4121" | "4125" | "5219"> } | { session: string; daysBack: number; dates: string[]; skipProcessed?: boolean; alwaysDownloadCodes?: OmieDownloadCodigo[]; pendingDeliveryCodes?: Array<"4121" | "4125" | "5219"> };
  status: "PENDING" | "RUNNING" | "COMPLETED" | "COMPLETED_WITH_ERRORS" | "INTERRUPTED";
  total: number;
  completed: number;
  current: string | null;
  results: Array<{ fecha: string; item: OmieDailyBulkDownloadItem }>;
  summary: OmieDailyBulkDownloadResponse | OmieAutomationRunResponse | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type OmieBatchJobListItem = Omit<OmieBatchJob, "request" | "results" | "summary">;

export type OmiePublicationRule = { code: OmieDownloadCodigo; session: string | null; dayOffset: number; time: string };

export type OmieAutomationConfig = {
  publicationRules: OmiePublicationRule[];
  active: boolean;
  skipProcessed: boolean;
  alwaysDownloadCodes: OmieDownloadCodigo[];
  pendingDeliveryCodes: Array<"4121" | "4125" | "5219">;
  daysBack: number;
  sessions: [string, string, string];
  lastRunKey: string | null;
  lastRunAt: string | null;
  lastRunAtUtc?: string | null;
};

export type OmieEnvironmentStatus = {
  active: "TEST" | "PROD" | null;
  ready: boolean;
  endpoint: string | null;
  catalogPath: string | null;
  missing: string[];
};

export type OmieAutomationRunResponse = {
  session: string;
  startedAt: string;
  finishedAt: string;
  force: true;
  daysBack: number;
  dates: string[];
  totalConsultas: number;
  totalConsultasEjecutadas: number;
  procesadas: number;
  sinDatos: number;
  errores: number;
  omitidas: number;
  bloqueadas: number;
  aplazadas: number;
  tiempoTotalMs: number;
  resultados: OmieDailyBulkDownloadResponse[];
};

export type OmiePrecioPeriodo = {
  fecha: string;
  periodo: number;
  clave: string;
  precioMd: number | null;
  precioMi1: number | null;
  precioMi2: number | null;
  precioMi3: number | null;
  precioXbid: number | null;
};

export type OmiePrecioEstadistica = {
  min: number | null;
  max: number | null;
  media: number | null;
  registros: number;
};

export type OmiePreciosResponse = {
  fecha: string;
  resolucion: "PT15M";
  ultimaDescarga: string | null;
  periodos: OmiePrecioPeriodo[];
  estadisticas: Record<"precioMd" | "precioMi1" | "precioMi2" | "precioMi3" | "precioXbid", OmiePrecioEstadistica>;
};

export type XbidTransactionValue = {
  precioXbid: number | null;
  volXbid: number | null;
  pciIda3Xbid: number | null;
  volBrutoMWh: number;
  importeEur: number;
  compraEur: number;
  ventaEur: number;
  operacionesMixtas: boolean;
};

export type OmieAnalisisMensualPeriodo = {
  fecha: string;
  periodo: number;
  clave: string;
  precioMd: number | null;
  precioIda1: number | null;
  precioIda2: number | null;
  precioIda3: number | null;
  precioXbid: number | null;
  programaMd: number | null;
  programaVentaMd: number | null;
  programaVentaIda1: number | null;
  programaVentaIda2: number | null;
  programaVentaIda3: number | null;
  volVentaIda1: number | null;
  volVentaIda2: number | null;
  volVentaIda3: number | null;
  programaIda1: number | null;
  programaIda2: number | null;
  programaIda3: number | null;
  volIda1: number | null;
  volIda2: number | null;
  volIda3: number | null;
  volXbid: number | null;
  volVentaXbid: number | null;
  precioVentaXbid: number | null;
  xbidDetalle: XbidTransactionValue | null;
  xbidVentaDetalle: XbidTransactionValue | null;
  profitIda1: number | null;
  profitIda2: number | null;
  profitIda3: number | null;
  profitXbidEurMWh: number | null;
  profitXbid: number | null;
  sumaProfit: number | null;
  pciMdIda1: number | null;
  pciIda1Ida2: number | null;
  pciIda2Ida3: number | null;
  pciIda3Xbid: number | null;
  profitMdIda1: number | null;
  profitIda1Ida2: number | null;
  profitIda2Ida3: number | null;
  profitIda3XbidEurMWh: number | null;
  profitIda3Xbid: number | null;
  profitTotal: number | null;
};

export type OmieAnalisisMensualResponse = {
  mes: string;
  year: number;
  month: number;
  fechaDesde: string;
  fechaHasta: string;
  resolucion: "PT15M";
  totalFilas: number;
  kpis: {
    sumaProfit: number | null;
    volumenTotal: number | null;
    profitTotal: number | null;
    pciTotal: number | null;
    energiaTotal: number | null;
    profitMedioEurMWh: number | null;
  };
  periodos: OmieAnalisisMensualPeriodo[];
};

export type OmieComprobacionLiquidacionMercado = "MD" | "IDA1" | "IDA2" | "IDA3" | "XBID" | "TOTAL";
export type OmieReerEstado = "SIN_DATOS_REER" | "CONCILIADO_OFICIAL" | "DIFERENCIA_OFICIAL";

export type OmieComprobacionLiquidacionResumen = {
  mercado: OmieComprobacionLiquidacionMercado;
  energiaMWh: number | null;
  importeEur: number | null;
};

export type OmieComprobacionLiquidacionHoraria = {
  fecha: string;
  fechaIso: string;
  hora: number;
  mdMWh: number | null;
  pmd: number | null;
  costeMd: number | null;
  ida1MWh: number | null;
  pida1: number | null;
  costeIda1: number | null;
  ida2MWh: number | null;
  pida2: number | null;
  costeIda2: number | null;
  ida3MWh: number | null;
  pida3: number | null;
  costeIda3: number | null;
  xbidMWh: number | null;
  pxbid: number | null;
  costeXbid: number | null;
};

export type OmieComprobacionReerPeriodo = {
  periodo: number;
  periodoEtiqueta: string;
  energiaNetaAgente: number | null;
  energiaReerCalculada: number | null;
  energiaReerOficial: number | null;
  precioXml: number | null;
  importeOficial: number | null;
  estado: OmieReerEstado;
};

export type OmieComprobacionReerDiario = {
  estadoReer: OmieReerEstado;
  reerOficial: number | null;
  reerAplicado: number | null;
  energiaReerCalculada: number | null;
  energiaReerOficial: number | null;
  diferenciaEnergia: number | null;
  diferenciaImporte: number | null;
  toleranciaPeriodoEur: number;
  toleranciaDiaEur: number;
  fuenteOficial: string | null;
  origenResultado: "Liquidacion oficial SIOM2 (9230)" | "Sin datos REER";
  versionUtilizada: number | null;
  fechaPublicacion: string | null;
  fechaDescarga: string | null;
  tooltip: string;
  limitacionExclusiones: string;
  periodos: OmieComprobacionReerPeriodo[];
};

export type OmieLiquidacionConceptoAdicional = {
  codigo: string;
  descripcion: string;
  importePrevisto: number | null;
  importeOficial: number | null;
  importeAplicado: number | null;
  estado: OmieReerEstado;
  fuenteOficial: string | null;
};

export type OmieComprobacionLiquidacionDiaria = {
  fecha: string;
  fechaIso: string;
  dia: string;
  energiaMd: number | null;
  costeMd: number | null;
  energiaIda1: number | null;
  costeIda1: number | null;
  energiaIda2: number | null;
  costeIda2: number | null;
  energiaIda3: number | null;
  costeIda3: number | null;
  energiaXbid: number | null;
  costeXbid: number | null;
  costeTotalOmie: number | null;
  compraMercados: number | null;
  ventaMercados: number | null;
  resultadoStrre01MdEur: number | null;
  conceptosCompra: number | null;
  conceptosVenta: number | null;
  detalleConceptosCompra: OmieLiquidacionConceptoAdicional[];
  detalleConceptosVenta: OmieLiquidacionConceptoAdicional[];
  compraBaseImponible: number | null;
  ventaBaseImponible: number | null;
  ivaCompra: number | null;
  ivaVenta: number | null;
  compraFactura: number | null;
  ventaFactura: number | null;
  netoFactura: number | null;
  netoBaseImponible: number | null;
  netoAnalitico: number | null;
  reer: OmieComprobacionReerDiario;
  compraTotalConciliada: number | null;
  facturaCompra: number | null;
  facturaVenta: number | null;
  horas: OmieComprobacionLiquidacionHoraria[];
};

export type OmieComprobacionCuadre = {
  calculado: number | null;
  liquidado: number | null;
  diferencia: number | null;
  estado: "ok" | "warning" | "danger" | "pending";
};

export type OmieComprobacionLiquidacionesResponse = {
  mes: string;
  year: number;
  month: number;
  fechaDesde: string;
  fechaHasta: string;
  resolucion: "PT15M";
  resumenMensual: OmieComprobacionLiquidacionResumen[];
  detalleDiario: OmieComprobacionLiquidacionDiaria[];
  totalesReer: {
    reerOficial: number | null;
  };
  modosResultado: {
    liquidacionConciliadaDisponible: boolean;
  };
  cuadroEconomico: OmieComprobacionCuadre;
  cuadroEnergetico: OmieComprobacionCuadre;
};

export type GuaranteeCalculatorRow = {
  date: string;
  displayDate: string;
  weekday: string;
  volume: number | null;
  volumeSource: "REAL" | "PREVIOUS_WEEK" | "SAME_WEEKDAY" | "MISSING";
  volumeSourceDate: string | null;
  price: number | null;
  priceSource: "OMIE" | "MEFF" | "MISSING";
  pricePublicationDate: string | null;
  meffCode: string | null;
  invoicingAmount: number | null;
  invoicingSource: "REAL" | "ESTIMATED" | "MISSING";
  accumulatedInvoicing: number;
  depositedGuarantee: number | null;
  prepaidPayment: number | null;
  availableGuarantee: number | null;
  warnings: string[];
};

export type GuaranteeCalculatorResponse = {
  referenceDate: string;
  startDate: string;
  endDate: string;
  rows: GuaranteeCalculatorRow[];
  summary: {
    totalVolume: number;
    totalInvoicing: number;
    daysWithRealVolume: number;
    daysWithSubstitutedVolume: number;
    daysWithOmiePrice: number;
    daysWithMeffPrice: number;
    daysWithMissingData: number;
  };
};

export type OmieLiquidationInvoiceResponse = {
  fecha: string;
  fechaIso: string;
  facturaCompra: number | null;
  facturaVenta: number | null;
  updatedAt: string;
};

export type OmiePriceDownloadRow = {
  id: string;
  tipoPrecio: OmieTipoPrecio;
  fechaPrograma: string;
  sesion: string | null;
  version: number;
  fechaDescarga: string;
  estado: OmieDownloadEstado;
  registros: number;
  hashContenido: string | null;
  mensajeError: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OmiePrecioSyncResponse = {
  message: string;
  download: OmiePriceDownloadRow;
  precios: OmiePreciosResponse;
};

export type OmiePreciosDiagnosticoResponse = {
  fecha: string;
  sesion: string;
  sesionesDisponibles: string[];
  consultas: Record<string, unknown>;
};

export type OmieTransactionJsonValue =
  | string
  | number
  | boolean
  | null
  | OmieTransactionJsonValue[]
  | { [key: string]: OmieTransactionJsonValue };

export type OmieTransactionColumn = {
  nombre: string;
  tipo?: string;
  descripcion?: string;
  atributos?: Record<string, string>;
};

export type OmieTransactionStructureSummary = {
  codigoConsulta: "4121";
  descripcion: string;
  fechaDesde: string;
  fechaHasta: string;
  diasConsultados: number;
  registrosTotales: number;
  columnasDetectadas: string[];
  columnas: OmieTransactionColumn[];
  dias: Array<{
    fecha: string;
    statusCode: number;
    serviceName: string;
    registros: number;
    columnas: string[];
  }>;
  muestraFilas: Array<Record<string, OmieTransactionJsonValue>>;
};

export type OmieTransactionDownloadRow = {
  id: string;
  codigoConsulta: string;
  fechaDesde: string;
  fechaHasta: string;
  fechaDescarga: string;
  estado: OmieDownloadEstado;
  registros: number;
  diasConsultados: number;
  columnas: OmieTransactionColumn[] | null;
  resumenEstructura: OmieTransactionStructureSummary | null;
  hashContenido: string | null;
  nombreFichero: string | null;
  mensajeError: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OmieTransactionStagingRow = {
  id: string;
  downloadId: string;
  diaContrato: string;
  rowIndex: number;
  rawPayloadJson: Record<string, OmieTransactionJsonValue>;
  createdAt: string;
  updatedAt: string;
};

export type OmieTransactionDownloadFilters = {
  fechaDesde?: string;
  fechaHasta?: string;
  estado?: OmieDownloadEstado | "";
};

export type OmieTransactionHistoricoResponse = {
  codigoConsulta: "4121";
  descripcion: string;
  filtros: {
    fechaDesde: string | null;
    fechaHasta: string | null;
    estado: OmieDownloadEstado | null;
  };
  descargas: OmieTransactionDownloadRow[];
};

export type OmieTransactionDownloadResponse = {
  message: string;
  download: OmieTransactionDownloadRow;
  resumenEstructura: OmieTransactionStructureSummary;
};

export type OmieTransactionStagingRowsResponse = {
  download: OmieTransactionDownloadRow;
  take: number;
  filas: OmieTransactionStagingRow[];
};

export type EsiosConfig = {
  apiUrl: string;
  tokenConfigured: boolean;
  timeoutSeconds: number;
  retries: number;
  active: boolean;
};

export type EsiosConnectionResult = {
  status: "ok" | "invalid_token" | "network_error" | "api_error" | "inactive";
  message: string;
  statusCode?: number;
};

export type EsiosIndicator = {
  id: string;
  indicatorId: number;
  name: string | null;
  description: string | null;
  shortName: string | null;
  unit: string | null;
  frequency: string | null;
  active: boolean;
  hasData?: boolean;
  latestDownload?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EsiosIndicatorValue = {
  id: string;
  indicatorId: number;
  datetime: string;
  datetimeUtc: string | null;
  value: number | null;
  geoId: number | null;
  geoName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EsiosValuesFilters = {
  fechaDesde?: string;
  fechaHasta?: string;
  year?: number | string;
  month?: number | string;
  skip?: number;
  take?: number;
};

export type EsiosValuesResponse = {
  indicator: EsiosIndicator | null;
  filters: {
    startDate: string;
    endDate: string;
    skip: number;
    take: number;
  };
  total: number;
  hasNext: boolean;
  kpis: {
    firstRecord: string | null;
    lastRecord: string | null;
    totalRecords: number;
    average: number | null;
    maximum: number | null;
    minimum: number | null;
    latestDownload: string | null;
  };
  rows: EsiosIndicatorValue[];
};

export type EsiosDownloadSummary = {
  indicatorId: number;
  startDate: string;
  endDate: string;
  downloadedRecords: number;
  insertedRecords: number;
  updatedRecords: number;
  executionTimeMs: number;
  status: "SUCCESS" | "ERROR";
  errorMessage: string | null;
};

export type EsiosSeriesAutomationConfig = {
  active: boolean;
  scheduleTime: string;
  daysBack: number;
  daysForward: number;
  selectedIndicatorIds: number[];
  lastRunKey: string | null;
  lastRunAt: string | null;
  lastRunAtUtc?: string | null;
};

export type EsiosSeriesAutomationRunResponse = {
  scheduleTime: string;
  startedAt: string;
  finishedAt: string;
  force: true;
  startDate: string;
  endDate: string;
  daysBack: number;
  daysForward: number;
  totalIndicators: number;
  success: number;
  errors: number;
  downloadedRecords: number;
  insertedRecords: number;
  updatedRecords: number;
  executionTimeMs: number;
  results: Array<{
    indicatorId: number;
    status: "SUCCESS" | "ERROR";
    downloadedRecords: number;
    insertedRecords: number;
    updatedRecords: number;
    executionTimeMs: number;
    errorMessage: string | null;
  }>;
};

export type MercadoIndicatorMappingStatus = "external" | "confirmed" | "auto" | "ambiguous" | "not_found";

export type PricingBaseStatus = "ok" | "partial" | "missing";
export type PricingSettlementVersion = ReeVersion;

export type PricingBaseRow = {
  fecha: string;
  ano: number;
  mes: number;
  dia: number;
  diaSemana: number;
  diaSemanaNombre: string;
  hora: number;
  timestampInicio: string;
  timestampFin: string;
  cambioHorarioDst: "none" | "spring_forward_23h" | "fall_back_25h";
  ordenDia365: number;
  ordenHora: number;
  perfilIntermedio20TD: number | null;
  perfilIntermedio30TD: number | null;
  perfilIntermedio30TDVE: number | null;
  perfilIntermedio61TD: number | null;
  productoPerfilOmie20TD: number | null;
  productoPerfilOmie30TD: number | null;
  productoPerfilOmie30TDVE: number | null;
  productoPerfilOmie61TD: number | null;
  productoPerfilCad20TD: number | null;
  productoPerfilCad30TD: number | null;
  productoPerfilCad30TDVE: number | null;
  productoPerfilCad61TD: number | null;
  productoPerfilRad20TD: number | null;
  productoPerfilRad30TD: number | null;
  productoPerfilRad30TDVE: number | null;
  productoPerfilRad61TD: number | null;
  productoPerfilPerdidas20TD: number | null;
  productoPerfilPerdidas30TD: number | null;
  productoPerfilPerdidas30TDVE: number | null;
  productoPerfilPerdidas61TD: number | null;
  perdidas20TD: number | null;
  perdidas30TD: number | null;
  perdidas61TD: number | null;
  periodo20TD: string;
  periodo30TD: string;
  periodo6XTD: string;
  precioOmie: number | null;
  precioOmieUnidad: "EUR/MWh";
  cad: number | null;
  cadVersion: PricingSettlementVersion | null;
  cadStatus: "ok" | "missing";
  rad: number | null;
  radVersion: PricingSettlementVersion | null;
  radStatus: PricingBaseStatus;
  perdidas: number | null;
  perdidasVersion: PricingSettlementVersion | null;
  perdidasStatus: PricingBaseStatus;
  perfil20TDStatus: PricingBaseStatus;
  perfil30TDStatus: PricingBaseStatus;
  perfil30TDVEStatus: PricingBaseStatus;
  omieStatus: PricingBaseStatus;
};

export type PricingBaseMeffCurveMonth = {
  year: number;
  month: number;
  key: string;
  label: string;
  price: number | null;
  origin: "Mensual" | "Trimestral" | "Anual" | "Calculado" | null;
  productCode: string | null;
  sourceProductCode: string | null;
  previous7DaysPrice: number | null;
  previous14DaysPrice: number | null;
  change7DaysPct: number | null;
  change14DaysPct: number | null;
};

export type PricingBaseMeffProfileRow = {
  fecha: string;
  ano: number;
  mes: number;
  dia: number;
  diaSemana: number;
  diaSemanaNombre: string;
  hora: number;
  timestampInicio: string;
  timestampFin: string;
  cambioHorarioDst: "none" | "spring_forward_23h" | "fall_back_25h";
  ordenDia365: number;
  ordenHora: number;
  curvaMes: string;
  curvaMesLabel: string;
  precioMeff: number | null;
  precioMeffOrigen: PricingBaseMeffCurveMonth["origin"];
  precioMeffProducto: string | null;
  precioMeffProductoOrigen: string | null;
  perfilIntermedio20TD: number | null;
  perfilIntermedio30TD: number | null;
  perfilIntermedio30TDVE: number | null;
  perfilIntermedio61TD: number | null;
  productoPerfilMeff20TD: number | null;
  productoPerfilMeff30TD: number | null;
  productoPerfilMeff30TDVE: number | null;
  productoPerfilMeff61TD: number | null;
  periodo20TD: string;
  periodo30TD: string;
  periodo6XTD: string;
  perfil20TDStatus: PricingBaseStatus;
  perfil30TDStatus: PricingBaseStatus;
  perfil30TDVEStatus: PricingBaseStatus;
  meffStatus: PricingBaseStatus;
};

export type PricingBaseFilters = {
  fechaReferencia?: string;
  incluirFechaReferencia?: boolean;
  meffStartOffsetMonths?: number;
  meffDurationMonths?: number;
  skip?: number;
  take?: number;
};

export type PricingBaseValidation = {
  name: string;
  status: "ok" | "warning" | "error";
  message: string;
};

export type PricingBaseResponse = {
  filters: PricingBaseFilters & {
    fechaReferencia: string;
    incluirFechaReferencia: boolean;
    zonaHoraria: "Europe/Madrid";
    meffStartOffsetMonths: number;
    meffDurationMonths: number;
    skip: number;
    take: number;
  };
  range: {
    fechaInicio: string;
    fechaFin: string;
    diasNaturales: number;
    expectedHours: number;
    totalRows: number;
  };
  total: number;
  hasNext: boolean;
  rows: PricingBaseRow[];
  meffForward: {
    publicationDate: string | null;
    months: PricingBaseMeffCurveMonth[];
    rows: PricingBaseMeffProfileRow[];
  };
  validations: PricingBaseValidation[];
  profileSources: Array<{ tariff: "2.0TD" | "3.0TD" | "3.0TDVE" | "6.1TD"; profileSource: "REE_PROFILE" | "UNIT_PROFILE" }>;
  sourceData: {
    profiles: string;
    omie: string;
    timezone: "Europe/Madrid";
  };
};

export type PricingCalculatorManualConcept =
  | "renta4"
  | "cos"
  | "si3"
  | "ppc"
  | "retribucionOm"
  | "retribucionOs"
  | "aportacionFnee"
  | "desvio"
  | "modificador"
  | "ajusteEquilibrio1"
  | "ajusteEquilibrio2"
  | "perdidasInc"
  | "atr";

export type PricingCalculatorManualValue = {
  concepto: PricingCalculatorManualConcept;
  tarifa: string;
  periodo: string;
  valor: number | null;
  updatedAt: string;
};

export type PricingMeffComparison = {
  precio: number | null;
  porcentaje: number | null;
};

export type PricingMeffRow = {
  id: string;
  fechaPublicacion: string;
  cod: string;
  tipo: string | null;
  clase: string | null;
  periodo: string | null;
  entrega: string | null;
  multiplicador: string | null;
  precio: number | null;
  precio7Dias: PricingMeffComparison;
  precio14Dias: PricingMeffComparison;
};

export type PricingMeffHistoryPoint = {
  id: string;
  fechaPublicacion: string;
  cod: string;
  tipo: string | null;
  clase: string | null;
  periodo: string | null;
  entrega: string | null;
  multiplicador: string | null;
  precio: number | null;
};

export type PricingMeffFilters = {
  fechaPublicacion?: string;
  tipo?: string[];
  clase?: string[];
  periodo?: string[];
  entrega?: string[];
  multiplicador?: string[];
  skip?: number;
  take?: number;
};

export type PricingMeffImportResponse = {
  inserted: number;
  updated: number;
  errors: Array<{ row: number; message: string }>;
};

export type PricingMeffResponse = {
  total: number;
  rows: PricingMeffRow[];
  appliedFilters?: {
    fechaPublicacion?: string;
  };
  filterOptions: {
    tipos: string[];
    clases: string[];
    periodos: string[];
    entregas: string[];
    multiplicadores: string[];
  };
};

export type PricingMeffHistoryResponse = {
  cod: string;
  rows: PricingMeffHistoryPoint[];
};

export type GasMibgasPriceRow = {
  id: string;
  tradingDay: string;
  product: string;
  placeOfDelivery: string;
  area: string;
  firstDayDelivery: string;
  lastDayDelivery: string;
  deliveryPeriodLabel: string | null;
  priceEurMwh: number | null;
  sourceYear: number;
  sourceFilename: string;
  sourceEmissionDatetime: string | null;
  updatedAt: string;
};

export type GasMibgasFilters = {
  tradingDayFrom?: string;
  tradingDayTo?: string;
  deliveryFrom?: string;
  deliveryTo?: string;
  product?: string[];
  placeOfDelivery?: string[];
  area?: string[];
  skip?: number;
  take?: number;
};

export type GasMibgasPricesResponse = {
  total: number;
  rows: GasMibgasPriceRow[];
  filterOptions: {
    products: string[];
    placesOfDelivery: string[];
    areas: string[];
  };
};

export type GasMibgasManualPriceRow = {
  id: string;
  product: string;
  placeOfDelivery: string;
  area: string;
  firstDayDelivery: string;
  lastDayDelivery: string;
  priceEurMwh: number;
  source: string;
  comment: string | null;
  usuario: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GasMibgasManualPricesResponse = {
  total: number;
  rows: GasMibgasManualPriceRow[];
};

export type GasMibgasManualPriceInput = {
  product?: string;
  placeOfDelivery?: string;
  area?: string;
  firstDayDelivery: string;
  lastDayDelivery?: string;
  priceEurMwh: number | string;
  source?: string;
  comment?: string;
};

export type GasMibgasHistoryFilters = {
  product: string;
  placeOfDelivery?: string;
  area?: string;
  firstDayDelivery?: string;
  lastDayDelivery?: string;
};

export type GasMibgasHistoryResponse = {
  product: string;
  rows: GasMibgasPriceRow[];
};

export type GasMibgasProduct = {
  product: string;
  placeOfDelivery: string;
  area: string;
  firstDayDelivery: string;
  lastDayDelivery: string;
  deliveryPeriodLabel: string | null;
};

export type GasMibgasSyncRun = {
  id: string;
  year: number;
  runType: "MANUAL" | "AUTO" | "HISTORICAL";
  status: "STARTED" | "SUCCESS" | "PARTIAL" | "ERROR";
  startedAt: string;
  finishedAt: string | null;
  url: string | null;
  sourceFilename: string | null;
  sourceEmissionDatetime: string | null;
  rowsRead: number;
  insertedRows: number;
  updatedRows: number;
  unchangedRows: number;
  nullPriceRows: number;
  errorRows: number;
  errorMessage: string | null;
};

export type GasMibgasStatus = {
  latestRun: GasMibgasSyncRun | null;
  latestSuccess: GasMibgasSyncRun | null;
  totalRows: number;
  latestTradingDay: string | null;
  nullPrices: number;
};

export type GasMibgasSyncResponse = {
  runId: string;
  year: number;
  runType: "MANUAL" | "AUTO" | "HISTORICAL";
  status: "STARTED" | "SUCCESS" | "PARTIAL" | "ERROR";
  url: string | null;
  sourceFilename: string | null;
  sourceEmissionDatetime: string | null;
  rowsRead: number;
  inserted: number;
  updated: number;
  unchanged: number;
  nullPrices: number;
  errors: Array<{ row: number; message: string }>;
  errorMessage: string | null;
};

export type GasMibgasSyncHistoryResponse = {
  fromYear: number;
  toYear: number;
  success: number;
  errors: number;
  results: GasMibgasSyncResponse[];
};

export type GasMibgasSyncRunsResponse = {
  total: number;
  rows: GasMibgasSyncRun[];
};

export type MibgasPrivateEnvironment = "PREPROD" | "PROD";
export type MibgasPrivateDownloadStatus = "PENDIENTE" | "DESCARGANDO" | "PROCESADO" | "SIN_DATOS" | "ERROR";
export type MibgasPrivateQueryKind = "DATOS_USUARIO" | "DIRECTORIO" | "CONFIGURACION" | "TRANSACCIONES" | "ANOTACIONES" | "POSICIONES_PERIODO";

export type MibgasPrivateStatus = {
  connection: {
    environment: MibgasPrivateEnvironment;
    endpoint: string;
    timeoutMs: number;
    certificateConfigured: boolean;
    certificateSource: string | null;
    rejectUnauthorized: boolean;
    status: string;
    lastSuccessfulConnection: string | null;
    agentCode: string | null;
    agentDescription: string | null;
    certificateCode: string | null;
    certificateSubject: string | null;
    lastError: string | null;
  };
  latestDownload: MibgasPrivateDownloadRow | null;
  latestSuccess: MibgasPrivateDownloadRow | null;
  counts: {
    directory: number;
    configurations: number;
    transactions: number;
    annotations: number;
    netPositions: number;
  };
};

export type MibgasPrivateTestResponse = {
  ok: boolean;
  message: string;
  environment: MibgasPrivateEnvironment;
  endpoint: string;
  durationMs: number;
  checkedAt: string;
  user: {
    agentCode: string | null;
    agentDescription: string | null;
    agentProfile: string | null;
    certificateCode: string | null;
    registryProfile: string | null;
    tradingProfile: string | null;
    holderName: string | null;
    holderSurnames: string | null;
    holderEmail: string | null;
    validFrom: string | null;
    validTo: string | null;
  };
  certificate: {
    subject: string;
    issuer: string;
    serialNumber: string;
    notBefore: string;
    notAfter: string;
    selectedForTls?: boolean;
  };
};

export type MibgasDirectoryEntry = {
  queryCode: string;
  title: string | null;
  section: string | null;
  queryType: string | null;
  fetchedAt?: string;
};

export type MibgasQueryConfiguration = {
  queryCode: string | null;
  title: string | null;
  section: string | null;
  queryType: string | null;
  parameters: unknown;
  columns: unknown;
  fetchedAt?: string;
};

export type MibgasPrivateDownloadRow = {
  id: string;
  environment: MibgasPrivateEnvironment;
  queryKind: MibgasPrivateQueryKind;
  queryCode: string | null;
  queryTitle: string | null;
  sessionDate: string | null;
  parametersJson: unknown;
  status: MibgasPrivateDownloadStatus;
  records: number;
  durationMs: number | null;
  publishedAt: string | null;
  executedBy: string;
  contentHash: string | null;
  fileName: string | null;
  errorMessage: string | null;
  rawXmlAvailable: boolean;
  rawJsonAvailable: boolean;
  createdAt: string;
  updatedAt: string;
};

export type MibgasPrivateDownloadDetail = MibgasPrivateDownloadRow & {
  rawXml: string | null;
  rawJson: unknown;
};

export type MibgasPrivateDownloadResponse = {
  message: string;
  download: MibgasPrivateDownloadRow;
  records: number;
};

export type MibgasPrivateAutomationConfig = {
  active: boolean;
  daysBack: number;
  daysForward: number;
  sessions: [string, string, string];
  lastRunKey: string | null;
  lastRunAt: string | null;
  lastRunAtUtc: string | null;
};

export type MibgasPrivateAutomationRunItem = {
  fecha: string;
  queryCode: "3140" | "3144";
  queryKind: "TRANSACCIONES" | "POSICIONES_PERIODO";
  consulta: string;
  estado: "PROCESADO" | "SIN_DATOS" | "ERROR";
  registros: number;
  mensaje: string;
  downloadId: string | null;
};

export type MibgasPrivateAutomationRunResponse = {
  session: string;
  startedAt: string;
  finishedAt: string;
  force: true;
  daysBack: number;
  daysForward: number;
  dates: string[];
  totalConsultas: number;
  totalConsultasEjecutadas: number;
  procesadas: number;
  sinDatos: number;
  errores: number;
  omitidas: number;
  tiempoTotalMs: number;
  resultados: MibgasPrivateAutomationRunItem[];
};

export type MibgasTransactionRow = {
  id: string;
  tradingDay: string;
  sessionDate: string | null;
  firstGasDay: string | null;
  lastGasDay: string | null;
  messageId: string | null;
  messageVersion: string | null;
  messageDatetime: string | null;
  contractId: string;
  marketParticipantId: string | null;
  portfolioId: string | null;
  contractType: string | null;
  auctionNumber: string | null;
  orderId: string | null;
  transactionId: string;
  buySellIndicator: string | null;
  price: string | null;
  quantity: string | null;
  amount: string | null;
  transactionDatetime: string | null;
};

export type MibgasAnnotationRow = {
  id: string;
  tradingDay: string;
  messageId: string | null;
  messageVersion: string | null;
  messageDatetime: string | null;
  contractId: string;
  portfolioId: string | null;
  registryAccountId: string | null;
  clearingAccountId: string | null;
  contractType: string | null;
  auctionNumber: string | null;
  annotationId: string;
  annotationType: string | null;
  orderId: string | null;
  transactionId: string | null;
  firstGasDay: string | null;
  lastGasDay: string | null;
  buySellIndicator: string | null;
  price: string | null;
  quantity: string | null;
  quantitySign: string | null;
  delivery: string | null;
  amount: string | null;
  amountSign: string | null;
  taxAmount: string | null;
  taxAmountSign: string | null;
};

export type MibgasNetPositionRow = {
  id: string;
  tradingDay: string;
  installation: string | null;
  portfolioId: string | null;
  productId: string | null;
  segmentId: string | null;
  saleQuantity: string | null;
  purchaseQuantity: string | null;
  netQuantity: string | null;
  isTotal: boolean;
  createdAt: string;
  updatedAt: string;
};

export type MibgasPrivateLiquidationCheckRow = {
  gasDay: string;
  bidVolume: string;
  askVolume: string;
  totalVolume: string;
  weightedPrice: string | null;
  totalAmount: string | null;
  transactionCount: number;
};

export type MibgasPrivateLiquidationCheckResponse = {
  month: string;
  generatedAt: string;
  rows: MibgasPrivateLiquidationCheckRow[];
  totals: {
    bidVolume: string;
    askVolume: string;
    totalVolume: string;
    weightedPrice: string | null;
    totalAmount: string | null;
    transactionCount: number;
  };
};

export type PricingHedgeOperationType = "COMPRA" | "VENTA";

export type PricingHedgeProduct = {
  cod: string;
  label: string;
  tipo: string | null;
  clase: string | null;
  periodo: string | null;
  entrega: string | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  horasBase: number | null;
  horasPunta: number | null;
  latestPrice: number | null;
  latestPriceDate: string | null;
};

export type PricingHedgeProductFilters = {
  clase?: string;
  tipo?: string;
  periodo?: string;
  showExpired?: boolean;
};

export type PricingHedgeOperationInput = {
  contractDate: string;
  operationType: PricingHedgeOperationType;
  productCod: string;
  powerMw: number;
  contractedPrice: number;
  broker?: string | null;
  observations?: string | null;
};

export type PricingHedgeOperation = PricingHedgeOperationInput & {
  id: string;
  product: PricingHedgeProduct | null;
  volumeMwh: number | null;
  createdAt: string;
  updatedAt: string;
};

export type PricingHedgePosition = {
  productCod: string;
  product: PricingHedgeProduct | null;
  productLabel: string;
  tipo: string | null;
  clase: string | null;
  mwComprados: number;
  mwVendidos: number;
  mwCerrados: number;
  mwNetos: number;
  mwhCerrados: number | null;
  mwhNetos: number | null;
  precioMedioCompra: number | null;
  precioMedioVenta: number | null;
  precioMedioPosicionAbierta: number | null;
  precioMercado: number | null;
  fechaPrecioMercado: string | null;
  valorMercado: number | null;
  resultadoLatente: number | null;
  margenRealizado: number | null;
  resultadoTotal: number | null;
  operations: PricingHedgeOperation[];
};

export type PricingHedgesResponse = {
  operations: PricingHedgeOperation[];
  positions: PricingHedgePosition[];
  products: PricingHedgeProduct[];
  summary: {
    openPositions: number;
    openMw: number;
    openMwh: number;
    marketValue: number;
    latentResult: number;
    realizedResult: number;
    totalResult: number;
  };
};

export type MirContract = {
  id: string;
  mirContractId: number;
  policyId: number | null;
  policyCode: string | null;
  commercialId: number | null;
  commercialName: string | null;
  annualConsumption: number | null;
  contractEndDate: string | null;
  tariffId: number | null;
  tariffName: string | null;
  priceListId: number | null;
  priceListName: string | null;
  priceListYear: number | null;
  priceListMonth: number | null;
  priceListPeriod: string | null;
  priceListParseStatus: "OK" | "NO_MATCH" | "INVALID_MONTH" | "AMBIGUOUS";
  synchronizedAt: string;
  syncStatus: "OK" | "INCOMPLETO" | string;
  validationErrors: string[];
  totalConsumptionKwh: number | null;
  totalElevatedConsumptionKwh: number | null;
  totalEstimatedSaleAmountEur: number | null;
  totalEstimatedSaleAmountBcEur: number | null;
  totalEstimatedMeffSaleAmountEur: number | null;
  meffSpreadEur: number | null;
  meffSpreadEurMwh: number | null;
  averageSalePriceEurMwh: number | null;
  averageMeffPriceEurMwh: number | null;
  salePriceStatus: string | null;
  meffValuationStatus: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MirContractFilters = {
  policy?: string;
  policies?: string;
  commercial?: string;
  commercials?: string;
  tariff?: string;
  tariffs?: string;
  priceList?: string;
  priceLists?: string;
  contractEndDateFrom?: string;
  contractEndDateTo?: string;
  minAnnualConsumption?: number | string;
  maxAnnualConsumption?: number | string;
  referenceDate?: string;
  skip?: number;
  take?: number;
};

export type MirContractsSummary = {
  totalContracts: number;
  annualConsumptionTotal: number | null;
  distinctTariffs: number;
  distinctPriceLists: number;
  lastSynchronizedAt: string | null;
};

export type MirContractsResponse = {
  rows: MirContract[];
  total: number;
  hasNext: boolean;
  skip: number;
  take: number;
  summary: MirContractsSummary;
};

export type MirSyncResponse = {
  received: number;
  created: number;
  updated: number;
  errors: number;
  synchronizedAt: string;
  errorDetails: Array<{ row: number; message: string }>;
};

export type MirDeleteContractsResponse = {
  deleted: number;
};

export type MirConfig = {
  apiUrl: string | null;
  contractsPath: string;
  username: string | null;
  passwordConfigured: boolean;
  timeoutMs: number;
  retries: number;
  updatedAt: string | null;
};

export type MirConfigInput = {
  apiUrl?: string | null;
  contractsPath?: string | null;
  username?: string | null;
  password?: string | null;
  timeoutMs?: number | null;
  retries?: number | null;
};

export type PricingPortfolioForecastRunResponse = {
  referenceDate: string;
  contracts: number;
  calculated: number;
  expired: number;
  errors: number;
  purchasePointingCoefficient?: number;
  saleSurchargesEurMwh: Record<string, unknown>;
  calculatedAt: string;
};

export type PricingPortfolioForecastRow = {
  id: string;
  contractId: string;
  policyCode: string | null;
  commercialName: string | null;
  tariffName: string | null;
  priceListName: string | null;
  estimatedSaleAmount: number | null;
  estimatedSaleAmountBc: number | null;
  estimatedMeffSaleAmount: number | null;
  saleSurchargesEurMwh: Record<string, unknown> | null;
  salePriceStatus: string | null;
  meffValuationStatus: string | null;
  referenceDate: string;
  calculatedUntil: string | null;
  estimatedConsumption: number | null;
  calculatedAt: string;
  status: string;
};

export type PricingPortfolioForecastResponse = {
  rows: PricingPortfolioForecastRow[];
  total: number;
  hasNext: boolean;
  skip: number;
  take: number;
};

export type PricingPortfolioMonthlySummaryRow = {
  year: number;
  month: number;
  label: string;
  consumptionKwh: number;
  elevatedConsumptionKwh: number;
  lossesKwh: number;
  estimatedSaleAmountEur: number;
  estimatedSaleAmountBcEur: number;
  estimatedMeffSaleEur: number;
  hedgeResultEur: number;
  hedgeNetMwh: number;
  meffSpreadEur: number;
  meffSpreadWithHedgesEur: number;
  meffSpreadEurMwh: number | null;
  meffSpreadWithHedgesEurMwh: number | null;
  averageSalePriceEurMwh: number | null;
  averageMeffPriceEurMwh: number | null;
  rows: number;
};

export type PricingPortfolioMonthlySummaryResponse = {
  referenceDate: string;
  fechaDesde: string;
  fechaHasta: string;
  totalConsumptionKwh: number;
  totalElevatedConsumptionKwh: number;
  totalLossesKwh: number;
  totalEstimatedSaleAmountEur: number;
  totalEstimatedSaleAmountBcEur: number;
  totalEstimatedMeffSaleEur: number;
  totalHedgeResultEur: number;
  totalHedgeNetMwh: number;
  totalMeffSpreadEur: number;
  totalMeffSpreadWithHedgesEur: number;
  totalMeffSpreadEurMwh: number | null;
  totalMeffSpreadWithHedgesEurMwh: number | null;
  averageSalePriceEurMwh: number | null;
  averageMeffPriceEurMwh: number | null;
  months: PricingPortfolioMonthlySummaryRow[];
};

export type PricingPortfolioMonthlyConsumptionRow = {
  id: string;
  referenceDate: string;
  year: number;
  month: number;
  tariffPeriod: string;
  consumptionKwh: number | null;
  elevatedConsumptionKwh: number | null;
  lossesKwh: number | null;
  lossPercentage: number | null;
  lossVersion: string | null;
  lossMode: string | null;
  boeLossPercentage: number | null;
  kFactor: number | null;
  kFactorVersion: string | null;
  kFactorSourceMonth: string | null;
  salePriceYear: number | null;
  salePriceMonth: number | null;
  salePriceEurMwh: number | null;
  saleSurchargeEurMwh: number | null;
  appliedSalePriceEurMwh: number | null;
  estimatedSaleAmountEur: number | null;
  estimatedSaleAmountBcEur: number | null;
  salePriceStatus: string | null;
  profileWeight: number | null;
  intervals: number;
  createdAt: string;
};

export type PricingPortfolioMonthlyConsumptionResponse = {
  contractId: string;
  referenceDate: string | null;
  rows: PricingPortfolioMonthlyConsumptionRow[];
};

export type PricingPortfolioMonthlyValuationRow = {
  id: string;
  referenceDate: string;
  year: number;
  month: number;
  consumptionBcKwh: number | null;
  meffPriceEurMwh: number | null;
  estimatedMeffSaleEur: number | null;
  meffPublicationDate: string | null;
  meffProductCode: string | null;
  meffPriceOrigin: string | null;
  status: string;
  createdAt: string;
};

export type PricingPortfolioMonthlyValuationResponse = {
  contractId: string;
  referenceDate: string | null;
  rows: PricingPortfolioMonthlyValuationRow[];
};

export type PricingPortfolioSalePriceRow = {
  id: string;
  year: number;
  month: number;
  tariff: string;
  period: string;
  priceEurMwh: number | null;
  source: string;
  updatedAt: string;
};

export type PricingPortfolioSalePriceMatrixRow = {
  year: number;
  month: number;
  prices: Record<string, number | null>;
  surcharges: Record<string, number | null>;
};

export type PricingPortfolioSalePricesResponse = {
  rows: PricingPortfolioSalePriceRow[];
  matrix: PricingPortfolioSalePriceMatrixRow[];
};

export type PricingPortfolioSalePricesSaveResponse = {
  updated: number;
  surchargesUpdated?: number;
};

export type MercadoIndicatorScoreBreakdown = {
  base: number;
  category: number;
  preferred: number;
  strongPreferred: number;
  unit: number;
  frequency: number;
  data: number;
  geography: number;
  penalties: number;
  total: number;
};

export type MercadoIndicatorMappingAlternative = {
  indicatorId: number;
  nombre: string | null;
  description: string | null;
  unit: string | null;
  frequency: string | null;
  functionalCategory: string | null;
  geoId: number | null;
  geoKey: number | null;
  geoName: string | null;
  records: number;
  confidence: number;
  scoreBreakdown: MercadoIndicatorScoreBreakdown;
  ambiguityReason: string | null;
  warnings: string[];
};

export type MercadoIndicatorMappingRow = {
  variable: string;
  indicatorId: number | null;
  nombre: string | null;
  geoId: number | null;
  geoKey: number | null;
  confidence: number;
  functionalCategory: string | null;
  scoreBreakdown: MercadoIndicatorScoreBreakdown | null;
  ambiguityReason: string | null;
  status: MercadoIndicatorMappingStatus;
  warnings: string[];
  alternatives: MercadoIndicatorMappingAlternative[];
};

export type MercadoDatasetRow = {
  timestampUtc: string;
  datetimeLocal: string;
  date: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  weekday: number;
  precioOmie: number | null;
  demandaPrevista: number | null;
  eolica: number | null;
  solarPrevista: number | null;
  fotovoltaica: number | null;
  termosolar: number | null;
  nuclear: number | null;
  nuclearDisponibleMw: number | null;
  hidraulicaStorageIndex: number | null;
  hidraulicaUGH: number | null;
  hidraulicaNoUGH: number | null;
  bombeo: number | null;
  intercambios: number | null;
  missingVariables: string[];
  dataQualityStatus: "complete" | "partial" | "empty";
};

export type MercadoDatasetResponse = {
  filters: {
    fechaDesde: string;
    fechaHasta: string;
    geoId: number | null;
  };
  mapping: Record<string, MercadoIndicatorMappingRow | null>;
  totalRows: number;
  returnedRows: number;
  rows: MercadoDatasetRow[];
};

export type MercadoDatasetValidationResponse = {
  datasetSummary: {
    fechaDesde: string;
    fechaHasta: string;
    geoId: number | null;
    rows: number;
    variables: number;
    completeRows: number;
    partialRows: number;
    emptyRows: number;
  };
  coverage: {
    expectedHours: number;
    existingHours: number;
    missingHours: number;
    duplicatedHours: number;
    temporalCoveragePct: number;
  };
  missingHours: string[];
  duplicatedHours: string[];
  missingVariables: Record<string, number>;
  coverageByVariable: Array<{
    variable: string;
    total: number;
    nulls: number;
    nullPct: number;
    coveragePct: number;
    min: number | null;
    max: number | null;
    mean: number | null;
    stdDev: number | null;
    repeatedValues: number;
  }>;
  mappingQuality: {
    indicators: Array<{
      variable: string;
      status: string;
      mappingStatus: string;
      indicatorId: number | null;
      indicatorName?: string | null;
      confidence?: number | null;
      alternatives?: unknown[];
      records: number;
      issues: string[];
    }>;
    warnings: string[];
    errors: string[];
  };
  warnings: string[];
  errors: string[];
  qualityScore: number;
  qualityScoreFormula: string;
};

export type MercadoAnalyticsVariableStatus = "calculable" | "partial" | "absent" | "not_calculable" | "complete";

export type MercadoAnalyticsStatistic = {
  variable: string;
  observations: number;
  coveragePct: number;
  mean: number | null;
  median: number | null;
  stdDev: number | null;
  min: number | null;
  max: number | null;
  percentiles: Record<string, number | null>;
  coefficientOfVariation: number | null;
};

export type MercadoAnalyticsCorrelation = {
  variable: string;
  observations: number;
  pearson: number | null;
  spearman: number | null;
};

export type MercadoAnalyticsTimeSeriesRow = {
  timestampUtc: string;
  datetimeLocal: string;
  calendar?: {
    esFinDeSemana: boolean;
    tipoDia: string;
    estacion: string;
    mes: number;
    hora: number;
    festivoNacional: boolean | null;
  };
  values: Record<string, number | null>;
};

export type MercadoAnalyticsDerivedVariable = {
  variable: string;
  status: "calculable" | "partial" | "absent" | "not_calculable";
  observations: number;
  coveragePct: number;
  inputs: string[];
  missingInputs: string[];
  mainMissingReason: string | null;
};

export type MercadoCoverageDiagnosticVariable = {
  variable: string;
  source: string;
  status: "complete" | "partial" | "absent" | "not_exposed" | "not_mapped";
  indicatorId: number | null;
  indicatorName: string | null;
  mappingStatus?: string;
  mappingConfidence?: number;
  expectedHours: number;
  sourceRecords: number;
  matchedRecords: number;
  distinctHours: number;
  firstAvailable: string | null;
  lastAvailable: string | null;
  coveragePct: number;
  missingHours: string[];
  missingHoursCount: number;
  probableReason: string;
  recommendedAction: string | null;
};

export type MercadoCoverageDiagnosticsResponse = {
  filters: {
    fechaDesde: string;
    fechaHasta: string;
    geoId: number | null;
  };
  expectedHours: number;
  variables: MercadoCoverageDiagnosticVariable[];
  forecastD1Variables?: MercadoCoverageDiagnosticVariable[];
};

export type MercadoAnalyticsQuality = {
  coveragePct: number;
  baseCoveragePct: number;
  derivedCoveragePct: number;
  incompleteRows: number;
  missingCells: number;
  baseMissingCells: number;
  derivedMissingCells: number;
  ambiguousMappings: string[];
  derivedVariables: MercadoAnalyticsDerivedVariable[];
  warnings: string[];
};

export type MercadoAnalyticsResponse = {
  datasetSummary: {
    fechaDesde: string;
    fechaHasta: string;
    geoId: number | null;
    rows: number;
    variables: number;
    baseVariables: number;
    derivedVariables: number;
    completeRows: number;
    partialRows: number;
    emptyRows: number;
  };
  derivedVariables: MercadoAnalyticsDerivedVariable[];
  statistics: Record<string, MercadoAnalyticsStatistic>;
  correlations: {
    target: string;
    withPrecioOmie: MercadoAnalyticsCorrelation[];
    matrix: Array<{
      variable: string;
      correlations: Record<string, { pearson: number | null; spearman: number | null; observations: number }>;
    }>;
  };
  timeAnalysis: {
    byHour: Array<{ key: string | number; label: string; rows: number; means: Record<string, number | null> }>;
    byWeekday: Array<{ key: string | number; label: string; rows: number; means: Record<string, number | null> }>;
    byMonth: Array<{ key: string | number; label: string; rows: number; means: Record<string, number | null> }>;
    bySeason: Array<{ key: string | number; label: string; rows: number; means: Record<string, number | null> }>;
    byDayType: Array<{ key: string | number; label: string; rows: number; means: Record<string, number | null> }>;
  };
  chartData: {
    timeSeries: MercadoAnalyticsTimeSeriesRow[];
    scatterPlots: Record<string, Array<{ x: number | null; y: number | null; timestampUtc: string; hour: number; month: number; season: string; tipoDia?: string }>>;
    heatmaps: Record<string, Array<{ x: number; y: number; value: number | null; observations: number }>>;
    boxplots: Record<string, { min: number | null; q1: number | null; median: number | null; q3: number | null; max: number | null }>;
    histograms: Record<string, Array<{ from: number; to: number; count: number }>>;
  };
  outliers: {
    byVariable: Record<string, { lowerThreshold: number | null; upperThreshold: number | null; count: number; examples: Array<Record<string, unknown>> }>;
    incompleteHours: Array<{ timestampUtc: string; datetimeLocal: string; status: string; missingVariables: string[] }>;
    anomalousDays: Array<Record<string, unknown>>;
  };
  quality: MercadoAnalyticsQuality;
  qualityReport: MercadoAnalyticsQuality;
};

export type ForecastMetrics = {
  r: number | null;
  mae: number | null;
  rmse: number | null;
};

export type ForecastExcludedVariable = {
  variable: string;
  reason: string;
  coveragePct: number;
};

export type ForecastFeatureImportanceItem = {
  variable: string;
  importance: number;
};

export type ForecastModelListItem = {
  id: string;
  nombre: string;
  version: number;
  activo: boolean;
  fecha: string;
  tipo: string;
  metricas: ForecastMetrics;
};

export type ForecastRegisteredModel = {
  id: string;
  name: string;
  strategy: string;
  status: "available" | "planned";
  description: string;
};

export type ForecastModelsResponse = {
  models: ForecastModelListItem[];
  registeredModels: ForecastRegisteredModel[];
};

export type ForecastModelDetail = ForecastModelListItem & {
  fechaDesde: string;
  fechaHasta: string;
  variablesUtilizadas: string[];
  variablesDescartadas: ForecastExcludedVariable[];
  coeficientes: Record<string, number>;
  intercepto: number;
  metricasCompletas: ForecastMetrics;
  walkForwardMetricas: ForecastMetrics & { folds: number };
  featureImportance: ForecastFeatureImportanceItem[];
  numeroRegistros: number;
  duracionMs: number;
  usuario: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ForecastTrainResponse = {
  id: string;
  version: number;
  activo: boolean;
  modelo: string;
  variablesUtilizadas: string[];
  variablesExcluidas: ForecastExcludedVariable[];
  numeroObservaciones: number;
  totalHorasDataset: number;
  observacionesConPrecio: number;
  r: number | null;
  mae: number | null;
  rmse: number | null;
  walkForwardMetricas: ForecastMetrics & { folds: number };
  featureImportance: ForecastFeatureImportanceItem[];
  intercepto: number;
  coeficientes: Record<string, number>;
  tiempoEntrenamientoMs: number;
  fechaEntrenamiento: string;
};

export type ForecastTrainingJob = {
  id: string;
  status: "PENDING" | "RUNNING" | "SUCCESS" | "ERROR" | "SKIPPED";
  modelo: string;
  fechaDesde: string;
  fechaHasta: string;
  geoId: number | null;
  usuario: string | null;
  input: unknown;
  result: {
    tiempoEntrenamientoMs?: number;
    walkForwardMetricas?: ForecastMetrics & { folds?: number };
    skipped?: boolean;
    reason?: string;
  } | null;
  errorMessage: string | null;
  forecastModelId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ForecastTrainingAutomationConfig = {
  active: boolean;
  scheduleTime: string;
  trainingStartDate: string;
  modelo: string;
  useActiveModelType: boolean;
  geoId: number | null;
  lastRunKey: string | null;
  lastRunAt: string | null;
  lastRunAtUtc: string | null;
  lastJobId: string | null;
  nextTrainingEndDate: string;
};

export type ForecastTrainingAutomationConfigInput = {
  active?: boolean;
  scheduleTime?: string;
  trainingStartDate?: string;
  modelo?: string;
  useActiveModelType?: boolean;
  geoId?: number | null;
};

export type ForecastCompareResponse = {
  models: Array<{
    id: string;
    nombre: string;
    version: number;
    activo: boolean;
    tipo: string;
    fechaEntrenamiento: string;
    metricas: ForecastMetrics;
    walkForwardMetricas: ForecastMetrics & { folds: number };
    variablesUtilizadas: string[];
    variablesDescartadas: ForecastExcludedVariable[];
    featureImportance: ForecastFeatureImportanceItem[];
  }>;
  recomendacion: {
    modeloId: string | null;
    version: number | null;
    criterio: string;
    motivo: string;
  };
};

export type ForecastHourlyPrediction = {
  timestampUtc: string;
  datetimeLocal?: string;
  precioPrevisto: number;
};

export type ForecastRangePredictionDay = {
  fecha: string;
  precioMedioPrevisto: number;
  prediccionesHorarias: ForecastHourlyPrediction[];
};

export type ForecastPredictionRangeResponse = {
  modeloId: string;
  modelo: string;
  version: number;
  fechaDesde: string;
  fechaHasta: string;
  intervalosConfianza: null | {
    lower: number;
    upper: number;
    confidenceLevel: number;
  };
  predicciones: ForecastRangePredictionDay[];
};

export type ForecastModelFeatureDatasetResponse = {
  modeloId: string;
  modelo: string;
  version: number;
  fechaDesde: string;
  fechaHasta: string;
  featureNames: string[];
  metadata: {
    fechaDesde: string;
    fechaHasta: string;
    totalRows: number;
    targetRows: number;
    trainingRows: number;
    mappingVariables: number;
  };
  rows: Array<{
    timestampUtc: string;
    date?: string;
    datetimeLocal?: string;
    precioOmie: number | null;
    features: Record<string, number>;
  }>;
};

export type ForecastPredictionRun = {
  id: string;
  modeloId: string;
  fechaEjecucion: string;
  fechaDesde: string;
  fechaHasta: string;
  tipoPrediccion: string;
  input: unknown;
  output: unknown;
  status: "PENDIENTE_VALIDACION" | "VALIDADA" | "RECHAZADA";
  isOfficial: boolean;
  validatedAt: string | null;
  validatedBy: string | null;
  validationComment: string | null;
  usuario: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EsiosDownloadLog = {
  id: string;
  indicatorId: number | null;
  indicatorName: string | null;
  startDate: string | null;
  endDate: string | null;
  downloadedRecords: number;
  insertedRecords: number;
  updatedRecords: number;
  executionTimeMs: number;
  status: string;
  errorMessage: string | null;
  createdAt: string;
};

export type EsiosDownloadLogsResponse = {
  total: number;
  hasNext: boolean;
  logs: EsiosDownloadLog[];
};

export type EsiosSyncIndicatorsResponse = {
  downloadedRecords: number;
  savedRecords: number;
  indicators: EsiosIndicator[];
};

export type EsiosProfileTariff = "2.0TD" | "3.0TD" | "3.0TDVE";

export type EsiosInitialProfile = {
  id: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  datetime: string;
  profile20td: number;
  profile30td: number;
  profile30tdve: number;
  referenceDemandMw: number;
  uploadId: string;
  createdAt: string;
  updatedAt: string;
};

export type EsiosProfileCoefficient = {
  id?: string;
  year?: number;
  tariff: EsiosProfileTariff;
  alpha: number;
  beta: number;
  gamma: number;
  uploadId?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type EsiosProfileUpload = {
  id: string;
  year: number;
  fileName: string;
  uploadedAt: string;
  uploadedBy: string | null;
  status: string;
  errorMessage: string | null;
  totalRows: number;
  validRows: number;
  createdAt: string;
  updatedAt: string;
};

export type EsiosProfilesFilters = {
  year?: number | string;
  month?: number | string;
  tariff?: EsiosProfileTariff | "";
  fechaDesde?: string;
  fechaHasta?: string;
  skip?: number;
  take?: number;
};

export type EsiosInitialProfilesResponse = {
  rows: EsiosInitialProfile[];
  total: number;
  hasNext: boolean;
  filters: EsiosProfilesFilters;
};

export type EsiosProfilesSummary = {
  year: number;
  expectedHours: number;
  loadedHours: number;
  loadStatus: string;
  latestUpload: EsiosProfileUpload | null;
  sumProfile20td: number | null;
  sumProfile30td: number | null;
  sumProfile30tdve: number | null;
  totalReferenceDemandMw: number | null;
  coefficientCount: number;
};

export type EsiosProfileIntermediateRow = {
  id: string;
  year: number;
  datetime: string;
  month: number;
  day: number;
  hour: number;
  tariff: EsiosProfileTariff;
  initialProfile: number;
  h0: number;
  h1: number;
  hf: number;
  c0: number;
  c1: number;
  cf: number;
  m0: number;
  m1: number;
  intermediateProfile: number;
  demandUsedMw: number;
  demandSource: "REE_DEMR" | "FINAL_1335" | "FORECAST_460" | "REFERENCE_REE";
  referenceDemandMw: number;
  forecastDemandMw: number | null;
  finalDemandMw: number | null;
  systemDemandMw?: number | null;
  reeFinalProfile: number | null;
  finalProfileDifference: number | null;
  finalProfileValidationStatus: "VALIDADO" | "DIFERENTE" | "SIN_PERFF";
  calculatedIntermediateProfile: number;
  profileValidationDifference: number;
  profileValidationStatus: "VALIDADO" | "DIFERENTE";
  validationStatus: "VALIDADO" | "DIFERENTE" | "SIN_PERFF";
  createdAt: string;
  updatedAt: string;
};

export type EsiosProfileIntermediateLog = {
  id: string;
  year: number;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  executionTimeMs: number | null;
  rowsProcessed: number;
  errorMessage: string | null;
  createdAt: string;
};

export type EsiosProfileIntermediateSummary = {
  year: number;
  expectedHours: number;
  calculatedHours: number;
  calculatedTariffs: number;
  status: string;
  latestCalculation: EsiosProfileIntermediateLog | null;
  sumIntermediateProfiles: Record<EsiosProfileTariff, number | null>;
  totalDemandUsedMw: number | null;
  totalForecastDemandMw: number | null;
  totalFinalDemandMw: number | null;
  totalReferenceDemandMw: number | null;
  finalDemandValidation?: {
    loadedHours: number;
    matchedHours: number;
    mismatchedHours: number;
    pendingHours: number;
    toleranceMw: number;
  };
  finalProfileValidation?: {
    loadedHours: number;
    matchedRows: number;
    mismatchedRows: number;
    pendingRows: number;
    tolerance: number;
  };
  profileValidation?: {
    matchedRows: number;
    mismatchedRows: number;
    tolerance: number;
  };
};

export type EsiosProfileIntermediatesResponse = {
  rows: EsiosProfileIntermediateRow[];
  total: number;
  hasNext: boolean;
  filters: EsiosProfilesFilters & { year: number };
};

export type EsiosProfileCalculationLogsResponse = {
  total: number;
  hasNext: boolean;
  logs: EsiosProfileIntermediateLog[];
};

export type EsiosProfilesUploadsResponse = {
  uploads: EsiosProfileUpload[];
  total: number;
  hasNext: boolean;
};

export type EsiosProfilesUploadResponse = {
  upload: EsiosProfileUpload;
  summary: EsiosProfilesSummary;
  rowsImported: number;
  coefficientsImported: number;
};

export type EsiosReeFinalDemandUpload = {
  id: string;
  year: number;
  month: number;
  day: number | null;
  periodKey: string | null;
  fileName: string;
  fileHash: string;
  uploadedAt: string;
  uploadedBy: string | null;
  status: string;
  errorMessage: string | null;
  totalRows: number;
  validRows: number;
  createdAt: string;
  updatedAt: string;
};

export type EsiosReeFinalDemandUploadsResponse = {
  uploads: EsiosReeFinalDemandUpload[];
  total: number;
  hasNext: boolean;
};

export type EsiosReeFinalDemandUploadResponse = {
  upload: EsiosReeFinalDemandUpload;
  rowsImported: number;
  validation: EsiosProfileIntermediateSummary;
};

export type EsiosReeFinalProfileUpload = {
  id: string;
  year: number;
  month: number;
  fileName: string;
  fileHash: string;
  uploadedAt: string;
  uploadedBy: string | null;
  status: string;
  errorMessage: string | null;
  totalRows: number;
  validRows: number;
  createdAt: string;
  updatedAt: string;
};

export type EsiosReeFinalProfileUploadsResponse = {
  uploads: EsiosReeFinalProfileUpload[];
  total: number;
  hasNext: boolean;
};

export type EsiosReeFinalProfileUploadResponse = {
  upload: EsiosReeFinalProfileUpload;
  rowsImported: number;
  validation: EsiosProfileIntermediateSummary;
};

export type UploadOptions = {
  overwrite?: boolean;
};

export type UploadConflict = {
  fileName: string;
  tipoArchivo: string;
  fecha: string;
  version: string;
  existingFileId: string;
  existingFileName: string;
  existingImportedAt: string;
};

export class UploadConflictError extends Error {
  conflicts: UploadConflict[];

  constructor(message: string, conflicts: UploadConflict[]) {
    super(message);
    this.name = "UploadConflictError";
    this.conflicts = conflicts;
  }
}

export type A1Record = {
  id: string;
  fileId: string;
  tipoArchivo: ReeFileType;
  version: ReeVersion;
  fechaLiquidacion: string;
  sujetoEic: string;
  brp?: string | null;
  fecha?: string | null;
  hora?: number | null;
  codigoUpr?: string | null;
  energiaMwh?: string | null;
  precioEurMwh?: string | null;
  importeEur?: string | null;
  codigoAgenteVendedor?: string | null;
  segmento?: string | null;
  facturacion?: string | null;
  eicUpr?: string | null;
  cuenta?: string | null;
  signoImporte?: string | null;
  signoMagnitud?: string | null;
  eicTitular?: string | null;
  codigoMagnitud?: string | null;
  codigoPrecio?: string | null;
  codigoApunte?: string | null;
  tipoOferta?: string | null;
  tipoUpr?: string | null;
  energiaContratoBilateralMwh?: string | null;
  sesion?: string | null;
  campoHora25?: string | null;
  importeCalculadoEur?: string | null;
  importeDiferenciaEur?: string | null;
  importeConsistente: boolean;
  precioAnomalo: boolean;
  validationErrors?: string[] | null;
  rawPayloadJson?: Record<string, string | null>;
  sourceLineNumber: number;
  file?: ReeFile;
};

export type ReeSeieFile = {
  id: string;
  fileName: string;
  containerFileName?: string | null;
  fileHash: string;
  tipoArchivo: "SEIE";
  version: string;
  settlementCode?: ReeVersion;
  settlementType: ReeSettlementType;
  settlementNumber: number;
  fechaLiquidacion: string;
  sujetoEic?: string | null;
  encoding: string;
  delimiter: string;
  status: "IMPORTED" | "FAILED" | "DUPLICATED";
  errorMessage?: string | null;
  importedAt: string;
  totalRecords: number;
  validRecords: number;
  invalidRecords: number;
  duplicatedRecords: number;
};

export type ReeSeieRecord = {
  id: string;
  fileId: string;
  uploadId: string;
  filename: string;
  hash: string;
  fechaCarga: string;
  version: string;
  settlementCode?: ReeVersion;
  settlementType: ReeSettlementType;
  settlementNumber: number;
  fechaLiquidacion: string;
  sujetoEic?: string | null;
  fecha?: string | null;
  hora?: number | null;
  codigo?: string | null;
  unidad?: string | null;
  tipo?: string | null;
  sentido?: string | null;
  segmento?: string | null;
  magnitud?: string | null;
  precio?: string | null;
  energia?: string | null;
  validationErrors?: string[] | null;
  rawPayloadJson?: Record<string, string | null>;
  sourceLineNumber: number;
  file?: ReeSeieFile;
};

export type ReeSeieFilters = {
  fecha?: string;
  fechaInicio?: string;
  fechaFin?: string;
  codigo?: string;
  unidad?: string;
  tipo?: string;
  sentido?: string;
  segmento?: string;
  hora?: number;
  archivo?: string;
  version?: string;
  settlementType?: ReeSettlementType;
  settlementNumber?: number;
  skip?: number;
  take?: number;
};

export type ReeSeieFilterOptions = {
  versions: string[];
  months: string[];
  codigos: string[];
  unidades: string[];
  tipos: string[];
  sentidos: string[];
  segmentos: string[];
  archivos: string[];
  latestMonth: string | null;
};

export type ReeSeieSummary = {
  files: ReeSeieFile[];
  groups: Array<{
    fechaLiquidacion: string;
    version: string;
    settlementCode?: ReeVersion;
    settlementType: ReeSettlementType;
    settlementNumber: number;
    segmento?: string | null;
    tipo?: string | null;
    sentido?: string | null;
    records: number;
    magnitud?: string | null;
    energia?: string | null;
  }>;
  validation: {
    invalidRecords: number;
  };
};

export type ReeSeieImportResponse = Omit<ImportResponse, "results" | "files"> & {
  results: Array<{
    fileName: string;
    status: "IMPORTED" | "FAILED" | "DUPLICATE";
    file?: ReeSeieFile;
    recordsImported: number;
    validRecords: number;
    invalidRecords: number;
    duplicatedRecords: number;
    errors: Array<{
      sourceFileName: string;
      lineNumber: number;
      message: string;
    }>;
  }>;
  files: ReeSeieFile[];
};

export type Filters = {
  fecha?: string;
  fechaInicio?: string;
  fechaFin?: string;
  version?: ReeVersion;
  settlementType?: ReeSettlementType;
  settlementNumber?: number;
  brp?: string;
  brps?: string[];
  sujeto?: string;
  segmento?: string;
  codigoApunte?: string;
  codigoPrecio?: string;
  eicUpr?: string;
  skip?: number;
  take?: number;
};

export type MedperFilters = {
  fecha?: string;
  fechaInicio?: string;
  fechaFin?: string;
  version?: string;
  brp?: string;
  sujeto?: string;
  tarifa?: string;
  peaje?: string;
  upr?: string;
  codigoUnidad?: string;
  skip?: number;
  take?: number;
};

export type MedperFilterOptions = {
  versions: string[];
  months: string[];
  brps: string[];
  subjects: string[];
  qhPeajes: string[];
  qhUnits: string[];
  latestMonth: string | null;
};

export type SettlementFilterOptions = {
  versions: ReeVersion[];
  months: string[];
  brps: string[];
  subjects: string[];
  segments: string[];
  priceCodes: string[];
  settlementCodes: string[];
  eicUprs: string[];
  latestMonth: string | null;
};

export type SettlementSummary = {
  files: ReeFile[];
  hourly: SettlementGroup[];
  qh: SettlementGroup[];
  validation: {
    missingQhIntervals: Array<{
      fecha?: string | null;
      version: ReeVersion;
      settlementCode?: ReeVersion;
      settlementType?: ReeSettlementType;
      settlementNumber?: number;
      sujetoEic: string;
      eicUpr?: string | null;
      intervals: number;
      missing: number;
    }>;
    inconsistentHourlyRecords: number;
    inconsistentQhRecords: number;
  };
};

export type SettlementGroup = {
  fechaLiquidacion: string;
  version: ReeVersion;
  settlementCode?: ReeVersion;
  settlementType?: ReeSettlementType;
  settlementNumber?: number;
  segmento?: string | null;
  records: number;
  sums: {
    energiaMwh?: string | null;
    importeEur?: string | null;
    importeCalculadoEur?: string | null;
  };
};

export type CompareGroup = {
  version: ReeVersion;
  settlementCode?: ReeVersion;
  settlementType?: ReeSettlementType;
  settlementNumber?: number;
  fechaLiquidacion: string;
  segmento?: string | null;
  codigoPrecio?: string | null;
  codigoApunte?: string | null;
  records: number;
  energiaMwh?: string | null;
  importeEur?: string | null;
};

export type CompareResponse = {
  hourly: CompareGroup[];
  qh: CompareGroup[];
};

export type MedperqhRecord = {
  id: string;
  fileId: string;
  tipoArchivo: MedperFileType;
  version: string;
  fechaInicio: string;
  fechaFin: string;
  sujetoEic: string;
  fecha: string;
  timestamp: string;
  hora: number;
  cuartoHora: number;
  codigoUnidad: string;
  peaje?: string | null;
  programaEnergiaMwh?: string | null;
  perdidasMwh?: string | null;
  bcMwh?: string | null;
  pfMwh?: string | null;
  bcPfDifferenceMwh?: string | null;
  negativeEnergy: boolean;
  bcPfInconsistent: boolean;
  validationErrors?: string[] | null;
  rawPayloadJson?: Record<string, string | null>;
  sourceLineNumber: number;
  file?: MedperFile;
};

export type MedperSummary = {
  files: MedperFile[];
  monthly: Array<{
    month: string;
    version: string;
    pfMwh?: string | null;
    perdidasMwh?: string | null;
    consumoMwh?: string | null;
  }>;
  qh: Array<{
    version: string;
    codigoUnidad: string;
    records: number;
    programaEnergiaMwh?: string | null;
    perdidasMwh?: string | null;
    bcMwh?: string | null;
    pfMwh?: string | null;
  }>;
  validation: {
    missingQh: Array<{
      fecha?: string | null;
      version: string;
      sujetoEic: string;
      codigoUnidad: string;
      intervals: number;
      missing: number;
    }>;
    negativeQhRecords: number;
    inconsistentBcPfRecords: number;
    byVersion: Array<{
      version: string;
      missingQh: number;
      negativeQhRecords: number;
      inconsistentBcPfRecords: number;
    }>;
  };
};

export type MedperCurves = {
  qh: Array<{
    timestamp: string;
    programaEnergiaMwh?: string | null;
    perdidasMwh?: string | null;
    bcMwh?: string | null;
    pfMwh?: string | null;
  }>;
};

export type MedperMonthlyConsumptionRow = {
  month: string;
  version: string;
  pfMwh?: string | null;
  perdidasMwh?: string | null;
  bcMwh?: string | null;
  consumoMwh?: string | null;
  hasData?: boolean;
};

export type MedperLossRow = {
  fecha: string;
  records: number;
  perdidasMwh?: string | null;
  bcMwh?: string | null;
  pfMwh?: string | null;
};

export type MedperConciliationRow = {
  fecha: string;
  codigoUnidad: string;
  records: number;
  programaEnergiaMwh?: string | null;
  perdidasMwh?: string | null;
  bcMwh?: string | null;
  pfMwh?: string | null;
  reganecuEnergiaMwh?: string | null;
  reganecuQhEnergiaMwh?: string | null;
  reganecuImporteEur?: string | null;
  reganecuQhImporteEur?: string | null;
  diferenciaBcReganecuMwh?: string | null;
  diferenciaPfReganecuMwh?: string | null;
  diferenciaBcReganecuQhMwh?: string | null;
  diferenciaPfReganecuQhMwh?: string | null;
};

export type LiquidationAnalysisFilters = {
  version?: ReeVersion;
  fecha?: string;
};

export type LiquidationAnalysisFilterOptions = {
  versions: ReeVersion[];
  months: string[];
  latestVersionByMonth: Array<{ month: string; version: ReeVersion }>;
  latestMonth: string | null;
};

export type LiquidationAnalysisRow = {
  fecha: string;
  diaSemana: number | null;
  version: ReeVersion;
  medidasRecords: number;
  reganecuRecords: number;
  reganecuQhRecords: number;
  medidaMwh?: string | null;
  programaMwh?: string | null;
  dsvMwh?: string | null;
  dsvPct?: string | null;
  dsvAbsMwh?: string | null;
  dsvAbsPct?: string | null;
  costeDsvEur?: string | null;
  precioDsvEurMwh?: string | null;
  costeCadEur?: string | null;
  precioCadEurMwh?: string | null;
  costePc3Eur?: string | null;
  precioPc3EurMwh?: string | null;
  costeBs3Eur?: string | null;
  precioBs3EurMwh?: string | null;
  costeRad3Eur?: string | null;
  precioRad3EurMwh?: string | null;
};

export type ReeLossesFilters = {
  mes?: string;
  fechaInicio?: string;
  fechaFin?: string;
  version?: ReeVersion;
  settlementType?: ReeSettlementType;
  settlementNumber?: number;
  tipoArchivo?: ReeKFactorFileType;
  tarifa?: string;
  periodo?: string;
};

export type ReeLossesFilterOptions = {
  versions: ReeVersion[];
  months: string[];
  tarifas: string[];
  periodos: string[];
  latestMonth: string | null;
};

export type ReeLossesKpis = {
  perdidaMedia: number | null;
  perdidaMaxima: number | null;
  perdidaMinima: number | null;
  desviacionMediaVsBoe: number | null;
  diasAnomalos: number;
  registrosIncompletos: number;
  huecosDetectados: number;
  archivosProcesados: number;
  versionActivaUtilizada: string | null;
};

export type ReeLossesRow = {
  id: string;
  fecha: string;
  hora: number;
  cuartohora: number;
  tarifa: string;
  periodo: string;
  perdidaBoe: number | null;
  factorKAplicado: number;
  perdidaFinal: number | null;
  diferenciaVsBoe: number | null;
  diferenciaPct: number | null;
  tipoFicheroUtilizado: ReeKFactorFileType;
  version: ReeVersion;
  settlementCode?: ReeVersion;
  settlementType?: ReeSettlementType;
  settlementNumber?: number;
  versionBoe: string | null;
  kestimValorK: number | null;
  krealValorK: number | null;
  anomalies: string[];
};

export type ReeLossesReport = {
  filters: ReeLossesFilters & {
    fechaInicio: string | null;
    fechaFin: string | null;
  };
  kpis: ReeLossesKpis;
  rows: ReeLossesRow[];
  anomalies: string[];
  gaps: {
    totalMissing: number;
    days: Array<{
      fecha: string;
      version: ReeVersion;
      tarifa: string;
      expected: number;
      present: number;
      missing: number;
    }>;
  };
};

export type ReeLossesAnnualSummaryRow = {
  mes: string;
  version: ReeVersion;
  tarifa: string;
  periodo: string;
  perdidaBoe: number | null;
  perdidaFinal: number | null;
  diferenciaVsBoe: number | null;
  diferenciaPct: number | null;
  records: number;
};

export type ReeLossesHeatmapSummaryRow = {
  fecha: string;
  hora: number;
  perdidaFinal: number | null;
};

export type ReeLossesVersionComparisonRow = {
  label: "BOE" | ReeVersion;
  value: number | null;
  records: number;
};

export type ReeLossesAnalyticsSummary = {
  latestMonth: string | null;
  latestVersion: ReeVersion | null;
  months: string[];
  latestVersionByMonth: Array<{ mes: string; version: ReeVersion }>;
  annualPeriodRows: ReeLossesAnnualSummaryRow[];
  heatmapRows: ReeLossesHeatmapSummaryRow[];
  versionComparison: ReeLossesVersionComparisonRow[];
};

const API_URL = resolveApiUrl();
const REQUEST_TIMEOUT_MS = 60000;
const AUTH_STORAGE_KEY = "ree-auditor-auth";

export type AuthSession = {
  token: string;
  user: string;
  expiresAt: string;
};

function resolveApiUrl() {
  const configured = import.meta.env.VITE_API_URL?.trim();
  if (configured && configured !== "auto") {
    return configured;
  }

  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:3000`;
  }

  return "http://localhost:3000";
}

export async function listImports(query: Pick<Filters, "skip" | "take"> = {}): Promise<ReeFile[]> {
  return getJson(`/imports${toQuery(query)}`);
}

export async function getReeDownloadCenterSummary(): Promise<ReeDownloadCenterSummaryRow[]> {
  const [base, seie] = await Promise.all([
    getJson<ReeDownloadCenterSummaryRow[]>(`/imports/download-center-summary`),
    getJson<ReeDownloadCenterSummaryRow[]>(`/ree-seie/download-center-summary`)
  ]);
  return [...base, ...seie];
}

export async function downloadReeLqLiquicomun(date: string): Promise<ReeLqDownloadResult> {
  return sendJson(`/ree-esios-private/lq/liquicomun/download${toQuery({ date })}`, "POST", "Descargando liquicomun REE/eSIOS", REQUEST_TIMEOUT_MS * 6);
}

export async function downloadReeLqLiquiEmpresa(date: string, owner = "STROM"): Promise<ReeLqDownloadResult> {
  return sendJson(`/ree-esios-private/lq/liqui-empresa/download${toQuery({ date, owner })}`, "POST", "Descargando liquidacion empresa REE/eSIOS", REQUEST_TIMEOUT_MS * 6);
}

export async function syncReeLqLiquicomunRange(from: string, to: string, settlementFilter: ReeLqSettlementFilter = "ALL"): Promise<ReeLqSyncRangeResult> {
  return sendJson(`/ree-esios-private/lq/liquicomun/sync-range`, "POST", "Sincronizando liquicomun REE/eSIOS", REQUEST_TIMEOUT_MS * 30, { from, to, settlementFilter });
}

export async function syncReeLqLiquiEmpresaRange(from: string, to: string, owner = "STROM", settlementFilter: ReeLqSettlementFilter = "ALL"): Promise<ReeLqSyncRangeResult> {
  return sendJson(`/ree-esios-private/lq/liqui-empresa/sync-range`, "POST", "Sincronizando liquidacion empresa REE/eSIOS", REQUEST_TIMEOUT_MS * 30, { from, to, owner, settlementFilter });
}

export async function getReeLqMonthlyMatrix(from: string, to: string, owner = "STROM"): Promise<ReeLqMonthlyMatrixResponse> {
  return getJson(`/ree-esios-private/lq/monthly-matrix${toQuery({ from, to, owner })}`);
}

export async function getReeLqZipCatalog(monthsBack = 15, owner = "STROM", all = false): Promise<ReeLqMonthlyMatrixResponse> {
  return getJson(`/ree-esios-private/lq/zip-catalog${toQuery({ monthsBack: all ? undefined : monthsBack, owner, all: all ? true : undefined })}`);
}

export async function downloadReeLqMonthlyPair(input: {
  from: string;
  to: string;
  month: string;
  settlement: ReeLqSettlement;
  owner?: string;
  liquicomun?: boolean;
  liquiEmpresa?: boolean;
}): Promise<ReeLqMonthlyPairDownloadBlob> {
  return withGlobalLoading(async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS * 30);
    try {
      const response = await fetch(`${API_URL}/ree-esios-private/lq/monthly-pair/download`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          ...authHeaders(),
          "X-User": getAuditUser(),
          "Content-Type": "application/json"
        },
        body: JSON.stringify(input)
      });
      if (!response.ok) {
        handleUnauthorized(response);
        throw new Error(await readError(response, "Error descargando liquidaciones REE/eSIOS."));
      }
      return {
        blob: await response.blob(),
        fileName: filenameFromDisposition(response.headers.get("Content-Disposition")) ?? `REE_ESIOS_LQ_${input.settlement}_${input.month.replace("-", "")}_${input.owner ?? "STROM"}.zip`
      };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new Error("Tiempo de espera agotado descargando liquidaciones REE/eSIOS.");
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }, { label: "Descargando liquidaciones REE/eSIOS" });
}

export async function processReeLqMonthlyPair(input: {
  from: string;
  to: string;
  month: string;
  settlement: ReeLqSettlement;
  owner?: string;
  liquicomun?: boolean;
  liquiEmpresa?: boolean;
}): Promise<{
  source: "REE_ESIOS";
  service: "ServicioLQ";
  from: string;
  to: string;
  month: string;
  settlement: ReeLqSettlement;
  settlementCode: ReeLqSettlement;
  settlementType: ReeSettlementType;
  settlementNumber: number;
  settlementLabel: "Avance" | "Cierre";
  owner: string;
  missing: string[];
  count: number;
  results: ReeLqDownloadResult[];
}> {
  return sendJson(`/ree-esios-private/lq/monthly-pair/process`, "POST", "Procesando liquidacion REE/eSIOS", REQUEST_TIMEOUT_MS * 30, input);
}

export async function downloadReeLqZipCatalogPair(input: {
  month: string;
  settlement: ReeLqSettlement;
  owner?: string;
  liquicomun?: boolean;
  liquiEmpresa?: boolean;
}): Promise<ReeLqMonthlyPairDownloadBlob> {
  return withGlobalLoading(async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS * 4);
    try {
      const response = await fetch(`${API_URL}/ree-esios-private/lq/zip-catalog/download`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          ...authHeaders(),
          "X-User": getAuditUser(),
          "Content-Type": "application/json"
        },
        body: JSON.stringify(input)
      });
      if (!response.ok) {
        handleUnauthorized(response);
        throw new Error(await readError(response, "Error descargando ZIP local de liquidaciones REE/eSIOS."));
      }
      return {
        blob: await response.blob(),
        fileName: filenameFromDisposition(response.headers.get("Content-Disposition")) ?? `REE_ESIOS_LQ_${input.settlement}_${input.month.replace("-", "")}_${input.owner ?? "STROM"}.zip`
      };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new Error("Tiempo de espera agotado descargando ZIP local de liquidaciones REE/eSIOS.");
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }, { label: "Descargando ZIP local REE/eSIOS" });
}

export async function getReeLqAutomationConfig(): Promise<ReeLqAutomationConfig> {
  return getJson(`/ree-esios-private/lq/automation`);
}

export async function saveReeLqAutomationConfig(config: Partial<ReeLqAutomationConfig>): Promise<ReeLqAutomationConfig> {
  return sendJson(`/ree-esios-private/lq/automation`, "PUT", "Guardando automatismo REE/eSIOS", REQUEST_TIMEOUT_MS, config);
}

export async function runReeLqAutomationNow(): Promise<ReeLqAutomationRunResponse> {
  return sendJson(`/ree-esios-private/lq/automation/run`, "POST", "Ejecutando automatismo REE/eSIOS", REQUEST_TIMEOUT_MS * 30, {});
}

export async function getReeLqAutomationRuns(take = 10): Promise<ReeLqAutomationRunHistoryRow[]> {
  return getJson(`/ree-esios-private/lq/automation/runs${toQuery({ take })}`);
}

export async function login(username: string, password: string): Promise<AuthSession> {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password })
  });
  if (!response.ok) {
    throw new Error(await readError(response, "No se pudo iniciar sesion."));
  }

  const session = (await response.json()) as AuthSession;
  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  window.localStorage.setItem("ree-auditor-user", session.user);
  return session;
}

export function logout() {
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
  window.localStorage.removeItem("ree-auditor-user");
}

export function getStoredAuthSession() {
  const text = window.localStorage.getItem(AUTH_STORAGE_KEY);
  if (!text) {
    return undefined;
  }

  const session = parseJson(text) as Partial<AuthSession> | undefined;
  if (!session?.token || !session.user || !session.expiresAt || new Date(session.expiresAt).getTime() <= Date.now()) {
    logout();
    return undefined;
  }

  return session as AuthSession;
}

export async function getImportFileDetail(id: string): Promise<ImportHistoryDetail> {
  return getJson(`/imports/${encodeURIComponent(id)}/detail`);
}

export async function getImportFileLogs(id: string): Promise<ImportHistoryLogs> {
  return getJson(`/imports/${encodeURIComponent(id)}/logs`);
}

export async function getImportFileErrorsCsv(id: string): Promise<string> {
  return withGlobalLoading(async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS * 2);
    try {
      const response = await fetch(`${API_URL}/imports/${encodeURIComponent(id)}/errors`, {
        signal: controller.signal,
        headers: authHeaders()
      });
      if (!response.ok) {
        handleUnauthorized(response);
        throw new Error(await readError(response, "Error descargando errores."));
      }

      return response.text();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new Error("Tiempo de espera agotado descargando errores.");
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }, { label: "Descargando errores" });
}

export async function reprocessImportFile(id: string): Promise<ImportResponse | MedperImportResponse> {
  return sendJson(`/imports/${encodeURIComponent(id)}/reprocess`, "POST", "Reprocesando carga", REQUEST_TIMEOUT_MS * 4);
}

export async function deleteImportFile(id: string): Promise<DeleteImportFileResponse> {
  return sendJson(`/imports/${encodeURIComponent(id)}`, "DELETE", "Eliminando carga");
}

export async function uploadReganecuFiles(
  files: File[],
  onProgress?: (progress: number) => void,
  options: UploadOptions = {}
): Promise<ImportResponse> {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file, file.name);
  }

  return sendMultipart(`${API_URL}/imports/reganecu${toQuery({ overwrite: options.overwrite ? "true" : undefined })}`, formData, onProgress);
}

export async function uploadMedperFiles(
  files: File[],
  onProgress?: (progress: number) => void,
  options: UploadOptions = {}
): Promise<MedperImportResponse> {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file, file.name);
  }

  return sendMultipart<MedperImportResponse>(`${API_URL}/imports/medper${toQuery({ overwrite: options.overwrite ? "true" : undefined })}`, formData, onProgress);
}

export async function uploadReeLossesFiles(files: File[], onProgress?: (progress: number) => void): Promise<ReeLossesImportResponse> {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file, file.name);
  }

  return sendMultipart<ReeLossesImportResponse>(`${API_URL}/ree-losses/import`, formData, onProgress);
}

export async function uploadReeSeieFiles(
  files: File[],
  onProgress?: (progress: number) => void,
  options: UploadOptions = {}
): Promise<ReeSeieImportResponse> {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file, file.name);
  }

  return sendMultipart<ReeSeieImportResponse>(`${API_URL}/ree-seie/import${toQuery({ overwrite: options.overwrite ? "true" : undefined })}`, formData, onProgress);
}

export async function listReganecu(filters: Filters): Promise<A1Record[]> {
  return getJson(`/reganecu${toQuery(filters)}`);
}

export async function listReganecuQh(filters: Filters): Promise<A1Record[]> {
  return getJson(`/reganecu-qh${toQuery(filters)}`);
}

export async function listReeSeieFiles(query: Pick<ReeSeieFilters, "skip" | "take"> = {}): Promise<ReeSeieFile[]> {
  return getJson(`/ree-seie/files${toQuery(query)}`);
}

export async function getReeSeieFilterOptions(): Promise<ReeSeieFilterOptions> {
  return getJson(`/ree-seie/filters`);
}

export async function getReeSeieSummary(filters: ReeSeieFilters): Promise<ReeSeieSummary> {
  return getJson(`/ree-seie/summary${toQuery(filters)}`);
}

export async function listReeSeieRecords(filters: ReeSeieFilters): Promise<ReeSeieRecord[]> {
  return getJson(`/ree-seie/records${toQuery(filters)}`);
}

export async function downloadReeSeieExport(filters: ReeSeieFilters = {}, format: "csv" | "xlsx"): Promise<Blob> {
  return withGlobalLoading(async () => {
    const response = await fetch(`${API_URL}/ree-seie/export${toQuery({ ...filters, format })}`, { headers: authHeaders() });
    if (!response.ok) {
      handleUnauthorized(response);
      throw new Error(await readError(response, "Error exportando SEIE."));
    }
    return response.blob();
  }, { label: "Exportando SEIE" });
}

export async function getSettlementSummary(filters: Filters): Promise<SettlementSummary> {
  return getJson(`/settlements/summary${toQuery(filters)}`);
}

export async function getSettlementFilterOptions(): Promise<SettlementFilterOptions> {
  return getJson(`/settlements/filters`);
}

export async function compareVersions(filters: Filters): Promise<CompareResponse> {
  return getJson(`/settlements/compare-versions${toQuery(filters)}`);
}

export async function listMedperFiles(query: Pick<MedperFilters, "skip" | "take"> = {}): Promise<MedperFile[]> {
  return getJson(`/medper/files${toQuery(query)}`);
}

export async function getMedperFilterOptions(filters: MedperFilters = {}): Promise<MedperFilterOptions> {
  return getJson(`/medper/filters${toQuery(filters)}`);
}

export async function getMedperSummary(filters: MedperFilters): Promise<MedperSummary> {
  return getJson(`/medper/summary${toQuery(filters)}`);
}

export async function listMedperqh(filters: MedperFilters): Promise<MedperqhRecord[]> {
  return getJson(`/medper/qh${toQuery(filters)}`);
}

export async function getMedperCurves(filters: MedperFilters): Promise<MedperCurves> {
  return getJson(`/medper/curves${toQuery(filters)}`);
}

export async function getMedperMonthlyConsumption(): Promise<MedperMonthlyConsumptionRow[]> {
  return getJson(`/medper/monthly-consumption`);
}

export async function getMedperLosses(filters: MedperFilters): Promise<MedperLossRow[]> {
  return getJson(`/medper/losses${toQuery(filters)}`);
}

export async function getMedperConciliation(filters: MedperFilters): Promise<MedperConciliationRow[]> {
  return getJson(`/medper/conciliation${toQuery(filters)}`);
}

export async function getLiquidationAnalysisFilterOptions(): Promise<LiquidationAnalysisFilterOptions> {
  return getJson(`/liquidation-analysis/filters`);
}

export async function getLiquidationAnalysisReport(filters: LiquidationAnalysisFilters): Promise<LiquidationAnalysisRow[]> {
  return getJson(`/liquidation-analysis/report${toQuery(filters)}`);
}

export async function getReeLossesFilterOptions(): Promise<ReeLossesFilterOptions> {
  return getJson(`/ree-losses/filters`);
}

export async function getReeLossesAnalyticsSummary(): Promise<ReeLossesAnalyticsSummary> {
  return getJson(`/ree-losses/analytics-summary`);
}

export async function listReeLossesImports(query: { skip?: number; take?: number } = {}): Promise<ReeLossesImportFile[]> {
  return getJson(`/ree-losses/imports${toQuery(query)}`);
}

export async function getReeLossesReport(filters: ReeLossesFilters): Promise<ReeLossesReport> {
  return getJson(`/ree-losses/report${toQuery(filters)}`);
}

export async function getOmieProgramaMercadoDiario(fecha: string, uOfertante = "STROC01"): Promise<OmieProgramaResponse> {
  return getJson(`/omie/programas/mercado-diario${toQuery({ fecha, uOfertante })}`);
}

export async function getOmieProgramaIntradiario(fecha: string, sesion: string, uOfertante = "STROC01"): Promise<OmieProgramaResponse> {
  return getJson(`/omie/programas/intradiario${toQuery({ fecha, sesion, uOfertante })}`);
}

export async function getOmieProgramasEvolucion(fecha: string, uOfertante = "STROC01"): Promise<OmieProgramaEvolucionResponse> {
  return getJson(`/omie/programas/evolucion${toQuery({ fecha, uOfertante })}`);
}

export async function getOmieDescargasControl(filters: OmieDownloadControlFilters = {}): Promise<OmieDownloadControlRow[]> {
  return getJson(`/omie/descargas/control${toQuery(filters)}`);
}

export async function getOmieDescargaDetalle(id: string): Promise<OmieDownloadDetail> {
  return getJson(`/omie/descargas/control/${encodeURIComponent(id)}/detalle`);
}

export async function executeOmieDescarga(request: OmieDownloadExecuteRequest, force = false, skipProcessed = true, alwaysDownloadCodes?: OmieDownloadCodigo[], pendingDeliveryCodes?: Array<"4121" | "4125" | "5219">): Promise<OmieDownloadExecuteResponse> {
  return sendJson(
    `/omie/descargas/ejecutar${force ? `?force=true&skipProcessed=${skipProcessed}${alwaysDownloadCodes ? `&alwaysDownloadCodes=${encodeURIComponent(alwaysDownloadCodes.join(","))}` : ""}${pendingDeliveryCodes ? `&pendingDeliveryCodes=${encodeURIComponent(pendingDeliveryCodes.join(","))}` : ""}` : ""}`,
    "POST",
    force ? "Redescargando consulta OMIE" : "Descargando consulta OMIE",
    REQUEST_TIMEOUT_MS * 6,
    request
  );
}

export async function executeOmieDescargaDiaria(fecha: string, force = false, skipProcessed = true, alwaysDownloadCodes?: OmieDownloadCodigo[]): Promise<OmieBatchJob> {
  return sendJson(
    `/omie/descargas/ejecutar-dia${force ? `?force=true&skipProcessed=${skipProcessed}${alwaysDownloadCodes ? `&alwaysDownloadCodes=${encodeURIComponent(alwaysDownloadCodes.join(","))}` : ""}` : ""}`,
    "POST",
    force ? "Redescargando día OMIE" : "Descargando día OMIE",
    REQUEST_TIMEOUT_MS,
    { fecha }
  );
}

export async function getOmieAutomationConfig(): Promise<OmieAutomationConfig> {
  return getJson(`/omie/descargas/automatizacion`);
}

export async function getOmieBatchJob(id: string): Promise<OmieBatchJob> {
  return getJson(`/omie/descargas/jobs/${encodeURIComponent(id)}`, true);
}

export async function getLatestOmieBatchJob(): Promise<OmieBatchJob | null> {
  return getJson(`/omie/descargas/jobs/latest`, true);
}

export async function getOmieBatchJobs(): Promise<OmieBatchJobListItem[]> {
  return getJson(`/omie/descargas/jobs`, true);
}

export async function getOmieEnvironment(): Promise<OmieEnvironmentStatus> {
  return getJson("/omie/environment");
}

export type OmieMinimumStatus = {
  environment: "TEST" | "PROD";
  code: string;
  configured: boolean;
  minimumSource?: "OMIE_8101" | "LOCAL_CONTROL_FLOOR" | "NO_OMIE_RULE";
  agentMs?: number;
  certMs?: number;
  obtainedAt?: string;
  nextAllowedAt: string | null;
  pendingResponse?: boolean;
  rulesStale?: boolean;
  refreshState?: "idle" | "updating" | "failed";
  refreshRetryAt?: string | null;
  refreshError?: string | null;
  invalidReason?: string | null;
  exclusion?: { enabled: boolean; configured?: boolean; snapshotAt?: string | null; rulesStale?: boolean;
    nextAllowedAt?: string | null; refreshState?: "idle" | "updating" | "failed";
    refreshRetryAt?: string | null; refreshError?: string | null };
};

export async function getOmieMinimumStatus(code: OmieDownloadCodigo): Promise<OmieMinimumStatus> {
  return getJson(`/omie/minimums/${encodeURIComponent(code)}`);
}

export type OmieRestrictionSnapshot = {
  environment: "TEST" | "PROD";
  queryCode: "8100" | "8101";
  readAtUtc: string;
  obtainedAtUtc: string | null;
  ageMs: number | null;
  rowCount: number;
  maxAgeSeconds: number | null;
  policyState: "SIN_SNAPSHOT" | "SIN_POLITICA" | "VIGENTE" | "CADUCADO";
  controlActive: boolean;
  refreshActive: boolean;
  refreshStatus: "DESACTIVADO" | "ACTUALIZANDO" | "ERROR_EN_PAUSA" | "ULTIMO_INTENTO_FALLIDO" | "EN_ESPERA";
  localTimeZone: string | null;
  omieTimeZone: null;
  omieBoundaryPolicy: null;
  rows: Array<{ code: string; title: string | null; hourStart: string; hourEnd: string; accessType: string } |
    { code: string; title: string | null; agentMs: number; certMs: number }>;
};

export async function getOmieRestrictionSnapshot(code: "8100" | "8101"): Promise<OmieRestrictionSnapshot> {
  return getJson(`/omie/restrictions/${code}`);
}

export async function saveOmieAutomationConfig(config: Partial<OmieAutomationConfig>): Promise<OmieAutomationConfig> {
  return sendJson(`/omie/descargas/automatizacion`, "PUT", "Guardando automatismo OMIE", REQUEST_TIMEOUT_MS, config);
}

export async function executeOmieAutomation(daysBack: number, skipProcessed = true, alwaysDownloadCodes?: OmieDownloadCodigo[]): Promise<OmieBatchJob> {
  return sendJson(`/omie/descargas/automatizacion/ejecutar`, "POST", "Encolando automatismo OMIE", REQUEST_TIMEOUT_MS, {
    session: "00:00",
    daysBack,
    skipProcessed,
    alwaysDownloadCodes
  });
}

export async function reprocessOmieDescarga(id: string): Promise<OmieDownloadExecuteResponse> {
  return sendJson(`/omie/descargas/control/${encodeURIComponent(id)}/reprocesar`, "POST", "Reprocesando descarga OMIE", REQUEST_TIMEOUT_MS * 6);
}

export async function redownloadOmieDescarga(id: string, skipProcessed = true, alwaysDownloadCodes?: OmieDownloadCodigo[]): Promise<OmieDownloadExecuteResponse> {
  const codes = alwaysDownloadCodes ? `&alwaysDownloadCodes=${encodeURIComponent(alwaysDownloadCodes.join(","))}` : "";
  return sendJson(`/omie/descargas/control/${encodeURIComponent(id)}/redescargar?skipProcessed=${skipProcessed}${codes}`, "POST", "Redescargando OMIE", REQUEST_TIMEOUT_MS * 6);
}

export async function getOmiePrecios(fecha: string): Promise<OmiePreciosResponse> {
  return getJson(`/omie/precios${toQuery({ fecha })}`);
}

export async function getOmieAnalisisMensual(year: number | string, month: number | string): Promise<OmieAnalisisMensualResponse> {
  return getJson(`/omie/analisis/mensual${toQuery({ year, month })}`);
}

export async function getOmieComprobacionLiquidaciones(year: number | string, month: number | string): Promise<OmieComprobacionLiquidacionesResponse> {
  return getJson(`/omie/analisis/comprobacion-liquidaciones${toQuery({ year, month })}`);
}

export async function getOmieGuaranteeCalculator(referenceDate: string): Promise<GuaranteeCalculatorResponse> {
  return getJson(`/omie/guarantees/calculator${toQuery({ referenceDate })}`);
}

export async function downloadOmieGuaranteeCalculator(referenceDate: string): Promise<Blob> {
  return withGlobalLoading(async () => {
    const response = await fetch(`${API_URL}/omie/guarantees/calculator/export${toQuery({ referenceDate })}`, { headers: authHeaders() });
    if (!response.ok) {
      handleUnauthorized(response);
      throw new Error(await readError(response, "Error exportando calculadora de garantias."));
    }
    return response.blob();
  }, { label: "Exportando garantias OMIE" });
}

export async function saveOmieDepositedGuarantee(date: string, amount: number | null): Promise<{ date: string; amount: number | null; updatedAt: string }> {
  return sendJson(`/omie/guarantees/deposited`, "PUT", "Guardando garantias depositadas", REQUEST_TIMEOUT_MS, {
    date,
    amount
  });
}

export async function saveOmiePrepaidPayment(date: string, amount: number | null): Promise<{ date: string; amount: number | null; prepaidPayment: number | null; updatedAt: string }> {
  return sendJson(`/omie/guarantees/prepaid`, "PUT", "Guardando pago anticipado", REQUEST_TIMEOUT_MS, {
    date,
    amount
  });
}

export async function saveOmieLiquidationInvoice(fecha: string, facturaCompra: number | null, facturaVenta: number | null): Promise<OmieLiquidationInvoiceResponse> {
  return sendJson(`/omie/analisis/comprobacion-liquidaciones/factura`, "POST", "Guardando factura OMIE", REQUEST_TIMEOUT_MS, {
    fecha,
    facturaCompra,
    facturaVenta
  });
}

export async function getOmieTransactionsHistorico(filters: OmieTransactionDownloadFilters = {}): Promise<OmieTransactionHistoricoResponse> {
  return getJson(`/omie/transacciones/historico${toQuery(filters)}`);
}

export async function getOmieTransactionStagingRows(downloadId: string, take = 100): Promise<OmieTransactionStagingRowsResponse> {
  return getJson(`/omie/transacciones/historico/${encodeURIComponent(downloadId)}/filas${toQuery({ take })}`);
}

export async function getEsiosConfig(): Promise<EsiosConfig> {
  return getJson(`/esios/config`);
}

export async function saveEsiosConfig(config: Partial<EsiosConfig> & { apiToken?: string }): Promise<EsiosConfig> {
  return sendJson(`/esios/config`, "PUT", "Guardando configuracion ESIOS", REQUEST_TIMEOUT_MS, config);
}

export async function testEsiosConnection(): Promise<EsiosConnectionResult> {
  return sendJson(`/esios/test-connection`, "POST", "Probando conexion ESIOS", REQUEST_TIMEOUT_MS * 2);
}

export async function getEsiosIndicators(): Promise<EsiosIndicator[]> {
  return getJson(`/esios/indicators`);
}

export async function getEsiosIndicatorValues(indicatorId: number, filters: EsiosValuesFilters = {}): Promise<EsiosValuesResponse> {
  return getJson(`/esios/indicators/${encodeURIComponent(indicatorId)}/values${toQuery(filters)}`);
}

export async function syncEsiosIndicators(): Promise<EsiosSyncIndicatorsResponse> {
  return sendJson(`/esios/indicators/sync`, "POST", "Sincronizando catalogo ESIOS", REQUEST_TIMEOUT_MS * 4);
}

export async function getEsiosDemandForecast(filters: EsiosValuesFilters = {}): Promise<EsiosValuesResponse> {
  return getJson(`/esios/demanda-prevista${toQuery(filters)}`);
}

export async function downloadEsiosDemandForecast(startDate: string, endDate: string): Promise<EsiosDownloadSummary> {
  return downloadEsiosIndicator(460, startDate, endDate);
}

export async function downloadEsiosIndicator(indicatorId: number, startDate: string, endDate: string): Promise<EsiosDownloadSummary> {
  return sendJson(
    `/esios/indicators/${encodeURIComponent(indicatorId)}/download`,
    "POST",
    "Descargando ESIOS",
    REQUEST_TIMEOUT_MS * 6,
    { startDate, endDate }
  );
}

export async function getEsiosDownloadLogs(query: { indicatorId?: number; skip?: number; take?: number } = {}): Promise<EsiosDownloadLogsResponse> {
  return getJson(`/esios/download-logs${toQuery(query)}`);
}

export async function getEsiosSeriesAutomationConfig(): Promise<EsiosSeriesAutomationConfig> {
  return getJson(`/esios/series-automation`);
}

export async function saveEsiosSeriesAutomationConfig(config: Partial<EsiosSeriesAutomationConfig>): Promise<EsiosSeriesAutomationConfig> {
  return sendJson(`/esios/series-automation`, "PUT", "Guardando automatismo ESIOS", REQUEST_TIMEOUT_MS, config);
}

export async function runEsiosSeriesAutomation(): Promise<EsiosSeriesAutomationRunResponse> {
  return sendJson(`/esios/series-automation/run`, "POST", "Ejecutando automatismo ESIOS", REQUEST_TIMEOUT_MS * 10);
}

export async function getEsiosInitialProfiles(filters: EsiosProfilesFilters = {}): Promise<EsiosInitialProfilesResponse> {
  return getJson(`/esios/profiles/initial${toQuery(filters)}`);
}

export async function getEsiosProfilesSummary(year: number | string): Promise<EsiosProfilesSummary> {
  return getJson(`/esios/profiles/summary/${encodeURIComponent(year)}`);
}

export async function getEsiosProfileCoefficients(year: number | string): Promise<EsiosProfileCoefficient[]> {
  return getJson(`/esios/profiles/coefficients/${encodeURIComponent(year)}`);
}

export async function saveEsiosProfileCoefficients(year: number | string, coefficients: EsiosProfileCoefficient[]): Promise<EsiosProfileCoefficient[]> {
  return sendJson(`/esios/profiles/coefficients/${encodeURIComponent(year)}`, "PUT", "Guardando coeficientes ESIOS", REQUEST_TIMEOUT_MS, { coefficients });
}

export async function getEsiosProfileUploads(query: { year?: number | string; skip?: number; take?: number } = {}): Promise<EsiosProfilesUploadsResponse> {
  return getJson(`/esios/profiles/uploads${toQuery(query)}`);
}

export async function calculateEsiosIntermediateProfiles(year: number | string): Promise<{ summary: EsiosProfileIntermediateSummary; rowsProcessed: number; tariffsProcessed: number }> {
  return sendJson<{ summary: EsiosProfileIntermediateSummary; rowsProcessed: number; tariffsProcessed: number }>(
    `/esios/profiles/intermediate/${encodeURIComponent(year)}/calculate`,
    "POST",
    "Calculando perfiles intermedios",
    REQUEST_TIMEOUT_MS * 8
  );
}

export async function getEsiosIntermediateProfiles(filters: EsiosProfilesFilters = {}): Promise<EsiosProfileIntermediatesResponse> {
  return getJson(`/esios/profiles/intermediate${toQuery(filters)}`);
}

export async function getEsiosIntermediateProfilesSummary(year: number | string): Promise<EsiosProfileIntermediateSummary> {
  return getJson(`/esios/profiles/intermediate/summary/${encodeURIComponent(year)}`);
}

export async function getEsiosProfileCalculationLogs(query: { year?: number | string; skip?: number; take?: number } = {}): Promise<EsiosProfileCalculationLogsResponse> {
  return getJson(`/esios/profiles/intermediate/logs${toQuery(query)}`);
}

export async function uploadEsiosProfiles(file: File, year: number | string, replace = false, onProgress?: (progress: number) => void): Promise<EsiosProfilesUploadResponse> {
  const formData = new FormData();
  formData.append("file", file, file.name);
  return sendMultipart<EsiosProfilesUploadResponse>(`${API_URL}/esios/profiles/upload${toQuery({ year, replace: replace ? "true" : undefined })}`, formData, onProgress);
}

export async function getEsiosReeFinalDemandUploads(query: { year?: number | string; month?: number | string; day?: number | string; skip?: number; take?: number } = {}): Promise<EsiosReeFinalDemandUploadsResponse> {
  return getJson(`/esios/profiles/final-demand/uploads${toQuery(query)}`);
}

export async function uploadEsiosReeFinalDemand(
  file: File,
  year: number | string,
  month: number | string,
  replace = false,
  onProgress?: (progress: number) => void,
  day?: number | string
): Promise<EsiosReeFinalDemandUploadResponse> {
  const formData = new FormData();
  formData.append("file", file, file.name);
  return sendMultipart<EsiosReeFinalDemandUploadResponse>(`${API_URL}/esios/profiles/final-demand/upload${toQuery({ year, month, day, replace: replace ? "true" : undefined })}`, formData, onProgress);
}

export async function getEsiosReeFinalProfileUploads(query: { year?: number | string; month?: number | string; skip?: number; take?: number } = {}): Promise<EsiosReeFinalProfileUploadsResponse> {
  return getJson(`/esios/profiles/final-profiles/uploads${toQuery(query)}`);
}

export async function uploadEsiosReeFinalProfiles(
  file: File,
  year: number | string,
  month: number | string,
  replace = false,
  onProgress?: (progress: number) => void
): Promise<EsiosReeFinalProfileUploadResponse> {
  const formData = new FormData();
  formData.append("file", file, file.name);
  return sendMultipart<EsiosReeFinalProfileUploadResponse>(`${API_URL}/esios/profiles/final-profiles/upload${toQuery({ year, month, replace: replace ? "true" : undefined })}`, formData, onProgress);
}

export async function getMercadoIndicatorMapping(): Promise<MercadoIndicatorMappingRow[]> {
  return getJson(`/mercado/indicator-mapping`);
}

export async function refreshMercadoIndicatorMapping(): Promise<MercadoIndicatorMappingRow[]> {
  return sendJson(`/mercado/indicator-mapping/refresh`, "POST", "Actualizando mapping Mercado", REQUEST_TIMEOUT_MS);
}

export async function confirmMercadoIndicatorMapping(request: { variable: string; indicatorId: number; geoId?: number | null; geoKey?: number | null }): Promise<{
  confirmed: unknown;
  mapping: MercadoIndicatorMappingRow | null;
}> {
  return sendJson(`/mercado/indicator-mapping/confirm`, "POST", "Confirmando mapping Mercado", REQUEST_TIMEOUT_MS, request);
}

export async function getMercadoDataset(filters: { fechaDesde: string; fechaHasta: string; geoId?: number | string; take?: number | string }): Promise<MercadoDatasetResponse> {
  return getJson(`/mercado/dataset${toQuery(filters)}`);
}

export async function getMercadoDatasetValidation(filters: { fechaDesde: string; fechaHasta: string; geoId?: number | string }): Promise<MercadoDatasetValidationResponse> {
  return getJson(`/mercado/dataset/validation${toQuery(filters)}`);
}

export async function getPricingBaseTable(filters: PricingBaseFilters = {}): Promise<PricingBaseResponse> {
  return getJson(`/pricing-base/table${toQuery({
    ...filters,
    incluirFechaReferencia: filters.incluirFechaReferencia === undefined ? undefined : String(filters.incluirFechaReferencia)
  })}`);
}

export async function getPricingCalculatorManualValues(): Promise<PricingCalculatorManualValue[]> {
  return getJson(`/pricing-base/calculator/manual-values`);
}

export async function savePricingCalculatorManualValue(input: Omit<PricingCalculatorManualValue, "updatedAt">): Promise<PricingCalculatorManualValue> {
  return sendJson(`/pricing-base/calculator/manual-values`, "POST", "Guardando valor del calculador", REQUEST_TIMEOUT_MS, input);
}

export async function downloadPricingBaseExport(filters: PricingBaseFilters = {}, format: "csv" | "xls"): Promise<Blob> {
  return withGlobalLoading(async () => {
    const response = await fetch(`${API_URL}/pricing-base/export.${format}${toQuery({
      ...filters,
      incluirFechaReferencia: filters.incluirFechaReferencia === undefined ? undefined : String(filters.incluirFechaReferencia)
    })}`, { headers: authHeaders() });
    if (!response.ok) {
      handleUnauthorized(response);
      throw new Error(await readError(response, "Error exportando tabla base de pricing."));
    }
    return response.blob();
  }, { label: "Exportando pricing" });
}

export async function getPricingMeff(filters: PricingMeffFilters = {}): Promise<PricingMeffResponse> {
  return getJson(`/pricing/meff${toQuery(filters)}`);
}

export async function getPricingMeffHistory(cod: string): Promise<PricingMeffHistoryResponse> {
  return getJson(`/pricing/meff/${encodeURIComponent(cod)}/history`);
}

export async function uploadPricingMeffFile(file: File, onProgress?: (progress: number) => void): Promise<PricingMeffImportResponse> {
  const formData = new FormData();
  formData.append("file", file, file.name);
  return sendMultipart<PricingMeffImportResponse>(`${API_URL}/pricing/meff/import`, formData, onProgress);
}

export async function getGasMibgasPrices(filters: GasMibgasFilters = {}): Promise<GasMibgasPricesResponse> {
  return getJson(`/gas/mibgas/prices${toQuery(filters)}`);
}

export async function getGasMibgasManualPrices(filters: {
  deliveryFrom?: string;
  deliveryTo?: string;
  product?: string[];
  placeOfDelivery?: string[];
  area?: string[];
  skip?: number;
  take?: number;
} = {}): Promise<GasMibgasManualPricesResponse> {
  return getJson(`/gas/mibgas/manual-prices${toQuery(filters)}`);
}

export async function saveGasMibgasManualPrice(input: GasMibgasManualPriceInput): Promise<GasMibgasManualPriceRow> {
  return sendJson(`/gas/mibgas/manual-prices`, "POST", "Guardando MIBGAS D+1", REQUEST_TIMEOUT_MS, input);
}

export async function getGasMibgasHistory(filters: GasMibgasHistoryFilters): Promise<GasMibgasHistoryResponse> {
  return getJson(`/gas/mibgas/history${toQuery(filters)}`);
}

export async function getGasMibgasProducts(): Promise<GasMibgasProduct[]> {
  return getJson(`/gas/mibgas/products`);
}

export async function getGasMibgasStatus(): Promise<GasMibgasStatus> {
  return getJson(`/gas/mibgas/status`);
}

export async function getGasMibgasSyncRuns(filters: { skip?: number; take?: number } = {}): Promise<GasMibgasSyncRunsResponse> {
  return getJson(`/gas/mibgas/sync-runs${toQuery(filters)}`);
}

export async function syncGasMibgas(year?: number): Promise<GasMibgasSyncResponse> {
  return sendJsonWithoutGlobalLoading(`/gas/mibgas/sync`, "POST", REQUEST_TIMEOUT_MS * 10, year ? { year } : {});
}

export async function syncGasMibgasHistory(fromYear: number, toYear: number): Promise<GasMibgasSyncHistoryResponse> {
  return sendJsonWithoutGlobalLoading(`/gas/mibgas/sync-history`, "POST", REQUEST_TIMEOUT_MS * 30, { fromYear, toYear });
}

export async function getMibgasPrivateStatus(): Promise<MibgasPrivateStatus> {
  return getJson(`/mibgas/private/status`);
}

export async function testMibgasPrivateConnection(): Promise<MibgasPrivateTestResponse> {
  return sendJsonWithoutGlobalLoading(`/mibgas/private/test`, "POST", REQUEST_TIMEOUT_MS * 4, {});
}

export async function refreshMibgasPrivateDirectory(): Promise<{ download: MibgasPrivateDownloadRow; entries: MibgasDirectoryEntry[]; total: number }> {
  return sendJsonWithoutGlobalLoading(`/mibgas/private/directory/refresh`, "POST", REQUEST_TIMEOUT_MS * 6, {});
}

export async function getMibgasPrivateDirectory(): Promise<MibgasDirectoryEntry[]> {
  return getJson(`/mibgas/private/directory`);
}

export async function getMibgasPrivateAutomationConfig(): Promise<MibgasPrivateAutomationConfig> {
  return getJson(`/mibgas/private/automation`);
}

export async function saveMibgasPrivateAutomationConfig(config: Partial<MibgasPrivateAutomationConfig>): Promise<MibgasPrivateAutomationConfig> {
  return sendJsonWithoutGlobalLoading(`/mibgas/private/automation`, "PUT", REQUEST_TIMEOUT_MS, config);
}

export async function executeMibgasPrivateAutomation(daysBack: number, daysForward: number): Promise<MibgasPrivateAutomationRunResponse> {
  return sendJsonWithoutGlobalLoading(`/mibgas/private/automation/run`, "POST", REQUEST_TIMEOUT_MS * 30, {
    session: "00:00",
    daysBack,
    daysForward
  });
}

export async function refreshMibgasPrivateQueryConfiguration(queryCode: string): Promise<{ download: MibgasPrivateDownloadRow; configuration: MibgasQueryConfiguration }> {
  return sendJsonWithoutGlobalLoading(`/mibgas/private/queries/${encodeURIComponent(queryCode)}/configuration/refresh`, "POST", REQUEST_TIMEOUT_MS * 4, {});
}

export async function getMibgasPrivateQueryConfiguration(queryCode: string): Promise<MibgasQueryConfiguration> {
  return getJson(`/mibgas/private/queries/${encodeURIComponent(queryCode)}/configuration`);
}

export async function getMibgasPrivateDownloads(filters: {
  queryKind?: MibgasPrivateQueryKind;
  status?: MibgasPrivateDownloadStatus;
  sessionDateFrom?: string;
  sessionDateTo?: string;
} = {}): Promise<MibgasPrivateDownloadRow[]> {
  return getJson(`/mibgas/private/downloads${toQuery(filters)}`);
}

export async function getMibgasPrivateDownloadDetail(id: string): Promise<MibgasPrivateDownloadDetail> {
  return getJson(`/mibgas/private/downloads/${encodeURIComponent(id)}`);
}

export async function downloadMibgasPrivateTransactions(sessionDate: string, force = false, queryCode?: string): Promise<MibgasPrivateDownloadResponse> {
  return sendJsonWithoutGlobalLoading(`/mibgas/private/downloads/transactions${force ? "?force=true" : ""}`, "POST", REQUEST_TIMEOUT_MS * 8, {
    sessionDate,
    queryCode
  });
}

export async function downloadMibgasPrivateAnnotations(sessionDate: string, force = false, queryCode?: string): Promise<MibgasPrivateDownloadResponse> {
  return sendJsonWithoutGlobalLoading(`/mibgas/private/downloads/annotations${force ? "?force=true" : ""}`, "POST", REQUEST_TIMEOUT_MS * 8, {
    sessionDate,
    queryCode
  });
}

export async function downloadMibgasPrivateNetPositions(sessionDate: string, force = false, queryCode?: string): Promise<MibgasPrivateDownloadResponse> {
  return sendJsonWithoutGlobalLoading(`/mibgas/private/downloads/net-positions${force ? "?force=true" : ""}`, "POST", REQUEST_TIMEOUT_MS * 8, {
    sessionDate,
    queryCode
  });
}

export async function getMibgasPrivateTransactions(filters: { tradingDayFrom?: string; tradingDayTo?: string; buySellIndicator?: string; take?: number } = {}): Promise<MibgasTransactionRow[]> {
  return getJson(`/mibgas/private/transactions${toQuery(filters)}`);
}

export async function getMibgasPrivateAnnotations(filters: { tradingDayFrom?: string; tradingDayTo?: string; take?: number } = {}): Promise<MibgasAnnotationRow[]> {
  return getJson(`/mibgas/private/annotations${toQuery(filters)}`);
}

export async function getMibgasPrivateNetPositions(filters: {
  tradingDayFrom?: string;
  tradingDayTo?: string;
  installation?: string;
  portfolioId?: string;
  productId?: string;
  includeTotals?: boolean;
  take?: number;
} = {}): Promise<MibgasNetPositionRow[]> {
  return getJson(`/mibgas/private/net-positions${toQuery(filters)}`);
}

export async function getMibgasPrivateLiquidationCheck(year: number | string, month: number | string): Promise<MibgasPrivateLiquidationCheckResponse> {
  return getJson(`/mibgas/private/liquidation-check${toQuery({ year, month })}`);
}

export async function getPricingHedges(): Promise<PricingHedgesResponse> {
  return getJson(`/pricing/hedges`);
}

export async function getPricingHedgeProducts(filters: PricingHedgeProductFilters = {}): Promise<PricingHedgeProduct[]> {
  return getJson(`/pricing/hedges/products${toQuery(filters)}`);
}

export async function createPricingHedgeOperation(input: PricingHedgeOperationInput): Promise<PricingHedgeOperation> {
  return sendJson(`/pricing/hedges/operations`, "POST", "Guardando operacion de cobertura", REQUEST_TIMEOUT_MS, input);
}

export async function updatePricingHedgeOperation(id: string, input: PricingHedgeOperationInput): Promise<PricingHedgeOperation> {
  return sendJson(`/pricing/hedges/operations/${encodeURIComponent(id)}`, "PUT", "Actualizando operacion de cobertura", REQUEST_TIMEOUT_MS, input);
}

export async function deletePricingHedgeOperation(id: string): Promise<{ deleted: boolean }> {
  return sendJson(`/pricing/hedges/operations/${encodeURIComponent(id)}`, "DELETE", "Eliminando operacion de cobertura", REQUEST_TIMEOUT_MS);
}

export async function getMirContracts(filters: MirContractFilters = {}): Promise<MirContractsResponse> {
  return getJson(`/mir/contracts${toQuery(filters)}`);
}

export async function getMirContract(id: string): Promise<MirContract> {
  return getJson(`/mir/contracts/${encodeURIComponent(id)}`);
}

export async function syncMirContracts(): Promise<MirSyncResponse> {
  return sendJson(`/mir/sync`, "POST", "Sincronizando cartera Fijo", REQUEST_TIMEOUT_MS * 10);
}

export async function deleteMirContracts(): Promise<MirDeleteContractsResponse> {
  return sendJson(`/mir/contracts`, "DELETE", "Eliminando cartera Fijo", REQUEST_TIMEOUT_MS);
}

export async function getMirConfig(): Promise<MirConfig> {
  return getJson(`/mir/config`);
}

export async function getBillingInvoices(filters: {
  search?: string;
  invoiceDateFrom?: string;
  invoiceDateTo?: string;
  cups?: string;
  invoiceNumber?: string;
  polissa?: string;
  tariff?: string;
  status?: string;
  curveSource?: string;
  invoicingMode?: string;
  priceListName?: string;
  withIssues?: string;
  marginStatus?: string;
  marginEurMin?: string;
  marginEurMax?: string;
  marginEurMwhMin?: string;
  marginEurMwhMax?: string;
  hasAnyIssues?: string;
  sort?: string;
  direction?: string;
  skip?: number;
  take?: number;
} = {}): Promise<BillingInvoicesResponse> {
  return getJson(`/billing-dashboard/invoices${toQuery(filters)}`);
}

export async function downloadBillingInvoicesExport(filters: {
  search?: string;
  invoiceDateFrom?: string;
  invoiceDateTo?: string;
  cups?: string;
  invoiceNumber?: string;
  polissa?: string;
  tariff?: string;
  status?: string;
  curveSource?: string;
  invoicingMode?: string;
  priceListName?: string;
  withIssues?: string;
  marginStatus?: string;
  marginEurMin?: string;
  marginEurMax?: string;
  marginEurMwhMin?: string;
  marginEurMwhMax?: string;
  hasAnyIssues?: string;
  sort?: string;
  direction?: string;
} = {}): Promise<Blob> {
  return withGlobalLoading(async () => {
    const response = await fetch(`${API_URL}/billing-dashboard/invoices/export.xlsx${toQuery(filters)}`, { headers: authHeaders() });
    if (!response.ok) {
      handleUnauthorized(response);
      throw new Error(await readError(response, "Error exportando facturas."));
    }
    return response.blob();
  }, { label: "Exportando facturas" });
}

export async function getBillingInvoiceDetail(id: string): Promise<BillingInvoiceDetail> {
  return getJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}`);
}

export async function getBillingInvoicingModes(): Promise<Array<{ id: number; name: string }>> {
  return getJson(`/billing-dashboard/invoicing-modes`);
}

export async function getBillingTariffs(): Promise<string[]> {
  return getJson(`/billing-dashboard/tariffs`);
}

export async function getBillingOperationalBalance(year: number | string, filters: { cups?: string; tariff?: string; invoicingMode?: string } = {}): Promise<BillingOperationalBalanceResponse> {
  return getJson(`/billing-dashboard/operational-balance${toQuery({ year, ...filters })}`);
}

export async function recalculateBillingOperationalBalance(year: number | string, filters: { cups?: string; tariff?: string; invoicingMode?: string } = {}): Promise<BillingOperationalBalanceResponse> {
  return sendJson(`/billing-dashboard/operational-balance/recalculate`, "POST", "Calculando Balance Operativo", REQUEST_TIMEOUT_MS * 10, { year, ...filters });
}

export async function getBillingInvoiceCurve(id: string, filters: { source?: string; period?: string; skip?: number; take?: number } = {}): Promise<BillingInvoiceCurveResponse> {
  return getJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}/curve${toQuery(filters)}`);
}

export async function getBillingImportBatches(): Promise<BillingImportBatch[]> {
  return getJson(`/billing-dashboard/imports`);
}

export async function getBillingJobs(filters: { take?: number | string; status?: string } = {}): Promise<BillingJob[]> {
  return getJson(`/billing-dashboard/jobs${toQuery(filters)}`);
}

export async function cancelBillingJob(id: string): Promise<BillingJob> {
  return sendJson(`/billing-dashboard/jobs/${encodeURIComponent(id)}/cancel`, "POST", "Cancelando job", REQUEST_TIMEOUT_MS, {});
}

export async function getBillingGisceConfig(): Promise<BillingGisceConfig> {
  return getJson(`/billing-dashboard/gisce/config`);
}

export async function saveBillingGisceConfig(config: BillingGisceConfigInput): Promise<BillingGisceConfig> {
  return sendJson(`/billing-dashboard/gisce/config`, "PUT", "Guardando configuracion GISCE", REQUEST_TIMEOUT_MS, config);
}

export async function testBillingGisceConnection(): Promise<BillingGisceConnectionTest> {
  return sendJson(`/billing-dashboard/gisce/test-connection`, "POST", "Probando conexion GISCE", REQUEST_TIMEOUT_MS * 2);
}

export async function importBillingInvoices(dateFrom: string, dateTo: string): Promise<BillingImportBatch> {
  return sendJson(`/billing-dashboard/imports`, "POST", "Importando facturas GISCE", REQUEST_TIMEOUT_MS * 10, { dateFrom, dateTo });
}

export async function startBillingImportJob(dateFrom: string, dateTo: string): Promise<BillingJob> {
  return sendJson(`/billing-dashboard/jobs/imports`, "POST", "Lanzando importacion GISCE", REQUEST_TIMEOUT_MS, { dateFrom, dateTo });
}

export async function startBillingProcessPendingJob(limit = 5): Promise<BillingJob> {
  return sendJson(`/billing-dashboard/jobs/process-pending`, "POST", "Lanzando procesamiento de facturas", REQUEST_TIMEOUT_MS, { limit });
}

export async function startBillingCalculateMarginsJob(dateFrom: string, dateTo: string, mode: "PENDING_ONLY" | "RECALCULATE"): Promise<BillingJob> {
  return sendJson(`/billing-dashboard/jobs/calculate-margins`, "POST", "Lanzando calculo de margenes", REQUEST_TIMEOUT_MS, { dateFrom, dateTo, mode });
}

export async function startBillingCalculateCostsAndMarginsJob(dateFrom: string, dateTo: string, mode: "PENDING_ONLY" | "RECALCULATE"): Promise<BillingJob> {
  return sendJson(`/billing-dashboard/jobs/calculate-costs-and-margins`, "POST", "Lanzando calculo de costes y margenes", REQUEST_TIMEOUT_MS, { dateFrom, dateTo, mode });
}

export async function startBillingFullRecalculationJob(dateFrom: string, dateTo: string, mode: "PENDING_ONLY" | "RECALCULATE"): Promise<BillingJob> {
  return sendJson(`/billing-dashboard/jobs/full-recalculation`, "POST", "Lanzando proceso completo de facturacion", REQUEST_TIMEOUT_MS, { dateFrom, dateTo, mode });
}

export async function deleteBillingInvoicesByInvoiceDate(dateFrom: string, dateTo: string): Promise<BillingDeleteInvoicesResponse> {
  return sendJson(`/billing-dashboard/invoices/delete-range`, "POST", "Eliminando facturas", REQUEST_TIMEOUT_MS * 4, { dateFrom, dateTo });
}

export async function deleteBillingInvoice(id: string): Promise<{ deleted: boolean; invoiceId: string; invoiceNumber: string | null }> {
  return sendJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}`, "DELETE", "Eliminando factura", REQUEST_TIMEOUT_MS * 2);
}

export async function processBillingInvoice(id: string): Promise<BillingInvoiceRow> {
  return sendJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}/process`, "POST", "Preparando curva de factura", REQUEST_TIMEOUT_MS * 10);
}

export async function calculateBillingInvoiceCosts(id: string): Promise<BillingCostsResponse> {
  return sendJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}/calculate-costs`, "POST", "Calculando costes energeticos", REQUEST_TIMEOUT_MS * 10);
}

export async function calculateBillingInvoiceMargin(id: string, mode: "PENDING_ONLY" | "RECALCULATE" = "RECALCULATE"): Promise<unknown> {
  return sendJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}/calculate-margin`, "POST", "Calculando margen", REQUEST_TIMEOUT_MS * 4, { mode });
}

export async function calculateBillingInvoiceCostsAndMargin(id: string, mode: "PENDING_ONLY" | "RECALCULATE" = "RECALCULATE"): Promise<{ costs: BillingCostsResponse; margin: unknown }> {
  return sendJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}/calculate-costs-and-margin`, "POST", "Calculando costes y margen", REQUEST_TIMEOUT_MS * 12, { mode });
}

export async function getBillingInvoiceCosts(id: string, filters: { runId?: string } = {}): Promise<BillingCostsResponse> {
  return getJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}/costs${toQuery(filters)}`);
}

export async function getBillingInvoiceCostIntervals(id: string, filters: { runId?: string; dateFrom?: string; dateTo?: string; component?: string; status?: string; version?: string; incident?: string; skip?: number; take?: number } = {}): Promise<BillingCostIntervalsResponse> {
  return getJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}/costs/intervals${toQuery(filters)}`);
}

export async function getBillingInvoiceCostRuns(id: string): Promise<BillingCostRun[]> {
  return getJson(`/billing-dashboard/invoices/${encodeURIComponent(id)}/costs/runs`);
}

export async function downloadBillingInvoiceCostRunAudit(id: string, runId: string): Promise<{ blob: Blob; fileName: string }> {
  return withGlobalLoading(async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS * 6);
    try {
      const response = await fetch(`${API_URL}/billing-dashboard/invoices/${encodeURIComponent(id)}/costs/runs/${encodeURIComponent(runId)}/export`, {
        signal: controller.signal,
        headers: authHeaders()
      });
      if (!response.ok) {
        handleUnauthorized(response);
        throw new Error(await readError(response, "Error exportando auditoria de factura."));
      }
      return {
        blob: await response.blob(),
        fileName: filenameFromDisposition(response.headers.get("Content-Disposition")) ?? "Factura_Auditoria.xlsx"
      };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new Error("Tiempo de espera agotado exportando auditoria de factura.");
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }, { label: "Generando Excel" });
}

export async function getBillingRegulatedPriceVersions(filters: { code?: string } = {}): Promise<RegulatedPriceVersion[]> {
  return getJson(`/billing-dashboard/regulated-prices/versions${toQuery(filters)}`);
}

export async function getBillingRegulatedPriceVersion(id: string): Promise<RegulatedPriceVersion> {
  return getJson(`/billing-dashboard/regulated-prices/versions/${encodeURIComponent(id)}`);
}

export async function createBillingRegulatedPriceVersion(input: RegulatedPriceVersionInput): Promise<RegulatedPriceVersion> {
  return sendJson("/billing-dashboard/regulated-prices/versions", "POST", "Guardando version de precios", REQUEST_TIMEOUT_MS, input);
}

export async function updateBillingRegulatedPriceVersion(id: string, input: RegulatedPriceVersionInput): Promise<RegulatedPriceVersion> {
  return sendJson(`/billing-dashboard/regulated-prices/versions/${encodeURIComponent(id)}`, "PUT", "Actualizando version de precios", REQUEST_TIMEOUT_MS, input);
}

export async function deleteBillingRegulatedPriceVersion(id: string): Promise<{ deleted: boolean }> {
  return sendJson(`/billing-dashboard/regulated-prices/versions/${encodeURIComponent(id)}`, "DELETE", "Eliminando version de precios");
}

export async function processPendingBillingInvoices(limit = 50): Promise<{ processed: number; remainingImported: number; results: BillingInvoiceRow[] }> {
  return sendJson(`/billing-dashboard/process-pending`, "POST", "Procesando facturas pendientes", REQUEST_TIMEOUT_MS * 20, { limit });
}

export async function saveMirConfig(config: MirConfigInput): Promise<MirConfig> {
  return sendJson(`/mir/config`, "PUT", "Guardando configuración Fijo", REQUEST_TIMEOUT_MS, config);
}

export async function calculatePricingPortfolioForecast(referenceDate: string, purchasePointingCoefficient = 1): Promise<PricingPortfolioForecastRunResponse> {
  return sendJson(`/pricing/portfolio/forecast`, "POST", "Calculando previsión de cartera", REQUEST_TIMEOUT_MS * 20, { referenceDate, purchasePointingCoefficient });
}

export async function getPricingPortfolioForecast(filters: { referenceDate?: string; status?: string; skip?: number; take?: number } = {}): Promise<PricingPortfolioForecastResponse> {
  return getJson(`/pricing/portfolio/forecast${toQuery(filters)}`);
}

export async function getPricingPortfolioMonthlySummary(referenceDate: string, filters: MirContractFilters = {}): Promise<PricingPortfolioMonthlySummaryResponse> {
  return getJson(`/pricing/portfolio/forecast/monthly-summary${toQuery({ ...filters, referenceDate })}`);
}

export async function getPricingPortfolioMonthlyConsumption(contractId: string, referenceDate?: string): Promise<PricingPortfolioMonthlyConsumptionResponse> {
  return getJson(`/pricing/portfolio/${encodeURIComponent(contractId)}/monthly-consumption${toQuery({ referenceDate })}`);
}

export async function getPricingPortfolioMonthlyValuation(contractId: string, referenceDate?: string): Promise<PricingPortfolioMonthlyValuationResponse> {
  return getJson(`/pricing/portfolio/${encodeURIComponent(contractId)}/monthly-valuation${toQuery({ referenceDate })}`);
}

export async function getPricingPortfolioSalePrices(filters: { yearFrom?: number | string; yearTo?: number | string } = {}): Promise<PricingPortfolioSalePricesResponse> {
  return getJson(`/pricing/portfolio/sale-prices${toQuery(filters)}`);
}

export async function savePricingPortfolioSalePrices(
  rows: Array<{ year: number; month: number; tariff: string; period: string; priceEurMwh: number | null }>,
  surcharges: Array<{ year: number; month: number; tariff: string; surchargeEurMwh: number | null }> = []
): Promise<PricingPortfolioSalePricesSaveResponse> {
  return sendJson(`/pricing/portfolio/sale-prices`, "POST", "Guardando precios de venta", REQUEST_TIMEOUT_MS, { rows, surcharges });
}

export async function getMercadoAnalytics(filters: { fechaDesde: string; fechaHasta: string; geoId?: number | string }): Promise<MercadoAnalyticsResponse> {
  return getJson(`/mercado/analytics${toQuery(filters)}`);
}

export async function getMercadoCoverageDiagnostics(filters: { fechaDesde: string; fechaHasta: string; geoId?: number | string }): Promise<MercadoCoverageDiagnosticsResponse> {
  return getJson(`/mercado/coverage-diagnostics${toQuery(filters)}`);
}

export async function getForecastModels(): Promise<ForecastModelsResponse> {
  return getJson(`/mercado/forecast/models`);
}

export async function getForecastModelDetail(id: string): Promise<ForecastModelDetail> {
  return getJson(`/mercado/forecast/models/${encodeURIComponent(id)}`);
}

export async function getForecastModelFeatureDataset(id: string, filters: { fechaDesde: string; fechaHasta: string; geoId?: number | string }): Promise<ForecastModelFeatureDatasetResponse> {
  return getJson(`/mercado/forecast/models/${encodeURIComponent(id)}/features${toQuery(filters)}`);
}

export async function activateForecastModel(id: string): Promise<ForecastModelDetail> {
  return sendJson(`/mercado/forecast/models/${encodeURIComponent(id)}/activate`, "POST", "Activando modelo Forecast", REQUEST_TIMEOUT_MS);
}

export async function trainForecastModel(request: { fechaDesde: string; fechaHasta: string; modelo: string; geoId?: number | string }): Promise<ForecastTrainResponse> {
  return sendJson(`/mercado/forecast/train`, "POST", "Entrenando modelo Forecast", REQUEST_TIMEOUT_MS * 12, request);
}

export async function getForecastTrainingJobs(filters: { take?: number | string; status?: string; modelo?: string } = {}): Promise<ForecastTrainingJob[]> {
  return getJson(`/mercado/forecast/train/jobs${toQuery(filters)}`);
}

export async function getForecastTrainingAutomationConfig(): Promise<ForecastTrainingAutomationConfig> {
  return getJson(`/mercado/forecast/training-automation`);
}

export async function saveForecastTrainingAutomationConfig(config: ForecastTrainingAutomationConfigInput): Promise<ForecastTrainingAutomationConfig> {
  return sendJson(`/mercado/forecast/training-automation`, "PUT", "Guardando automatismo Forecast", REQUEST_TIMEOUT_MS, config);
}

export async function runForecastTrainingAutomation(): Promise<ForecastTrainingJob> {
  return sendJson(`/mercado/forecast/training-automation/run`, "POST", "Lanzando entrenamiento Forecast", REQUEST_TIMEOUT_MS, {});
}

export async function compareForecastModels(ids: string[]): Promise<ForecastCompareResponse> {
  return getJson(`/mercado/forecast/models/compare${toQuery({ ids: ids.join(",") })}`);
}

export async function predictForecastRange(request: { modeloId: string; fechaDesde: string; fechaHasta: string; geoId?: number | string }): Promise<ForecastPredictionRangeResponse> {
  return sendJson(`/mercado/forecast/predict/range`, "POST", "Calculando prevision Forecast", REQUEST_TIMEOUT_MS * 4, request);
}

export async function getForecastPredictionHistory(filters: { modeloId?: string; fechaDesde?: string; fechaHasta?: string; status?: string; official?: string } = {}): Promise<ForecastPredictionRun[]> {
  return getJson(`/mercado/forecast/predictions${toQuery(filters)}`);
}

export async function getOfficialForecastPredictions(filters: { fechaDesde?: string; fechaHasta?: string } = {}): Promise<ForecastPredictionRun[]> {
  return getJson(`/mercado/forecast/predictions/official${toQuery(filters)}`);
}

export async function validateForecastPrediction(id: string, comment?: string): Promise<ForecastPredictionRun> {
  return sendJson(`/mercado/forecast/predictions/${encodeURIComponent(id)}/validate`, "POST", "Validando prediccion Forecast", REQUEST_TIMEOUT_MS, { comment });
}

export async function rejectForecastPrediction(id: string, comment?: string): Promise<ForecastPredictionRun> {
  return sendJson(`/mercado/forecast/predictions/${encodeURIComponent(id)}/reject`, "POST", "Rechazando prediccion Forecast", REQUEST_TIMEOUT_MS, { comment });
}

export async function deleteForecastPrediction(id: string): Promise<ForecastPredictionRun> {
  return sendJson(`/mercado/forecast/predictions/${encodeURIComponent(id)}`, "DELETE", "Eliminando prediccion Forecast", REQUEST_TIMEOUT_MS);
}

export async function getAnnualReport(year: number | string): Promise<AnnualReportResponse> {
  return getJson(`/annual-report${toQuery({ year })}`);
}

export async function getAnnualReportYears(): Promise<number[]> {
  return getJson(`/annual-report/years`);
}

export async function getIndexedPriceHistory(filters: { dateFrom: string; dateTo: string; tariffCode?: string; componentScope?: string }): Promise<IndexedPriceHistoryResponse> {
  return getJson(`/billing-dashboard/reports/indexed-price-history${toQuery(filters)}`);
}

export async function recalculateIndexedPriceHistory(filters: { dateFrom: string; dateTo: string; tariffCode?: string; componentScope?: string }): Promise<IndexedPriceHistoryResponse> {
  return sendJson(`/billing-dashboard/reports/indexed-price-history/recalculate`, "POST", "Calculando historico de precios", REQUEST_TIMEOUT_MS * 10, filters);
}

export async function saveAnnualReportRetributionPrice(request: {
  year: number;
  month: number;
  type: "OS" | "OM" | "REMIT";
  price: number | null;
}): Promise<{ year: number; month: number; type: "OS" | "OM" | "REMIT"; price: number | null; updatedAt: string }> {
  return sendJson(`/annual-report/retribution-price`, "PUT", "Guardando retribucion", REQUEST_TIMEOUT_MS, request);
}

async function getJson<T>(path: string, silent = false): Promise<T> {
  const request = async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${API_URL}${path}`, { signal: controller.signal, headers: authHeaders() });
      if (!response.ok) {
        handleUnauthorized(response);
        throw new Error(await readError(response, "Error consultando la API."));
      }

      return response.json();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new Error("Tiempo de espera agotado consultando la API.");
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  };
  return silent ? request() : withGlobalLoading(request, { label: "Cargando datos" });
}

async function sendJson<T>(path: string, method: "POST" | "PUT" | "DELETE", label: string, timeoutMs = REQUEST_TIMEOUT_MS, body?: unknown): Promise<T> {
  return withGlobalLoading(async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${API_URL}${path}`, {
        method,
        signal: controller.signal,
        headers: {
          ...authHeaders(),
          "X-User": getAuditUser(),
          ...(body === undefined ? {} : { "Content-Type": "application/json" })
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      if (!response.ok) {
        handleUnauthorized(response);
        throw new Error(await readError(response, "Error procesando la acción."));
      }

      return response.json();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new Error("Tiempo de espera agotado procesando la acción.");
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }, { label });
}

async function sendJsonWithoutGlobalLoading<T>(path: string, method: "POST" | "PUT" | "DELETE", timeoutMs = REQUEST_TIMEOUT_MS, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        ...authHeaders(),
        "X-User": getAuditUser(),
        ...(body === undefined ? {} : { "Content-Type": "application/json" })
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (!response.ok) {
      handleUnauthorized(response);
      throw new Error(await readError(response, "Error procesando la accion."));
    }

    return response.json();
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("Tiempo de espera agotado procesando la accion.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function sendMultipart<TResponse = ImportResponse>(
  url: string,
  body: FormData,
  onProgress?: (progress: number) => void
): Promise<TResponse> {
  return new Promise((resolve, reject) => {
    const stopLoading = beginLoading({ label: "Importando ficheros", timeoutMs: REQUEST_TIMEOUT_MS * 4 });
    let settled = false;
    const request = new XMLHttpRequest();
    request.timeout = REQUEST_TIMEOUT_MS * 4;
    request.open("POST", url);
    const authHeader = authHeaders().Authorization;
    if (authHeader) {
      request.setRequestHeader("Authorization", authHeader);
    }
    request.setRequestHeader("X-User", getAuditUser());
    const finish = (callback: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      stopLoading();
      callback();
    };
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      const payload = parseJson(request.responseText);
      if (request.status >= 200 && request.status < 300) {
        onProgress?.(100);
        finish(() => resolve(payload as TResponse));
        return;
      }

      if (request.status === 409 && isUploadConflictPayload(payload)) {
        finish(() => reject(new UploadConflictError(readErrorPayload(payload) ?? "Ya existe una carga previa.", payload.conflicts)));
        return;
      }

      if (request.status === 401) {
        logout();
        window.dispatchEvent(new Event("ree-auditor-auth-expired"));
      }
      finish(() => reject(new Error(readErrorPayload(payload) ?? sanitizeErrorText(request.responseText, "No se pudo importar."))));
    };
    request.onerror = () => finish(() => reject(new Error("No se pudo conectar con la API.")));
    request.ontimeout = () => finish(() => reject(new Error("Tiempo de espera agotado importando ficheros.")));
    request.onabort = () => finish(() => reject(new Error("Importación cancelada.")));
    request.send(body);
  });
}

function isUploadConflictPayload(payload: unknown): payload is { conflicts: UploadConflict[] } {
  return (
    !!payload &&
    typeof payload === "object" &&
    "conflicts" in payload &&
    Array.isArray((payload as { conflicts?: unknown }).conflicts)
  );
}

function getAuditUser() {
  return window.localStorage.getItem("ree-auditor-user")?.trim() || "web";
}

function authHeaders(): Record<string, string> {
  const session = getStoredAuthSession();
  return session ? { Authorization: `Bearer ${session.token}` } : {};
}

function handleUnauthorized(response: Response) {
  if (response.status === 401) {
    logout();
    window.dispatchEvent(new Event("ree-auditor-auth-expired"));
  }
}

function toQuery(filters: Record<string, string | number | boolean | Array<string | number> | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== "") {
          params.append(key, String(item));
        }
      }
    } else if (value !== undefined && value !== "") {
      params.set(key, String(value));
    }
  }

  const text = params.toString();
  return text ? `?${text}` : "";
}

function filenameFromDisposition(value: string | null) {
  if (!value) {
    return undefined;
  }
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(value)?.[1];
  if (encoded) {
    return decodeURIComponent(encoded);
  }
  return /filename="?([^";]+)"?/i.exec(value)?.[1];
}

async function readError(response: Response, fallback: string) {
  const text = await response.text();
  const payload = parseJson(text);
  return readErrorPayload(payload) ?? sanitizeErrorText(text, fallback, response.status);
}

function sanitizeErrorText(text: string | undefined, fallback: string, status?: number) {
  const value = text?.trim();
  if (!value) return fallback;
  if (/^\s*<!doctype html/i.test(value) || /^\s*<html[\s>]/i.test(value)) {
    return status === 502
      ? "Error 502 del proxy al contactar con la API. Comprueba que el servicio API esta arrancado y que el proxy apunta al puerto correcto."
      : `La API ha devuelto una pagina HTML en lugar de JSON${status ? ` (HTTP ${status})` : ""}.`;
  }
  return value;
}

function parseJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function readErrorPayload(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }

  const message = "message" in payload ? (payload as { message?: unknown }).message : undefined;
  if (Array.isArray(message)) {
    return message.join(" ");
  }

  return typeof message === "string" ? message : undefined;
}
