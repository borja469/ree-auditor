import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronRight, Clock3, Layers3, LoaderCircle } from "lucide-react";
import type { OmieBatchJob, OmieBatchJobListItem, OmieDailyBulkDownloadItem } from "../../../api";

const STATUS_LABEL: Record<OmieBatchJob["status"], string> = {
  PENDING: "En cola",
  RUNNING: "En curso",
  COMPLETED: "Finalizado",
  COMPLETED_WITH_ERRORS: "Con incidencias",
  INTERRUPTED: "Interrumpido"
};

const ITEM_LABEL: Record<OmieDailyBulkDownloadItem["estado"], string> = {
  PROCESADO: "Procesado",
  PENDIENTE: "Pendiente",
  SIN_DATOS: "Sin datos",
  ERROR: "Error",
  OMITIDO: "Omitido",
  BLOQUEADA: "Bloqueada",
  APLAZADA: "Aplazada",
  ESPERANDO_PUBLICACION: "Esperando publicación"
};

type Props = {
  job: OmieBatchJob;
  jobs: OmieBatchJobListItem[];
  selectedId: string;
  onSelect: (id: string) => void;
};

export function OmieBatchJobPanel({ job, jobs, selectedId, onSelect }: Props) {
  const [detailFilter, setDetailFilter] = useState<"all" | "issues">("all");
  useEffect(() => setDetailFilter("all"), [job.id]);

  const stats = useMemo(() => {
    const count: Record<OmieDailyBulkDownloadItem["estado"], number> = {
      PROCESADO: 0, PENDIENTE: 0, SIN_DATOS: 0, ERROR: 0, OMITIDO: 0, BLOQUEADA: 0, APLAZADA: 0, ESPERANDO_PUBLICACION: 0
    };
    for (const { item } of job.results) count[item.estado] += 1;
    return count;
  }, [job.results]);
  const issueCount = stats.ERROR + stats.BLOQUEADA;
  const progress = Math.min(100, Math.round((job.completed / Math.max(job.total, 1)) * 100));
  const active = job.status === "RUNNING" || job.status === "PENDING";
  const request = job.request;
  const scope = job.kind === "DAY" && "fecha" in request
    ? `${formatDate(request.fecha)} · ${request.force ? "forzada" : "normal"}`
    : job.kind === "AUTOMATION" && "dates" in request
      ? `${request.dates.length} días · ${request.dates.map(formatDate).join(", ")}`
      : "Lote OMIE";
  const started = job.startedAt ?? job.createdAt;
  const elapsed = formatDurationMs(Math.max(0, new Date(job.finishedAt ?? Date.now()).getTime() - new Date(started).getTime()));
  const visible = detailFilter === "issues"
    ? job.results.filter(({ item }) => item.estado === "ERROR" || item.estado === "BLOQUEADA")
    : job.results;

  return (
    <section className={`panel wide omie-job-panel ${job.status.toLowerCase()}`} aria-labelledby="omie-job-title">
      <div className="omie-job-header">
        <div className="omie-job-heading">
          <span className="omie-job-eyebrow">{job.environment} · {job.kind === "DAY" ? "Descarga diaria" : "Automatismo"}</span>
          <h2 id="omie-job-title">Trabajo de descargas OMIE</h2>
          <p>{scope}</p>
        </div>
        <span className={`omie-job-state ${job.status.toLowerCase()}`}>
          {job.status === "RUNNING" ? <LoaderCircle size={16} className="omie-job-spin" />
            : job.status === "COMPLETED" ? <CheckCircle2 size={16} />
              : job.status === "INTERRUPTED" || job.status === "COMPLETED_WITH_ERRORS" ? <AlertCircle size={16} /> : <Clock3 size={16} />}
          {STATUS_LABEL[job.status]}
        </span>
      </div>

      {jobs.length > 1 && <label className="omie-job-history">
        <span>Otros trabajos</span>
        <select value={selectedId} onChange={(event) => onSelect(event.target.value)}>
          {jobs.map((entry) => <option key={entry.id} value={entry.id}>
            {formatDateTime(entry.createdAt)} · {entry.kind === "DAY" ? "Día" : "Automatismo"} · {STATUS_LABEL[entry.status]} ({entry.completed}/{entry.total})
          </option>)}
        </select>
      </label>}

      <div className="omie-job-progress-head" aria-live="polite">
        <div><strong>{job.completed}<span> / {job.total}</span></strong><small>consultas terminadas</small></div>
        <strong className="omie-job-percent">{progress}%</strong>
      </div>
      <progress className="omie-job-progress" value={job.completed} max={Math.max(job.total, 1)}
        aria-label="Progreso de consultas OMIE" />
      <div className="omie-job-progress-foot">
        <span><Clock3 size={14} /> {active ? "Tiempo transcurrido" : "Duración"}: {elapsed}</span>
        <span>{formatDateTime(job.createdAt)}</span>
      </div>

      {job.status === "RUNNING" && <div className="omie-job-current">
        <LoaderCircle size={17} className="omie-job-spin" />
        <div><strong>Consulta en curso</strong><span>{job.current ?? "Preparando la siguiente consulta"}</span></div>
      </div>}
      {job.status === "PENDING" && <div className="omie-job-current pending">
        <Layers3 size={17} />
        <div><strong>Esperando turno</strong><span>Este trabajo comenzará cuando termine el que está en curso.</span></div>
      </div>}
      {job.status === "INTERRUPTED" && <div className="omie-job-alert" role="alert">
        <AlertCircle size={18} /><div><strong>Trabajo interrumpido</strong><p>{job.error ?? "Comprueba la consulta en curso antes de volver a descargar."}</p>
          {job.current && <small>Última consulta en curso: {job.current}</small>}</div>
      </div>}
      {job.status === "COMPLETED_WITH_ERRORS" && <div className="omie-job-alert" role="status">
        <AlertCircle size={18} /><div><strong>Finalizado con incidencias</strong><p>Revisa las consultas con error o bloqueadas antes de repetir la descarga.</p></div>
      </div>}

      <div className="omie-job-stats">
        <div className="good"><strong>{stats.PROCESADO}</strong><span>Procesadas</span></div>
        <div><strong>{stats.PENDIENTE}</strong><span>Pendientes</span></div>
        <div><strong>{stats.ESPERANDO_PUBLICACION}</strong><span>Esperando publicación</span></div>
        <div><strong>{stats.SIN_DATOS}</strong><span>Sin datos</span></div>
        <div className={issueCount ? "danger" : ""}><strong>{issueCount}</strong><span>Errores y bloqueos</span></div>
        <div><strong>{stats.APLAZADA + stats.OMITIDO}</strong><span>Aplazadas u omitidas</span></div>
      </div>

      {issueCount > 0 && <div className="omie-job-issues">
        <strong>Incidencias recientes</strong>
        {job.results.filter(({ item }) => item.estado === "ERROR" || item.estado === "BLOQUEADA").slice(-3).map(({ fecha, item }, index) =>
          <div key={`${fecha}-${item.codigoOmie}-${item.sesion ?? ""}-${index}`}>
            <span>{formatDate(fecha)} · {item.codigoOmie}{item.sesion ? ` / ${item.sesion}` : ""}</span>
            <p>{item.mensaje}</p>
          </div>)}
      </div>}

      <details className="omie-job-details">
        <summary><ChevronRight size={16} /> Ver detalle de consultas <span>{job.results.length} registradas</span></summary>
        <div className="omie-job-filter" role="group" aria-label="Filtrar resultados del trabajo">
          <button type="button" className={detailFilter === "all" ? "active" : ""} onClick={() => setDetailFilter("all")}>Todas ({job.results.length})</button>
          <button type="button" className={detailFilter === "issues" ? "active" : ""} onClick={() => setDetailFilter("issues")}>Incidencias ({issueCount})</button>
        </div>
        {visible.length === 0 ? <p className="omie-job-empty">{detailFilter === "issues" ? "No hay incidencias registradas." : "Las consultas aparecerán aquí al terminar."}</p>
          : <div className="omie-job-results-scroll"><table className="omie-job-results-table">
            <thead><tr><th>Fecha</th><th>Consulta</th><th>Estado</th><th>Registros</th><th>Detalle</th></tr></thead>
            <tbody>{visible.map(({ fecha, item }, index) => <tr key={`${fecha}-${item.codigoOmie}-${item.sesion ?? ""}-${item.uOfertante ?? ""}-${index}`}>
              <td>{formatDate(fecha)}</td>
              <td><strong>{item.codigoOmie}</strong><small>{item.consulta}{item.sesion ? ` · Sesión ${item.sesion}` : ""}{item.uOfertante ? ` · ${item.uOfertante}` : ""}</small></td>
              <td><span className={`omie-result-status ${item.estado.toLowerCase()}`}>{ITEM_LABEL[item.estado]}</span></td>
              <td>{item.registros.toLocaleString("es-ES")}</td>
              <td>{item.mensaje}</td>
            </tr>)}</tbody>
          </table></div>}
      </details>
    </section>
  );
}

function formatDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
}

function formatDurationMs(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}
