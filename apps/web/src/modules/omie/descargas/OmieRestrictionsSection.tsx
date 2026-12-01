import { useMemo, useState } from "react";
import { getOmieRestrictionSnapshot, type OmieRestrictionSnapshot } from "../../../api";

type Kind = "8100" | "8101";
type Row = OmieRestrictionSnapshot["rows"][number];
type SortKey = "code" | "title" | "hourStart" | "hourEnd" | "accessType" | "agentMs" | "certMs";

function isExclusion(row: Row): row is Extract<Row, { hourStart: string }> {
  return "hourStart" in row;
}

export function formatExactSeconds(milliseconds: number): string {
  const whole = Math.trunc(milliseconds / 1000);
  const fraction = String(milliseconds % 1000).padStart(3, "0").replace(/0+$/, "");
  return fraction ? `${whole},${fraction} s` : `${whole} s`;
}

function formatAge(milliseconds: number | null): string {
  if (milliseconds === null) return "Sin respuesta válida";
  if (milliseconds < 60_000) return `${Math.floor(milliseconds / 1000)} s`;
  if (milliseconds < 3_600_000) return `${Math.floor(milliseconds / 60_000)} min ${Math.floor(milliseconds % 60_000 / 1000)} s`;
  return `${Math.floor(milliseconds / 3_600_000)} h ${Math.floor(milliseconds % 3_600_000 / 60_000)} min`;
}

function formatUtcDateTime(value: string): string {
  return `${new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", dateStyle: "short", timeStyle: "medium" }).format(new Date(value))} UTC`;
}

function sortValue(row: Row, key: SortKey): string | number {
  if (key === "code" || key === "title") return row[key] ?? "";
  if (isExclusion(row)) return key === "hourStart" || key === "hourEnd" || key === "accessType" ? row[key] : "";
  return key === "agentMs" || key === "certMs" ? row[key] : "";
}

export function OmieRestrictionsSection() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("8100");
  const [snapshots, setSnapshots] = useState<Partial<Record<Kind, OmieRestrictionSnapshot>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("code");
  const [descending, setDescending] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const snapshot = snapshots[kind];

  async function read(selected: Kind) {
    setLoading(true);
    setError(null);
    try {
      const result = await getOmieRestrictionSnapshot(selected);
      setSnapshots((current) => ({ ...current, [selected]: result }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo leer PostgreSQL.");
    } finally {
      setLoading(false);
    }
  }

  function selectKind(selected: Kind) {
    setKind(selected);
    setSearch("");
    setSort("code");
    setDescending(false);
    setPage(1);
    if (!snapshots[selected]) void read(selected);
  }

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("es");
    const rows = (snapshot?.rows ?? []).filter((row) => !term || row.code.toLocaleLowerCase("es").includes(term) || row.title?.toLocaleLowerCase("es").includes(term));
    return [...rows].sort((left, right) => {
      const a = sortValue(left, sort);
      const b = sortValue(right, sort);
      const result = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "es", { numeric: true });
      return descending ? -result : result;
    });
  }, [snapshot, search, sort, descending]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((Math.min(page, pages) - 1) * pageSize, Math.min(page, pages) * pageSize);

  function sortBy(key: SortKey) {
    if (key === sort) setDescending(!descending);
    else { setSort(key); setDescending(false); }
    setPage(1);
  }

  return <section className="panel wide omie-restrictions" aria-label="Restricciones OMIE">
    <div className="omie-restrictions-head">
      <div><h2>Restricciones OMIE</h2><p>Últimas respuestas válidas guardadas en PostgreSQL. Vista de solo lectura.</p></div>
      <button className="secondary-button" type="button" aria-expanded={open} onClick={() => { if (!open && !snapshots[kind]) void read(kind); setOpen(!open); }}>{open ? "Ocultar" : "Ver restricciones"}</button>
    </div>
    {open && <>
      <div className="omie-restrictions-actions">
        <div className="omie-restrictions-tabs" role="tablist" aria-label="Tipo de restricción">
          {(["8100", "8101"] as const).map((code) => <button key={code} type="button" role="tab" aria-selected={kind === code} className={kind === code ? "active" : ""} onClick={() => selectKind(code)}>{code}</button>)}
        </div>
        <button className="secondary-button" type="button" disabled={loading} onClick={() => void read(kind)}>Actualizar vista</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading && <p role="status">Leyendo PostgreSQL…</p>}
      {snapshot && <>
        <div className="omie-restrictions-meta">
          <div><span>Entorno activo</span><strong>{snapshot.environment}</strong></div>
          <div><span>Respuesta válida obtenida</span><strong>{snapshot.obtainedAtUtc ? formatUtcDateTime(snapshot.obtainedAtUtc) : "Sin snapshot válido"}</strong></div>
          <div><span>Antigüedad al leer</span><strong>{formatAge(snapshot.ageMs)}</strong></div>
          <div><span>Filas del snapshot</span><strong>{snapshot.rowCount}</strong></div>
          <div><span>Máximo local</span><strong>{snapshot.maxAgeSeconds === null ? "No configurado" : `${snapshot.maxAgeSeconds} s`}</strong></div>
          <div><span>Estado política local</span><strong>{snapshot.policyState === "VIGENTE" ? "Vigente" : snapshot.policyState === "CADUCADO" ? "Caducado" : snapshot.policyState === "SIN_SNAPSHOT" ? "Sin snapshot" : "Sin política"}</strong></div>
          <div><span>Control</span><strong>{snapshot.controlActive ? "Activo" : "Desactivado"}</strong></div>
          <div><span>Refresco bajo demanda</span><strong>{snapshot.refreshActive ? "Activo" : "Desactivado"}</strong></div>
          {snapshot.refreshActive && <div><span>Estado del refresco</span><strong>{snapshot.refreshStatus === "ACTUALIZANDO" ? "Actualizando" : snapshot.refreshStatus === "ERROR_EN_PAUSA" ? "Error; en pausa" : snapshot.refreshStatus === "ULTIMO_INTENTO_FALLIDO" ? "Último intento fallido" : "En espera de actividad"}</strong></div>}
        </div>
        <p className="omie-restrictions-note">La antigüedad y el estado corresponden al instante de lectura. El máximo es una política de esta aplicación; OMIE no comunica una vigencia oficial en estas respuestas.</p>
        {kind === "8100" && <p className="omie-restrictions-note">Zona aplicada por la aplicación: <strong>{snapshot.localTimeZone ?? "No configurada"}</strong>. Zona en la respuesta original: <strong>No informado por OMIE</strong>. Tratamiento de extremos en la respuesta: <strong>No informado por OMIE</strong>. Política local: ambos extremos incluidos y 1 segundo de margen tras HoraFin. Las horas se muestran tal como llegaron, sin conversión del navegador.</p>}
        {!snapshot.obtainedAtUtc ? <p className="empty-state">No hay respuesta válida de {kind} guardada para {snapshot.environment}.</p> : <>
          <div className="omie-restrictions-filter">
            <label>Búsqueda por código o título <input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
            <label>Filas por página <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label>
          </div>
          <div className="omie-restrictions-table-wrap"><table><thead><tr>
            {([...["code", "title"], ...(kind === "8100" ? ["hourStart", "hourEnd", "accessType"] : ["agentMs", "certMs"])] as SortKey[]).map((key) => <th key={key}><button type="button" onClick={() => sortBy(key)} aria-label={`Ordenar por ${key}`}>{({ code: "Código de consulta", title: "Título", hourStart: "HoraIni", hourEnd: "HoraFin", accessType: "TipoAcceso", agentMs: "Mínimo por agente", certMs: "Mínimo por certificado" } as Record<SortKey, string>)[key]} {sort === key ? descending ? "↓" : "↑" : ""}</button></th>)}
          </tr></thead><tbody>
            {visible.map((row, index) => <tr key={`${row.code}-${isExclusion(row) ? `${row.hourStart}-${row.hourEnd}-${row.accessType}` : "minimum"}-${index}`}>
              <td>{row.code}</td><td>{row.title || "—"}</td>
              {isExclusion(row) ? <><td>{row.hourStart}</td><td>{row.hourEnd}</td><td>{row.accessType}</td></> : <><td>{row.agentMs} ms <small>({formatExactSeconds(row.agentMs)})</small></td><td>{row.certMs} ms <small>({formatExactSeconds(row.certMs)})</small></td></>}
            </tr>)}
          </tbody></table></div>
          {filtered.length === 0 && <p className="empty-state">No hay filas que coincidan con la búsqueda.</p>}
          <div className="omie-restrictions-pagination"><span>{filtered.length} coincidencias · Página {Math.min(page, pages)} de {pages}</span><button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button><button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</button></div>
        </>}
      </>}
    </>}
  </section>;
}
