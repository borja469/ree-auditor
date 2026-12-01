import { useMemo } from "react";
import { useEffect, useRef, useState } from "react";
import { BarChart3, Clock3, Download, Eye, FileDown, PauseCircle, RotateCw, Search, ShieldCheck, TrendingUp } from "lucide-react";
import { TechnicalDataTable } from "../../../components/technical-data-table/TechnicalDataTable";
import type { RowQuality, TechnicalColumn } from "../../../components/technical-data-table/TechnicalDataTableTypes";
import { normalizeOmieSesionInput } from "../../../app-shell/AppState";
import { getOmieBatchJob, getOmieBatchJobs, getOmieMinimumStatus, type OmieBatchJob, type OmieBatchJobListItem, type OmieMinimumStatus } from "../../../api";
import type { OmieAutomationConfig, OmieAutomationRunResponse, OmieDailyBulkDownloadResponse, OmieDownloadCodigo, OmieDownloadControlFilters, OmieDownloadControlRow, OmieDownloadDetail, OmieDownloadDocumentType, OmieDownloadEstado, OmieDownloadExecuteRequest, OmieDownloadModulo, OmieEnvironmentStatus } from "../../../api";
import { formatDateTime } from "../../ree-losses/ReeLossesHelpers";
import { LoadStatusBadge, PanelTitle, formatFullDate, formatNumber } from "../../shared/RestoredModuleCommon";
import { OmieRestrictionsSection } from "./OmieRestrictionsSection";
import { OmieBatchJobPanel } from "./OmieBatchJobPanel";

const AUTOMATION_HOUR_OPTIONS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, "0"));
const AUTOMATION_MINUTE_OPTIONS = ["00", "15", "30", "45"];

type OmieDownloadControlProps = {
  descargas: OmieDownloadControlRow[];
  automationConfig?: OmieAutomationConfig;
  environmentStatus?: OmieEnvironmentStatus;
  feedback?: { tone: "error" | "info" | "success"; text: string };
  filters: OmieDownloadControlFilters;
  draft: OmieDownloadExecuteRequest;
  detail?: OmieDownloadDetail;
  latestDailyBulkDownload?: OmieDailyBulkDownloadResponse;
  latestAutomationRun?: OmieAutomationRunResponse;
  selectedJobId?: string;
  onJobFinished: (job: OmieBatchJob) => void;
  loading: boolean;
  onAutomationChange: (value: OmieAutomationConfig) => void;
  onAutomationSave: (value: OmieAutomationConfig) => void;
  onAutomationRunNow: () => void;
  onFiltersChange: (value: OmieDownloadControlFilters) => void;
  onDraftChange: (value: OmieDownloadExecuteRequest) => void;
  onApply: () => void;
  onDownload: () => void;
  onForceDownload: () => void;
  onDownloadDay: () => void;
  onForceDownloadDay: () => void;
  onShowDetail: (row: OmieDownloadControlRow) => void;
  onCloseDetail: () => void;
  onReprocess: (row: OmieDownloadControlRow) => void;
  onRedownload: (row: OmieDownloadControlRow) => void;
};

export function OmieDescargasControlModule({
  descargas,
  automationConfig,
  environmentStatus,
  feedback,
  filters,
  draft,
  detail,
  latestDailyBulkDownload: previousDailyBulkDownload,
  latestAutomationRun: previousAutomationRun,
  selectedJobId,
  onJobFinished,
  loading,
  onAutomationChange,
  onAutomationSave,
  onAutomationRunNow,
  onFiltersChange,
  onDraftChange,
  onApply,
  onDownload,
  onForceDownload,
  onDownloadDay,
  onForceDownloadDay,
  onShowDetail,
  onCloseDetail,
  onReprocess,
  onRedownload
}: OmieDownloadControlProps) {
  const selectedDetail = detail;
  const historyColumns = useMemo(() => buildOmieDownloadHistoryColumns(onShowDetail, onReprocess, onRedownload), [onReprocess, onRedownload, onShowDetail]);
  const selectedMode = draft.codigoOmie;
  const [minimumStatus, setMinimumStatus] = useState<OmieMinimumStatus>();
  const [job, setJob] = useState<OmieBatchJob | null>();
  const [jobList, setJobList] = useState<OmieBatchJobListItem[]>([]);
  const [chosenJobId, setChosenJobId] = useState<string>();
  const chosenJobIdRef = useRef<string | undefined>(undefined);
  const [jobError, setJobError] = useState<string>();
  const notifiedJobs = useRef(new Set<string>());
  const onJobFinishedRef = useRef(onJobFinished);
  onJobFinishedRef.current = onJobFinished;
  useEffect(() => {
    if (selectedJobId) { chosenJobIdRef.current = selectedJobId; setChosenJobId(selectedJobId); }
  }, [selectedJobId]);
  useEffect(() => {
    let active = true;
    const read = () => { void getOmieBatchJobs().then(async (list) => {
      if (!active) return;
      setJobList(list);
      const id = chosenJobIdRef.current ?? list.find((entry) => entry.status === "RUNNING")?.id ?? list[0]?.id;
      if (!id) { setJob(null); return; }
      if (!chosenJobIdRef.current) { chosenJobIdRef.current = id; setChosenJobId(id); }
      const next = await getOmieBatchJob(id);
      if (!active || id !== chosenJobIdRef.current) return;
      setJob(next);
      setJobError(undefined);
      if (["COMPLETED", "COMPLETED_WITH_ERRORS", "INTERRUPTED"].includes(next.status) && !notifiedJobs.current.has(next.id)) {
        notifiedJobs.current.add(next.id);
        onJobFinishedRef.current(next);
      }
    }).catch((error) => { if (active) setJobError(error instanceof Error ? error.message : "No se pudo consultar el trabajo OMIE."); }); };
    read();
    const timer = window.setInterval(read, 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  const latestDailyBulkDownload = job?.kind === "DAY" && job.summary
    ? job.summary as OmieDailyBulkDownloadResponse : previousDailyBulkDownload;
  const latestAutomationRun = job?.kind === "AUTOMATION" && job.summary
    ? job.summary as OmieAutomationRunResponse : previousAutomationRun;
  useEffect(() => {
    let active = true;
    const read = () => { void getOmieMinimumStatus(selectedMode).then((status) => {
      if (active) setMinimumStatus(status);
    }).catch(() => { if (active) setMinimumStatus(undefined); }); };
    read();
    const timer = window.setInterval(read, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selectedMode]);
  const requiresSesion = selectedMode === "5608" || selectedMode === "5603";
  const requiresRange = selectedMode === "4121";
  const requiresOfficialReer = selectedMode === "9230";
  const requiresProgramUnit = selectedMode === "5302" || selectedMode === "5608" || selectedMode === "5219";
  const draftFecha = draft.fecha ?? "";
  const draftFechaDesde = draft.fechaDesde ?? "";
  const draftFechaHasta = draft.fechaHasta ?? "";
  const draftSesion = draft.sesion ?? "";
  const draftVersion = draft.version ?? 1;
  const draftAgente = draft.agente ?? "STROM";
  const draftUnidad = draft.uOfertante ?? "STROC01";
  const automation = automationConfig ?? {
    active: false,
    daysBack: 3,
    sessions: ["06:00", "12:00", "18:00"] as [string, string, string],
    lastRunKey: null,
    lastRunAt: null
  };
  const selectedStatus = minimumStatus?.code === selectedMode ? minimumStatus : undefined;
  const exclusion = selectedStatus?.exclusion;
  const exclusionUntil = exclusion?.nextAllowedAt && new Date(exclusion.nextAllowedAt).getTime() > Date.now() ? exclusion.nextAllowedAt : null;
  const minimumUntil = selectedStatus?.nextAllowedAt && new Date(selectedStatus.nextAllowedAt).getTime() > Date.now() ? selectedStatus.nextAllowedAt : null;

  function updateDraft(patch: Partial<OmieDownloadExecuteRequest>) {
    onDraftChange({ ...draft, ...patch });
  }

  function updateAutomation(patch: Partial<OmieAutomationConfig>) {
    onAutomationChange({ ...automation, ...patch });
  }

  function updateAutomationSession(index: number, value: string) {
    const sessions = [...automation.sessions] as [string, string, string];
    sessions[index] = value;
    updateAutomation({ sessions });
  }

  return (
    <div className="omie-layout omie-layout-c">
      <div className="panel omie-download-status-panel" role="status">
        <div className="omie-download-status-head">
          <div>
            <span className="omie-download-status-eyebrow">Conexión OMIE</span>
            <strong>Entorno <span className={`omie-env-pill ${environmentStatus?.active === "TEST" ? "test" : environmentStatus?.active === "PROD" ? "prod" : "missing"}`}>{environmentStatus?.active ?? "SIN CONFIGURAR"}</span></strong>
            <small>{environmentStatus?.missing.length ? `Conexión bloqueada: falta ${environmentStatus.missing.join(", ")}.` : "Perfil fijado al arrancar la API"}</small>
          </div>
          <span className={`omie-automation-pill ${automation.active ? "active" : "paused"}`}>{automation.active ? <ShieldCheck size={15} /> : <PauseCircle size={15} />}{automation.active ? "Automatización activa" : "Automatización pausada"}</span>
        </div>
        <div className="omie-rule-status-grid">
          <div className={`omie-rule-status ${!selectedStatus ? "loading" : exclusionUntil || exclusion?.refreshState === "failed" ? "blocked" : exclusion?.rulesStale ? "stale" : "clear"}`}>
            <span className="omie-rule-code">8100 <small>Franjas de exclusión · consulta {selectedMode}</small></span>
            <strong>{!selectedStatus ? "Comprobando control" : !exclusion?.enabled ? "Control desactivado" : exclusion?.refreshState === "failed" ? "Actualización fallida" : exclusionUntil ? "Franja activa" : exclusion?.rulesStale ? "Reglas caducadas" : "Sin franja activa"}</strong>
            <p>{exclusion?.refreshState === "failed"
              ? `Envíos bloqueados.${exclusion.refreshRetryAt ? ` Nuevo intento desde ${formatMadridDateTime(exclusion.refreshRetryAt)}.` : ""}`
              : exclusionUntil
                ? `La descarga manual se detiene. Próximo envío posible: ${formatMadridDateTime(exclusionUntil)}.`
                : exclusion?.enabled && exclusion.rulesStale
                  ? "Se actualizarán al solicitar la próxima descarga."
                  : !selectedStatus ? "Leyendo el estado de la consulta seleccionada." : exclusion?.enabled ? "Se comprobará de nuevo antes del envío." : "Sin bloqueo horario configurado."}</p>
          </div>
          <div className={`omie-rule-status ${!selectedStatus ? "loading" : selectedStatus.refreshState === "failed" || !selectedStatus.configured ? "blocked" : minimumUntil || selectedStatus.rulesStale ? "stale" : "clear"}`}>
            <span className="omie-rule-code">8101 <small>Tiempos mínimos · consulta {selectedMode}</small></span>
            <strong>{!selectedStatus ? "Comprobando control" : selectedStatus.refreshState === "failed" ? "Actualización fallida" : !selectedStatus.configured ? "Regla no disponible" : minimumUntil ? "Espera de envío" : selectedStatus.rulesStale ? "Reglas caducadas" : selectedStatus.minimumSource === "NO_OMIE_RULE" ? "Sin mínimo publicado" : "Sin espera pendiente"}</strong>
            <p>{selectedStatus?.refreshState === "failed"
              ? `Envíos bloqueados.${selectedStatus.refreshRetryAt ? ` Nuevo intento desde ${formatMadridDateTime(selectedStatus.refreshRetryAt)}.` : ""}`
              : minimumUntil
                ? `${selectedStatus?.pendingResponse ? "Respuesta OMIE pendiente. " : ""}Próximo envío posible: ${formatMadridDateTime(minimumUntil)}.`
                : selectedStatus?.rulesStale ? "Se consultará 8101 al solicitar la próxima descarga."
                : !selectedStatus ? "Leyendo el estado de la consulta seleccionada." : selectedStatus.minimumSource === "NO_OMIE_RULE" ? "OMIE no incluye esta consulta en 8101. Se permitirá el envío tras comprobar las franjas 8100." : selectedStatus.configured ? "La reserva se comprobará antes del envío." : "El envío permanece bloqueado."}</p>
          </div>
        </div>
      </div>
      <div className="omie-command-grid omie-download-command-grid">
        <div className="panel omie-control-panel">
          <PanelTitle icon={<BarChart3 size={18} />} title="OMIE Descargas" subtitle="Control 5302 / 5608 / 5219 / 5202 / 5603 / 4125 / 4121 / REER" />
          <div className="omie-toolbar">
            <label className="filter-field">
              <span>Fecha desde</span>
              <input disabled={loading} type="date" value={filters.fechaDesde ?? ""} onChange={(event) => onFiltersChange({ ...filters, fechaDesde: event.target.value || undefined })} />
            </label>
            <label className="filter-field">
              <span>Fecha hasta</span>
              <input disabled={loading} type="date" value={filters.fechaHasta ?? ""} onChange={(event) => onFiltersChange({ ...filters, fechaHasta: event.target.value || undefined })} />
            </label>
            <label className="filter-field">
              <span>Módulo</span>
              <select disabled={loading} value={filters.modulo ?? ""} onChange={(event) => onFiltersChange({ ...filters, modulo: (event.target.value || undefined) as OmieDownloadModulo | undefined })}>
                <option value="">Todos</option>
                <option value="Programas">Programas</option>
                <option value="Precios">Precios</option>
                <option value="Transacciones">Transacciones</option>
                <option value="REER Oficial">REER Oficial</option>
              </select>
            </label>
            <label className="filter-field">
              <span>Código</span>
              <select disabled={loading} value={filters.codigoOmie ?? ""} onChange={(event) => onFiltersChange({ ...filters, codigoOmie: (event.target.value || undefined) as OmieDownloadCodigo | undefined })}>
                <option value="">Todos</option>
                <option value="5302">5302</option>
                <option value="5608">5608</option>
                <option value="5219">5219</option>
                <option value="5202">5202</option>
                <option value="5603">5603</option>
                <option value="4125">4125</option>
                <option value="4121">4121</option>
                <option value="9230">9230</option>
              </select>
            </label>
            <label className="filter-field">
              <span>Tipo</span>
              <select disabled={loading} value={filters.tipoDocumento ?? ""} onChange={(event) => onFiltersChange({ ...filters, tipoDocumento: (event.target.value || undefined) as OmieDownloadDocumentType | undefined })}>
                <option value="">Todos</option>
                <option value="PVD">PVD</option>
                <option value="PHF">PHF</option>
                <option value="INC">INC</option>
                <option value="MD">MD</option>
                <option value="MI">MI</option>
                <option value="XBID">XBID</option>
                <option value="TRANSACCIONES">TRANSACCIONES</option>
                <option value="REER_OFICIAL_9230">REER_OFICIAL_9230</option>
              </select>
            </label>
            <label className="filter-field">
              <span>Estado</span>
              <select disabled={loading} value={filters.estado ?? ""} onChange={(event) => onFiltersChange({ ...filters, estado: (event.target.value || undefined) as OmieDownloadEstado | undefined })}>
                <option value="">Todos</option>
                <option value="PENDIENTE">PENDIENTE</option>
                <option value="DESCARGANDO">DESCARGANDO</option>
                <option value="DESCARGADO">DESCARGADO</option>
                <option value="PROCESADO">PROCESADO</option>
                <option value="SIN_DATOS">SIN_DATOS</option>
                <option value="ERROR">ERROR</option>
              </select>
            </label>
            <label className="filter-field">
              <span>Sesión</span>
              <input disabled={loading} inputMode="numeric" maxLength={2} value={filters.sesion ?? ""} onChange={(event) => onFiltersChange({ ...filters, sesion: normalizeOmieSesionInput(event.target.value) })} />
            </label>
            <button className="secondary-button" disabled={loading} onClick={onApply} type="button">
              <Search size={16} />
              Aplicar
            </button>
          </div>
        </div>
        <div className="panel omie-operational-panel">
          <PanelTitle icon={<BarChart3 size={18} />} title="Nueva descarga" subtitle="Edición del borrador actual" />
          <div className="omie-toolbar compact">
            <label className="filter-field">
              <span>Código OMIE</span>
              <select disabled={loading} value={draft.codigoOmie} onChange={(event) => updateDraft({ codigoOmie: event.target.value as OmieDownloadCodigo })}>
                <option value="5302">5302 - PVD</option>
                <option value="5608">5608 - PHF</option>
                <option value="5219">5219 - Incrementos IDA</option>
                <option value="5202">5202 - Mercado Diario</option>
                <option value="5603">5603 - Intradiario</option>
                <option value="4125">4125 - XBID</option>
                <option value="4121">4121 - Transacciones</option>
                <option value="9230">9230 - REER oficial</option>
              </select>
            </label>
            {!requiresRange && (
              <label className="filter-field">
                <span>Fecha</span>
                <input disabled={loading} type="date" value={draftFecha} onChange={(event) => updateDraft({ fecha: event.target.value })} />
              </label>
            )}
            {requiresRange && (
              <>
                <label className="filter-field">
                  <span>Fecha desde</span>
                  <input disabled={loading} type="date" value={draftFechaDesde} onChange={(event) => updateDraft({ fechaDesde: event.target.value })} />
                </label>
                <label className="filter-field">
                  <span>Fecha hasta</span>
                  <input disabled={loading} type="date" value={draftFechaHasta} onChange={(event) => updateDraft({ fechaHasta: event.target.value })} />
                </label>
              </>
            )}
            {requiresProgramUnit && (
              <label className="filter-field">
                <span>Unidad ofertante</span>
                <select disabled={loading} value={draftUnidad} onChange={(event) => updateDraft({ uOfertante: event.target.value as "STROC01" | "STRRE01" })}>
                  <option value="STROC01">STROC01 · Compra</option>
                  <option value="STRRE01">STRRE01 · Venta</option>
                </select>
              </label>
            )}
            {requiresSesion && (
              <label className="filter-field">
                <span>Sesión</span>
                <input disabled={loading} inputMode="numeric" maxLength={2} value={draftSesion} onChange={(event) => updateDraft({ sesion: normalizeOmieSesionInput(event.target.value) })} />
              </label>
            )}
            {requiresOfficialReer && (
              <>
                <label className="filter-field">
                  <span>Versión</span>
                  <input disabled={loading} min={1} type="number" value={draftVersion} onChange={(event) => updateDraft({ version: Number(event.target.value) })} />
                </label>
                <label className="filter-field">
                  <span>Agente</span>
                  <input disabled={loading} value={draftAgente} onChange={(event) => updateDraft({ agente: event.target.value.toUpperCase() })} />
                </label>
              </>
            )}
          </div>
          <div className="omie-toolbar compact" style={{ marginTop: 12 }}>
            <button className="secondary-button" disabled={loading} onClick={onDownload} type="button">
              <Download size={16} />
              Descargar
            </button>
            <button className="secondary-button" disabled={loading} onClick={onForceDownload} type="button">
              <Download size={16} />
              Descargar forzada
            </button>
            <button className="secondary-button" disabled={loading} onClick={onDownloadDay} type="button">
              <FileDown size={16} />
              Descargar día
            </button>
            <button className="secondary-button" disabled={loading} onClick={onForceDownloadDay} type="button">
              <FileDown size={16} />
              Descargar día forzada
            </button>
          </div>
          {feedback && <div className={`omie-download-feedback ${feedback.tone}`} role={feedback.tone === "error" ? "alert" : "status"}>{feedback.text}</div>}
        </div>
      </div>

      <OmieRestrictionsSection />

      <div className="panel wide omie-compact-detail">
        <PanelTitle icon={<Clock3 size={18} />} title="Automatismo OMIE" subtitle={automation.active ? "Activo" : "Pausado"} />
        <div className="omie-toolbar compact">
          <label className="filter-field">
            <span>Estado</span>
            <select disabled={loading} value={automation.active ? "yes" : "no"} onChange={(event) => updateAutomation({ active: event.target.value === "yes" })}>
              <option value="yes">Activo</option>
              <option value="no">Pausado</option>
            </select>
          </label>
          <label className="filter-field">
            <span>Días atrás</span>
            <input disabled={loading} min={1} max={31} type="number" value={automation.daysBack} onChange={(event) => updateAutomation({ daysBack: Number(event.target.value) })} />
          </label>
          {automation.sessions.map((session, index) => (
            <label className="filter-field" key={index}>
              <span>Sesión {index + 1}</span>
              <AutomationTimeSelect disabled={loading} value={session} onChange={(value) => updateAutomationSession(index, value)} />
            </label>
          ))}
          <button className="secondary-button" disabled={loading || !automationConfig} onClick={() => onAutomationSave(automation)} type="button">
            <Clock3 size={16} />
            Guardar
          </button>
          <button className="secondary-button" disabled={loading || !automationConfig} onClick={onAutomationRunNow} type="button">
            <FileDown size={16} />
            Ejecutar ahora
          </button>
        </div>
        <div className="technical-kpis">
          <div className="technical-kpi neutral">
            <span>Modo</span>
            <strong>Forzado</strong>
            <small>Igual que descarga día forzada</small>
          </div>
          <div className="technical-kpi neutral">
            <span>Última sesión</span>
            <strong>{automation.lastRunKey ?? "-"}</strong>
            <small>{automation.lastRunAt ? formatAutomationLocalDateTime(automation.lastRunAt) : "Sin ejecución"}</small>
          </div>
          {latestAutomationRun && (
            <div className="technical-kpi neutral">
              <span>Última ejecución manual</span>
              <strong>{latestAutomationRun.procesadas.toLocaleString("es-ES")} procesadas</strong>
              <small>{latestAutomationRun.errores.toLocaleString("es-ES")} errores · {formatDurationMs(latestAutomationRun.tiempoTotalMs)}</small>
            </div>
          )}
        </div>
      </div>

      {job && <OmieBatchJobPanel job={job} jobs={jobList} selectedId={chosenJobId ?? job.id}
        onSelect={(id) => {
          chosenJobIdRef.current = id;
          setChosenJobId(id);
          void getOmieBatchJob(id).then((next) => { if (chosenJobIdRef.current === id) { setJob(next); setJobError(undefined); } })
            .catch((error) => setJobError(error instanceof Error ? error.message : "No se pudo consultar el trabajo OMIE."));
        }} />}
      {jobError && <div className="omie-download-feedback error" role="alert">{jobError}</div>}

      {latestDailyBulkDownload && (
        <div className="panel wide omie-compact-detail">
          <PanelTitle icon={<TrendingUp size={18} />} title="Descarga diaria" subtitle={`${latestDailyBulkDownload.fecha} · ${latestDailyBulkDownload.force ? "forzada" : "normal"}`} />
          <div className="technical-kpis">
            <div className="technical-kpi neutral">
              <span>Consultas</span>
              <strong>{latestDailyBulkDownload.totalConsultasEjecutadas.toLocaleString("es-ES")}</strong>
              <small>de {latestDailyBulkDownload.totalConsultas.toLocaleString("es-ES")}</small>
            </div>
            <div className="technical-kpi neutral">
              <span>Procesadas</span>
              <strong>{latestDailyBulkDownload.procesadas.toLocaleString("es-ES")}</strong>
              <small>{latestDailyBulkDownload.sinDatos.toLocaleString("es-ES")} sin datos</small>
            </div>
            <div className="technical-kpi neutral">
              <span>Errores</span>
              <strong>{latestDailyBulkDownload.errores.toLocaleString("es-ES")}</strong>
              <small>{formatDurationMs(latestDailyBulkDownload.tiempoTotalMs)}</small>
            </div>
            <div className="technical-kpi neutral">
              <span>Exclusión 8100</span>
              <strong>{latestDailyBulkDownload.bloqueadas.toLocaleString("es-ES")}</strong>
              <small>{latestDailyBulkDownload.aplazadas.toLocaleString("es-ES")} aplazadas automáticamente</small>
            </div>
          </div>
          <div className="omie-download-results-wrap">
            <table className="omie-download-results-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Módulo</th>
                  <th>Consulta</th>
                  <th>Unidad</th>
                  <th>Estado</th>
                  <th>Registros</th>
                  <th>Mensaje</th>
                  <th>Download</th>
                </tr>
              </thead>
              <tbody>
                {latestDailyBulkDownload.resultados.map((item) => (
                  <tr key={`${item.codigoOmie}-${item.consulta}-${item.sesion ?? ""}-${item.uOfertante ?? ""}`}>
                    <td>{item.codigoOmie}</td>
                    <td>{item.modulo}</td>
                    <td>{item.consulta}</td>
                    <td>{item.uOfertante ?? "-"}</td>
                    <td><span className={`omie-result-status ${item.estado.toLowerCase()}`}>{formatDownloadResultStatus(item.estado)}</span></td>
                    <td>{item.estado === "BLOQUEADA" || item.estado === "APLAZADA" ? "—" : formatNumber(item.registros)}</td>
                    <td>{item.mensaje}</td>
                    <td>{item.downloadId ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <TechnicalDataTable
        columns={historyColumns}
        exportFileName="omie-descargas-control"
        getDuplicateKey={(row) => row.id}
        getGroupLabel={() => ""}
        getRowId={(row) => row.id}
        getRowQuality={buildOmieDownloadControlQuality}
        hasNext={false}
        kpis={[]}
        loading={loading}
        onPageChange={() => undefined}
        onPageSizeChange={() => undefined}
        page={0}
        pageSize={Math.max(descargas.length, 1)}
        rows={descargas}
        showModeSelector={false}
        showPagination={false}
        title="Histórico de descargas OMIE"
      />

      {selectedDetail && (
        <OmieDownloadDetailDialog
          detail={selectedDetail}
          loading={loading}
          onClose={onCloseDetail}
          onReprocess={onReprocess}
          onRedownload={onRedownload}
        />
      )}
    </div>
  );
}

function AutomationTimeSelect({ disabled, value, onChange }: { disabled: boolean; value: string; onChange: (value: string) => void }) {
  const [hour = "00", minute = "00"] = normalizeAutomationTimeValue(value).split(":");

  return (
    <div className="omie-automation-time-select" aria-label="Hora local Madrid en formato 24 horas">
      <select disabled={disabled} value={hour} onChange={(event) => onChange(`${event.target.value}:${minute}`)}>
        {AUTOMATION_HOUR_OPTIONS.map((option) => (
          <option key={option} value={option}>
            {option} h
          </option>
        ))}
      </select>
      <select disabled={disabled} value={minute} onChange={(event) => onChange(`${hour}:${event.target.value}`)}>
        {AUTOMATION_MINUTE_OPTIONS.map((option) => (
          <option key={option} value={option}>
            {option} min
          </option>
        ))}
      </select>
    </div>
  );
}

function normalizeAutomationTimeValue(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return "00:00";
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isSafeInteger(hour) || !Number.isSafeInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return "00:00";
  }
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function formatAutomationLocalDateTime(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  return match ? `${match[3]}/${match[2]} ${match[4]}:${match[5]}` : value;
}

function formatMadridDateTime(value: string) {
  return `${new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "medium" }).format(new Date(value))} (Europe/Madrid)`;
}

function formatDownloadResultStatus(status: OmieDailyBulkDownloadResponse["resultados"][number]["estado"]) {
  return ({ PROCESADO: "Procesado", SIN_DATOS: "Sin datos", ERROR: "Error", OMITIDO: "Omitido",
    BLOQUEADA: "Bloqueada por 8100", APLAZADA: "Aplazada por 8100" } as const)[status];
}

function OmieDownloadDetailDialog({
  detail,
  loading,
  onClose,
  onReprocess,
  onRedownload
}: {
  detail: OmieDownloadDetail;
  loading: boolean;
  onClose: () => void;
  onReprocess: (row: OmieDownloadControlRow) => void;
  onRedownload: (row: OmieDownloadControlRow) => void;
}) {
  const periodLabel = `${formatFullDate(detail.fechaPrograma)}${detail.fechaHasta ? ` - ${formatFullDate(detail.fechaHasta)}` : ""}`;
  const sessionLabel = detail.sesion ? `Sesión ${detail.sesion}` : "Sin sesión";
  const hasError = detail.estado === "ERROR" && Boolean(detail.mensajeError);
  const hasNotice = detail.estado === "SIN_DATOS" && Boolean(detail.mensajeError);
  const controlSummary = {
    id: detail.id,
    estado: detail.estado,
    modulo: detail.modulo,
    consulta: detail.consulta,
    codigoOmie: detail.codigoOmie,
    tipoDocumento: detail.tipoDocumento,
    fechaPrograma: detail.fechaPrograma,
    fechaHasta: detail.fechaHasta,
    sesion: detail.sesion,
    fechaDescarga: detail.fechaDescarga,
    registros: detail.registros,
    hashContenido: detail.hashContenido,
    rawXmlDisponible: detail.rawXmlDisponible,
    rawJsonDisponible: detail.rawJsonDisponible,
    logDisponible: detail.logDisponible,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt
  };

  return (
    <div className="ops-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="ops-modal omie-detail-modal" role="dialog" aria-modal="true" aria-label="Detalle de descarga OMIE" onMouseDown={(event) => event.stopPropagation()}>
        <div className="ops-modal-head">
          <div>
            <strong>Detalle de descarga OMIE</strong>
            <span>{`${detail.modulo} / ${detail.consulta} / ${detail.codigoOmie}`}</span>
          </div>
          <button onClick={onClose} type="button">Cerrar</button>
        </div>
        <div className="ops-modal-body">
          <div className={`omie-detail-hero ${hasError ? "has-error" : ""}`}>
            <div className="omie-detail-title">
              <span>{detail.modulo}</span>
              <h2>{detail.consulta}</h2>
              <p>{detail.descripcion}</p>
            </div>
            <div className="omie-detail-status">
              <LoadStatusBadge status={detail.estado} />
              <strong>{detail.registros.toLocaleString("es-ES")}</strong>
              <small>registros</small>
            </div>
          </div>

          <div className="omie-detail-summary-grid">
            <div>
              <span>Periodo</span>
              <strong>{periodLabel}</strong>
              <small>{sessionLabel}</small>
            </div>
            <div>
              <span>Descarga</span>
              <strong>{formatDateTime(detail.fechaDescarga)}</strong>
              <small>{detail.nombreFichero ?? "Sin fichero"}</small>
            </div>
            <div>
              <span>Duración</span>
              <strong>{formatDurationMs(detail.tiempoEjecucionMs)}</strong>
              <small>versión {detail.version ?? "-"}</small>
            </div>
            <div>
              <span>Identificador</span>
              <strong>{detail.id.slice(0, 8)}</strong>
              <small>{detail.id}</small>
            </div>
          </div>

          <div className="omie-detail-action-bar">
            <button className="secondary-button" disabled={loading} onClick={() => onReprocess(detail)} type="button">
              <RotateCw size={16} />
              Reprocesar
            </button>
            <button className="secondary-button" disabled={loading} onClick={() => onRedownload(detail)} type="button">
              <Download size={16} />
              Redescargar
            </button>
          </div>

          {(hasError || hasNotice) && (
            <div className={`omie-detail-error${hasNotice ? " is-notice" : ""}`}>
              <strong>{hasError ? "Error registrado" : "Aviso de OMIE"}</strong>
              <span>{detail.mensajeError}</span>
            </div>
          )}

          <div className="omie-detail-grid">
            <div className="omie-detail-section">
              <div>
                <strong>Parámetros</strong>
                <span>Datos usados en la consulta OMIE</span>
              </div>
              <pre>{JSON.stringify(detail.parametrosUtilizados, null, 2)}</pre>
            </div>
            <div className="omie-detail-section">
              <div>
                <strong>Control</strong>
                <span>Estado interno y respuesta normalizada</span>
              </div>
              <pre>{JSON.stringify(controlSummary, null, 2)}</pre>
            </div>
            <div className="omie-detail-section wide">
              <div>
                <strong>JSON / RAW</strong>
                <span>Payload técnico almacenado para auditoría</span>
              </div>
              <pre>{JSON.stringify(detail.rawJson, null, 2)}</pre>
            </div>
            <div className="omie-detail-section wide">
              <div>
                <strong>Log</strong>
                <span>Trazabilidad reconstruida de la descarga</span>
              </div>
              <ol className="omie-detail-log">
                {detail.log.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function buildOmieDownloadHistoryColumns(
  onShowDetail: (row: OmieDownloadControlRow) => void,
  onReprocess: (row: OmieDownloadControlRow) => void,
  onRedownload: (row: OmieDownloadControlRow) => void
): Array<TechnicalColumn<OmieDownloadControlRow>> {
  return [
    {
      id: "fechaDescarga",
      label: "Descarga",
      width: 132,
      type: "date",
      filter: "text",
      sticky: true,
      value: (row) => row.fechaDescarga ?? "",
      render: (row) => formatDateTime(row.fechaDescarga)
    },
    { id: "modulo", label: "Módulo", width: 100, filter: "select", value: (row) => row.modulo },
    { id: "consulta", label: "Consulta", width: 118, filter: "text", value: (row) => row.consulta },
    {
      id: "codigoOmie",
      label: "Código",
      width: 72,
      type: "text",
      filter: "select",
      value: (row) => row.codigoOmie
    },
    { id: "tipoDocumento", label: "Tipo", width: 88, filter: "select", value: (row) => row.tipoDocumento },
    { id: "uOfertante", label: "Unidad", width: 90, filter: "select", value: (row) => row.uOfertante ?? "", render: (row) => row.uOfertante ?? "-" },
    {
      id: "fechaPrograma",
      label: "Fecha",
      width: 96,
      type: "date",
      filter: "text",
      value: (row) => row.fechaPrograma,
      render: (row) => formatFullDate(row.fechaPrograma)
    },
    {
      id: "fechaHasta",
      label: "Hasta",
      width: 96,
      type: "date",
      filter: "text",
      value: (row) => row.fechaHasta ?? "",
      render: (row) => (row.fechaHasta ? formatFullDate(row.fechaHasta) : "-")
    },
    { id: "sesion", label: "Sesión", width: 66, align: "right", filter: "select", value: (row) => row.sesion ?? "", render: (row) => row.sesion ?? "-" },
    { id: "estado", label: "Estado", width: 92, filter: "select", value: (row) => row.estado, render: (row) => <LoadStatusBadge status={row.estado} /> },
    {
      id: "registros",
      label: "Registros",
      width: 76,
      align: "right",
      type: "number",
      filter: "number",
      value: (row) => row.registros,
      render: (row) => formatNumber(row.registros)
    },
    {
      id: "tiempoEjecucionMs",
      label: "Duración",
      width: 86,
      align: "right",
      type: "number",
      filter: "number",
      value: (row) => row.tiempoEjecucionMs ?? null,
      render: (row) => formatDurationMs(row.tiempoEjecucionMs)
    },
    {
      id: "mensajeError",
      label: "Detalle",
      width: 180,
      filter: "text",
      visibility: "advanced",
      value: (row) => row.mensajeError ?? ""
    },
    {
      id: "rawXmlDisponible",
      label: "XML",
      width: 46,
      filter: "select",
      visibility: "advanced",
      value: (row) => (row.rawXmlDisponible ? "Sí" : "No"),
      render: (row) => (row.rawXmlDisponible ? "Sí" : "No")
    },
    {
      id: "rawJsonDisponible",
      label: "JSON",
      width: 50,
      filter: "select",
      visibility: "advanced",
      value: (row) => (row.rawJsonDisponible ? "Sí" : "No"),
      render: (row) => (row.rawJsonDisponible ? "Sí" : "No")
    },
    {
      id: "logDisponible",
      label: "Log",
      width: 46,
      filter: "select",
      visibility: "advanced",
      value: (row) => (row.logDisponible ? "Sí" : "No"),
      render: (row) => (row.logDisponible ? "Sí" : "No")
    },
    {
      id: "acciones",
      label: "Acciones",
      width: 104,
      filter: "text",
      visibility: "advanced",
      value: () => "",
      render: (row) => (
        <div className="row-actions omie-row-actions">
          <button className="secondary-button icon-only" onClick={() => onShowDetail(row)} title="Ver detalle" type="button">
            <Eye size={15} />
          </button>
          <button className="secondary-button icon-only" onClick={() => onReprocess(row)} title="Reprocesar" type="button">
            <RotateCw size={15} />
          </button>
          <button className="secondary-button icon-only" onClick={() => onRedownload(row)} title="Redescargar" type="button">
            <Download size={15} />
          </button>
        </div>
      )
    }
  ];
}

function buildOmieDownloadControlQuality(row: OmieDownloadControlRow): RowQuality {
  return {
    tone: row.estado === "ERROR" ? "danger" : row.estado === "PROCESADO" ? "ok" : "warning",
    labels: row.mensajeError ? [row.mensajeError] : []
  };
}

export function normalizeOmieDownloadRequest(draft: any) {
  if (!draft || typeof draft !== "object") {
    return null;
  }

  const codigoOmie = typeof draft.codigoOmie === "string" ? draft.codigoOmie.trim() : "";
  if (!["5302", "5608", "5219", "5202", "5603", "4125", "4121", "9230"].includes(codigoOmie)) {
    return null;
  }

  const fecha = normalizeDownloadDate(draft.fecha);
  const fechaDesde = normalizeDownloadDate(draft.fechaDesde);
  const fechaHasta = normalizeDownloadDate(draft.fechaHasta);
  const sesion = typeof draft.sesion === "string" && draft.sesion.trim() ? normalizeOmieSesionInput(draft.sesion) : undefined;

  if (codigoOmie === "5608" || codigoOmie === "5603") {
    if (!fecha || !sesion) {
      return null;
    }
    return { codigoOmie: codigoOmie as OmieDownloadCodigo, fecha, sesion, uOfertante: codigoOmie === "5608" ? draft.uOfertante ?? "STROC01" : undefined } satisfies OmieDownloadExecuteRequest;
  }

  if (codigoOmie === "4121") {
    const resolvedDesde = fechaDesde ?? fecha;
    const resolvedHasta = fechaHasta ?? fecha ?? fechaDesde;
    if (!resolvedDesde || !resolvedHasta) {
      return null;
    }
    return {
      codigoOmie: codigoOmie as OmieDownloadCodigo,
      fecha: resolvedDesde,
      fechaDesde: resolvedDesde,
      fechaHasta: resolvedHasta
    } satisfies OmieDownloadExecuteRequest;
  }

  if (codigoOmie === "9230") {
    if (!fecha) {
      return null;
    }
    const version = Number(draft.version ?? 1);
    const agente = typeof draft.agente === "string" && draft.agente.trim() ? draft.agente.trim().toUpperCase() : "STROM";
    if (!Number.isSafeInteger(version) || version < 1 || !agente) {
      return null;
    }
    return { codigoOmie: codigoOmie as OmieDownloadCodigo, fecha, version, agente } satisfies OmieDownloadExecuteRequest;
  }

  if (!fecha) {
    return null;
  }

  return { codigoOmie: codigoOmie as OmieDownloadCodigo, fecha, uOfertante: codigoOmie === "5302" || codigoOmie === "5219" ? draft.uOfertante ?? "STROC01" : undefined } satisfies OmieDownloadExecuteRequest;
}

export function getOmieDailyBulkDate(draft: any) {
  return normalizeDownloadDate(draft?.fecha ?? draft?.fechaDesde ?? draft?.fechaHasta) ?? "";
}

export function formatDurationMs(ms: number | null | undefined) {
  const totalMs = typeof ms === "number" && Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0;
  if (totalMs < 1000) {
    return `${totalMs} ms`;
  }
  const totalSeconds = Math.floor(totalMs / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  if (hours > 0) {
    return `${hours}h ${minutes.toString().padStart(2, "0")}m ${seconds.toString().padStart(2, "0")}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds.toString().padStart(2, "0")}s`;
  }
  return `${seconds}s`;
}

function normalizeDownloadDate(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return undefined;
  }
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : trimmed;
}
