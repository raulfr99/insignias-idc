import { useEffect, useMemo, useState } from 'react';
import { Pencil, Copy, Trash2, User, RefreshCw } from 'lucide-react';
import {
  copyTemplateFrom,
  deleteTemplate,
  fetchEvents,
  fetchTemplate,
  fetchTemplatesBatch,
  saveTemplate,
  templatePreviewUrl,
} from '../api.js';
import { templateStatusLabel } from '../utils/labels.js';

const TIPOS = [
  { value: 'seminario', label: 'Seminario' },
  { value: 'curso', label: 'Curso' },
  { value: 'taller', label: 'Taller' },
  { value: 'diplomado', label: 'Diplomado' },
  { value: 'conferencia', label: 'Conferencia' },
];

export default function TemplateSection({ eventId, attendees, onTemplateChange }) {
  const [template, setTemplate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [showCopy, setShowCopy] = useState(false);
  const [previewAttendeeId, setPreviewAttendeeId] = useState('');
  const [previewVersion, setPreviewVersion] = useState(0);

  // Formulario
  const [form, setForm] = useState({
    insignia: null,
    insigniaPreview: null,
    tipoEvento: 'seminario',
    formato: 'Teórico práctico',
    horas: '',
    modalidad: '',
    ciudad: '',
  });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchTemplate(eventId)
      .then((t) => { if (alive) { setTemplate(t); setEditing(!t); if (t) applyToForm(t); } })
      .catch((e) => alive && setError(e?.response?.data?.error || e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [eventId]);

  function applyToForm(t) {
    setForm((prev) => ({
      ...prev,
      insignia: null,
      insigniaPreview: null,
      tipoEvento: t.tipoEvento || 'seminario',
      formato: t.formato || 'Teórico práctico',
      horas: t.overrides?.horas ?? '',
      modalidad: t.overrides?.modalidad ?? '',
      ciudad: t.overrides?.ciudad ?? '',
    }));
  }

  function onInsignia(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setForm((f) => ({ ...f, insignia: file, insigniaPreview: url }));
  }

  async function onSave() {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveTemplate(eventId, form);
      setTemplate(saved);
      applyToForm(saved);
      setEditing(false);
      setPreviewVersion((v) => v + 1);
      onTemplateChange?.(saved);
    } catch (e) {
      setError(e?.response?.data?.error || e.message);
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!window.confirm('¿Eliminar la plantilla de este evento?')) return;
    try {
      await deleteTemplate(eventId);
      setTemplate(null);
      setEditing(true);
      onTemplateChange?.(null);
    } catch (e) {
      alert(e?.response?.data?.error || e.message);
    }
  }

  async function onCopy(sourceId) {
    try {
      const saved = await copyTemplateFrom(eventId, sourceId);
      setTemplate(saved);
      applyToForm(saved);
      setEditing(false);
      setShowCopy(false);
      setPreviewVersion((v) => v + 1);
      onTemplateChange?.(saved);
    } catch (e) {
      alert(e?.response?.data?.error || e.message);
    }
  }

  if (loading) {
    return (
      <section className="card template-section">
        <h2>Plantilla de constancia</h2>
        <p style={{ color: 'var(--idc-muted)' }}>Cargando plantilla…</p>
      </section>
    );
  }

  const previewSrc = template
    ? templatePreviewUrl(eventId, previewAttendeeId || null) + `&v=${previewVersion}`
    : null;

  return (
    <section className="card template-section">
      <header className="section-header">
        <div>
          <h2 style={{ margin: 0 }}>Plantilla de constancia</h2>
          <p className="section-note">
            {template ? 'Esta plantilla se aplica a todas las constancias de este evento.' :
              'Define la insignia y el tipo de evento una vez para generar todas las constancias.'}
          </p>
        </div>
        {template && !editing && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-ghost" onClick={() => setEditing(true)}><Pencil size={14} /> Editar</button>
            <button className="btn btn-ghost" onClick={() => setShowCopy(true)}><Copy size={14} /> Copiar de otro evento</button>
            {template.status !== 'sent' && (
              <button className="btn btn-ghost" onClick={onDelete}><Trash2 size={14} /> Eliminar</button>
            )}
          </div>
        )}
      </header>

      {error && <div className="alert alert-error" style={{ marginTop: 12 }}>{error}</div>}

      {!template && !editing && (
        <div style={{ marginTop: 14 }}>
          <div className="empty">Este evento no tiene plantilla asignada.</div>
          <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
            <button className="btn btn-primary" onClick={() => setEditing(true)}>Agregar plantilla</button>
            <button className="btn btn-ghost" onClick={() => setShowCopy(true)}><Copy size={14} /> Copiar de otro evento</button>
          </div>
        </div>
      )}

      {editing && (
        <div className="template-editor" style={{ marginTop: 14 }}>
          <div className="template-grid">
            <div>
              <label className="field">
                <span>Insignia (PNG transparente, cuadrada, mínimo 800x800)</span>
                <input type="file" accept="image/png" onChange={(e) => onInsignia(e.target.files?.[0])} />
              </label>
              {(form.insigniaPreview || template?.insigniaKey) && (
                <div className="insignia-preview">
                  <img
                    alt="insignia"
                    src={form.insigniaPreview || `/api/files/${template.insigniaKey}?v=${previewVersion}`}
                  />
                </div>
              )}

              <label className="field">
                <span>Tipo de evento</span>
                <select value={form.tipoEvento} onChange={(e) => setForm({ ...form, tipoEvento: e.target.value })}>
                  {TIPOS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>

              <label className="field">
                <span>Formato</span>
                <input
                  type="text"
                  value={form.formato}
                  onChange={(e) => setForm({ ...form, formato: e.target.value })}
                  placeholder="Teórico práctico"
                />
              </label>

              <details style={{ marginTop: 8 }}>
                <summary style={{ cursor: 'pointer', color: 'var(--idc-muted)' }}>Overrides opcionales</summary>
                <label className="field">
                  <span>Horas (override)</span>
                  <input type="number" min="0" value={form.horas}
                    onChange={(e) => setForm({ ...form, horas: e.target.value })} />
                </label>
                <label className="field">
                  <span>Modalidad (override)</span>
                  <input type="text" value={form.modalidad}
                    onChange={(e) => setForm({ ...form, modalidad: e.target.value })}
                    placeholder="Streaming CDMX / Presencial Guadalajara" />
                </label>
                <label className="field">
                  <span>Ciudad (override)</span>
                  <input type="text" value={form.ciudad}
                    onChange={(e) => setForm({ ...form, ciudad: e.target.value })} />
                </label>
              </details>

              <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                <button className="btn btn-primary" onClick={onSave} disabled={saving}>
                  {saving ? 'Guardando…' : 'Guardar plantilla'}
                </button>
                {template && (
                  <button className="btn btn-ghost" onClick={() => { setEditing(false); applyToForm(template); }}>
                    Cancelar
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {template && !editing && (
        <div className="template-summary" style={{ marginTop: 14 }}>
          <div className="template-grid">
            <div>
              <div className="insignia-preview large">
                {template.insigniaKey && (
                  <img alt="insignia" src={`/api/files/${template.insigniaKey}?v=${previewVersion}`} />
                )}
              </div>
              <dl className="meta-list">
                <dt>Tipo</dt><dd>{template.tipoEvento}</dd>
                <dt>Formato</dt><dd>{template.formato}</dd>
                <dt>Estado</dt><dd>{templateStatusLabel(template.status)}</dd>
                {template.overrides?.horas != null && <><dt>Horas</dt><dd>{template.overrides.horas}</dd></>}
                {template.overrides?.modalidad && <><dt>Modalidad</dt><dd>{template.overrides.modalidad}</dd></>}
                {template.overrides?.ciudad && <><dt>Ciudad</dt><dd>{template.overrides.ciudad}</dd></>}
              </dl>
            </div>
            <div className="preview-pane">
              <PreviewControls
                attendees={attendees}
                value={previewAttendeeId}
                onChange={(v) => { setPreviewAttendeeId(v); setPreviewVersion((x) => x + 1); }}
                onRefresh={() => setPreviewVersion((x) => x + 1)}
              />
              {previewSrc && (
                <img
                  className="preview-img"
                  alt="vista previa"
                  src={previewSrc}
                  key={previewSrc}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {showCopy && (
        <CopyFromDialog
          currentEventId={eventId}
          onClose={() => setShowCopy(false)}
          onCopy={onCopy}
        />
      )}
    </section>
  );
}

function PreviewControls({ attendees, value, onChange, onRefresh }) {
  const valid = (attendees || []).filter((a) => a.emailValid);
  const current = value ? valid.find((a) => String(a.id) === String(value)) : null;
  return (
    <div className="preview-controls">
      <div className="preview-controls-head">
        <div>
          <div className="preview-controls-title">Vista previa</div>
          <div className="preview-controls-sub">
            {current ? `Con los datos de ${current.effectiveName || current.name}` :
              valid.length ? 'Con los datos del primer asistente' :
                'Ejemplo (no hay asistentes con correo válido)'}
          </div>
        </div>
        <button className="icon-btn" title="Refrescar" onClick={onRefresh}>
          <RefreshCw size={14} />
        </button>
      </div>
      {valid.length > 0 && (
        <div className="preview-attendee-chips">
          <button className={`chip ${!value ? 'chip-on' : ''}`} onClick={() => onChange('')}>
            Primero / ejemplo
          </button>
          {valid.slice(0, 8).map((a) => (
            <button
              key={a.id}
              className={`chip ${String(value) === String(a.id) ? 'chip-on' : ''}`}
              onClick={() => onChange(String(a.id))}
              title={a.effectiveEmail}
            >
              <User size={12} /> {(a.effectiveName || a.name || '').split(/\s+/).slice(0, 2).join(' ')}
            </button>
          ))}
          {valid.length > 8 && (
            <select
              value={value || ''}
              onChange={(e) => onChange(e.target.value)}
              className="preview-attendee-select"
            >
              <option value="">Más asistentes…</option>
              {valid.slice(8).map((a) => (
                <option key={a.id} value={a.id}>{a.effectiveName || a.name}</option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}

function CopyFromDialog({ currentEventId, onClose, onCopy }) {
  const [events, setEvents] = useState([]);
  const [templates, setTemplates] = useState({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await fetchEvents();
        if (!alive) return;
        setEvents(list);
        const ids = list.map((e) => String(e.id));
        const batch = await fetchTemplatesBatch(ids);
        if (alive) setTemplates(batch);
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, []);

  const options = useMemo(() => {
    const term = search.trim().toLowerCase();
    return events
      .filter((e) => String(e.id) !== String(currentEventId))
      .filter((e) => templates[String(e.id)])
      .filter((e) => !term || (e.name || '').toLowerCase().includes(term));
  }, [events, templates, search, currentEventId]);

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Copiar plantilla de otro evento</h3>
        <input
          className="search-input"
          placeholder="Buscar por nombre…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ marginTop: 10, marginBottom: 10, width: '100%' }}
        />
        {loading ? <p>Cargando…</p> : (
          <ul className="copy-list">
            {options.length === 0 && <li style={{ color: 'var(--idc-muted)' }}>Ningún evento con plantilla disponible.</li>}
            {options.map((e) => (
              <li key={e.id}>
                <div>
                  <strong>{e.name}</strong>
                  <div style={{ fontSize: 12, color: 'var(--idc-muted)' }}>
                    {templates[String(e.id)]?.tipoEvento} · estado: {templates[String(e.id)]?.status}
                  </div>
                </div>
                <button className="btn btn-primary" onClick={() => onCopy(e.id)}>Copiar</button>
              </li>
            ))}
          </ul>
        )}
        <div style={{ textAlign: 'right', marginTop: 12 }}>
          <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}
