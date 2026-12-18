import type { OmieDownloadCodigo, OmiePublicationRule } from "../../../api";

type Props = {
  rules: OmiePublicationRule[];
  options: Array<{ code: OmieDownloadCodigo; label: string }>;
  disabled: boolean;
  onChange: (rules: OmiePublicationRule[]) => void;
};

export function OmiePublicationRulesEditor({ rules, options, disabled, onChange }: Props) {
  const choices = options.flatMap(({ code, label }) => (code === "5603" || code === "5608" ? ["01", "02", "03"] : [null])
    .map((session) => ({ code, session, label: `${label}${session ? ` · Sesión ${session}` : ""}`, key: `${code}:${session ?? ""}` })))
    .filter((choice) => !rules.some((rule) => rule.code === choice.code && rule.session === choice.session));
  const update = (index: number, patch: Partial<OmiePublicationRule>) => onChange(rules.map((rule, i) => i === index ? { ...rule, ...patch } : rule));
  return <section className="omie-publication-editor" aria-labelledby="omie-publication-title">
    <strong id="omie-publication-title">Esperar publicación</strong>
    <p>Impide consultar antes de la hora indicada, también al forzar. D es la fecha solicitada (entrega o programa según la consulta); en rangos se usa la fecha hasta. Horario de Madrid, con cambio de hora automático.</p>
    {rules.map((rule, index) => <div className="omie-publication-row" key={`${rule.code}:${rule.session}`}>
      <strong>{options.find(({ code }) => code === rule.code)?.label ?? rule.code}{rule.session ? ` · S${rule.session}` : ""}</strong>
      <label className="filter-field"><span>Día de habilitación</span>
        <select disabled={disabled} value={rule.dayOffset} onChange={(event) => update(index, { dayOffset: Number(event.target.value) })}>
          <option value={-1}>D−1 · Día anterior</option><option value={0}>D · Mismo día</option><option value={1}>D+1 · Día siguiente</option>
        </select>
      </label>
      <label className="filter-field"><span>Hora de Madrid</span>
        <input required type="time" step={60} disabled={disabled} value={rule.time} onChange={(event) => update(index, { time: event.target.value })} />
      </label>
      <button type="button" className="secondary-button" disabled={disabled} aria-label={`Quitar regla ${rule.code}${rule.session ? ` sesión ${rule.session}` : ""}`} onClick={() => onChange(rules.filter((_, i) => i !== index))}>Quitar</button>
    </div>)}
    {!rules.length && <p>No hay consultas con espera de publicación configurada.</p>}
    <label className="filter-field"><span>Añadir consulta a la espera de publicación</span>
      <select value="" disabled={disabled || !choices.length} onChange={(event) => {
        const choice = choices.find(({ key }) => key === event.target.value);
        if (choice) onChange([...rules, { code: choice.code, session: choice.session, dayOffset: -1, time: "" }]);
      }}>
        <option value="">Selecciona consulta y sesión</option>
        {choices.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    <small>Completa la hora y pulsa «Guardar configuración de descargas». Las reglas guardadas se aplican a las próximas comprobaciones manuales y automáticas, incluso con el automatismo pausado. No crean nuevos horarios de ejecución.</small>
  </section>;
}
