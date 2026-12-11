import { useEffect, useMemo, useState } from 'react';
import { Pencil, Copy, Trash2, User, RefreshCw, Upload, ImageIcon } from 'lucide-react';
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
import { useUI } from './UIProvider.jsx';

export default function TemplateSection({ eventId, attendees, onTemplateChange }) {
  const { toast, confirm } = useUI();
  const [template, setTemplate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [showCopy, setShowCopy] = useState(false);
  const [previewAttendeeId, setPreviewAttendeeId] = useState('');
  const [previewVersion, setPreviewVersion] = useState(0);

  const [form, setForm] = useState({
    insignia: null, insigniaPreview: null,
    fondo: null, fondoPreview: null,
    carousel: null, carouselPreview: null,
    resetFondo: false,
    resetCarousel: false,
    descripcion: '',
  });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchTemplate(eventId)
      .then((t) => {
        if (!alive) return;
        setTemplate(t);
        setEditing(!t);
        if (t) setForm((f) => ({ ...f, descripcion: t.descripcion || '' }));
      })
      .catch((e) => alive && setError(e?.response?.data?.error || e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [eventId]);

  function onInsignia(file) {
    if (!file) return;
    setForm((f) => ({ ...f, insignia: file, insigniaPreview: URL.createObjectURL(file) }));
  }
  function onFondo(file) {
    if (!file) return;
    setForm((f) => ({ ...f, fondo: file, fondoPreview: URL.createObjectURL(file), resetFondo: false }));
  }
  function clearFondoLocal() {
    setForm((f) => ({ ...f, fondo: null, fondoPreview: null, resetFondo: !!template?.fondoKey }));
  }
  function onCarousel(file) {
    if (!file) return;
    setForm((f) => ({ ...f, carousel: file, carouselPreview: URL.createObjectURL(file), resetCarousel: false }));
  }
  function clearCarouselLocal() {
    setForm((f) => ({ ...f, carousel: null, carouselPreview: null, resetCarousel: !!template?.carouselKey }));
  }

  async function onSave() {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveTemplate(eventId, form);
      setTemplate(saved);
      setForm({
        insignia: null, insigniaPreview: null,
        fondo: null, fondoPreview: null,
        carousel: null, carouselPreview: null,
        resetFondo: false,
        resetCarousel: false,
        descripcion: saved.descripcion || '',
      });
      setEditing(false);
      setPreviewVersion((v) => v + 1);
      onTemplateChange?.(saved);
      toast('Plantilla guardada', { type: 'success' });
    } catch (e) {
      setError(e?.response?.data?.error || e.message);
      toast(e?.response?.data?.error || e.message, { type: 'error', title: 'No pudimos guardar' });
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    const ok = await confirm({
      title: 'Eliminar plantilla',
      message: 'Se borrarán la insignia y el fondo cargados para este evento. Esta acción no se puede deshacer.',
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteTemplate(eventId);
      setTemplate(null);
      setEditing(true);
      onTemplateChange?.(null);
      toast('Plantilla eliminada', { type: 'success' });
    } catch (e) {
      toast(e?.response?.data?.error || e.message, { type: 'error' });
    }
  }

  async function onCopy(sourceId) {
    try {
      const saved = await copyTemplateFrom(eventId, sourceId);
      setTemplate(saved);
      setEditing(false);
      setShowCopy(false);
      setPreviewVersion((v) => v + 1);
      onTemplateChange?.(saved);
      toast('Plantilla copiada', { type: 'success' });
    } catch (e) {
      toast(e?.response?.data?.error || e.message, { type: 'error' });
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

  const fondoActualUrl = template?.fondoKey
    ? `/api/files/${template.fondoKey}?v=${previewVersion}`
    : null;
  const insigniaActualUrl = template?.insigniaKey
    ? `/api/files/${template.insigniaKey}?v=${previewVersion}`
    : null;
  const carouselActualUrl = template?.carouselKey
    ? `/api/files/${template.carouselKey}?v=${previewVersion}`
    : null;

  return (
    <section className="card template-section">
      <header className="section-header">
        <div>
          <h2 style={{ margin: 0 }}>Plantilla de constancia</h2>
          <p className="section-note">
            {template
              ? 'El admin elige la insignia y el fondo. El resto del certificado (textos, fecha, modalidad, duración) se arma automáticamente con los datos de Odoo.'
              : 'Sube la insignia del evento y el fondo de la constancia. Lo demás se completa con los datos del evento en Odoo.'}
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
          <div className="tpl-two-cols">
            {/* INSIGNIA */}
            <div className="tpl-dropzone">
              <h4>Insignia del evento</h4>
              <p className="hint">
                PNG transparente, cuadrada (1:1), mínimo 800×800 (ideal 1000×1000).
                Es lo central del certificado — el cliente la coleccionará en su perfil.
              </p>
              {(form.insigniaPreview || insigniaActualUrl) ? (
                <div className="tpl-dropzone-preview is-insignia">
                  <img alt="insignia" src={form.insigniaPreview || insigniaActualUrl} />
                </div>
              ) : (
                <div className="tpl-dropzone-preview is-insignia empty">
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <ImageIcon size={24} />
                    <span>Sin insignia</span>
                  </div>
                </div>
              )}
              <label className="tpl-file-btn">
                <Upload size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                {form.insignia ? 'Cambiar insignia' : (insigniaActualUrl ? 'Reemplazar' : 'Subir insignia')}
                <input type="file" accept="image/png" onChange={(e) => onInsignia(e.target.files?.[0])} />
              </label>
            </div>

            {/* FONDO */}
            <div className="tpl-dropzone">
              <h4>Fondo de la constancia</h4>
              <p className="hint">
                PNG o JPG con proporción ~1441×1296 (ancho / alto ≈ 1.11). Si no subes uno,
                se usa el fondo IDC por defecto.
              </p>
              {(form.fondoPreview || (fondoActualUrl && !form.resetFondo)) ? (
                <div className="tpl-dropzone-preview is-fondo">
                  <img alt="fondo" src={form.fondoPreview || fondoActualUrl} />
                </div>
              ) : (
                <div className="tpl-dropzone-preview is-fondo empty">
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <ImageIcon size={24} />
                    <span>{form.resetFondo ? 'Volverá al fondo por defecto' : 'Fondo por defecto'}</span>
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                <label className="tpl-file-btn">
                  <Upload size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  {(form.fondo || fondoActualUrl) ? 'Reemplazar fondo' : 'Subir fondo'}
                  <input type="file" accept="image/png,image/jpeg" onChange={(e) => onFondo(e.target.files?.[0])} />
                </label>
                {(form.fondo || fondoActualUrl) && (
                  <button type="button" className="btn btn-ghost" onClick={clearFondoLocal}>
                    Usar default
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* IMAGEN DEL CARRUSEL (landing) */}
          <div className="tpl-dropzone" style={{ marginTop: 16 }}>
            <h4>Imagen para el carrusel del landing</h4>
            <p className="hint">
              Banner alusivo al evento que aparece en el carrusel de la página principal.
              <strong> PNG o JPG 16:9</strong> (ideal 1600×900 px, mínimo 1200×675, máximo 2 MB).
              Si no subes una, se usa la insignia sobre el color de la categoría.
            </p>
            {(form.carouselPreview || (carouselActualUrl && !form.resetCarousel)) ? (
              <div className="tpl-dropzone-preview" style={{ aspectRatio: '16 / 9' }}>
                <img alt="carrusel" src={form.carouselPreview || carouselActualUrl} />
              </div>
            ) : (
              <div className="tpl-dropzone-preview empty" style={{ aspectRatio: '16 / 9' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <ImageIcon size={24} />
                  <span>{form.resetCarousel ? 'Volverá a la imagen por defecto' : 'Sin imagen custom (usará insignia + color)'}</span>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <label className="tpl-file-btn">
                <Upload size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                {(form.carousel || carouselActualUrl) ? 'Reemplazar imagen' : 'Subir imagen'}
                <input type="file" accept="image/png,image/jpeg" onChange={(e) => onCarousel(e.target.files?.[0])} />
              </label>
              {(form.carousel || carouselActualUrl) && (
                <button type="button" className="btn btn-ghost" onClick={clearCarouselLocal}>
                  Usar default
                </button>
              )}
            </div>
          </div>

          {/* DESCRIPCIÓN PÚBLICA */}
          <div className="tpl-descripcion-editor" style={{ marginTop: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
              <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Descripción pública del evento</h4>
              <span style={{ fontSize: 11, color: 'var(--idc-muted)' }}>
                {(form.descripcion || '').length}/20000 caracteres
              </span>
            </div>
            <p className="hint" style={{ marginTop: 0, marginBottom: 8, fontSize: 12, color: 'var(--idc-muted)' }}>
              Texto que verán los clientes en la página pública del evento. Si lo dejas vacío,
              se usa la descripción de Odoo. HTML básico permitido: <code>&lt;p&gt;</code> <code>&lt;strong&gt;</code> <code>&lt;em&gt;</code> <code>&lt;ul&gt;</code> <code>&lt;li&gt;</code> <code>&lt;br&gt;</code> <code>&lt;a&gt;</code>.
            </p>
            <div className="tpl-descripcion-grid">
              <textarea
                className="tpl-descripcion-textarea"
                value={form.descripcion}
                onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                rows={10}
                placeholder="Escribe el texto que se mostrará a los clientes en la página del evento. Puedes usar HTML básico para dar formato."
                maxLength={20000}
              />
              <div className="tpl-descripcion-preview">
                <div className="tpl-descripcion-preview-label">Vista previa</div>
                <div
                  className="tpl-descripcion-preview-body"
                  dangerouslySetInnerHTML={{
                    __html: form.descripcion
                      || '<p style="color:#999">(Sin descripción custom — se mostrará la de Odoo si existe)</p>',
                  }}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
            <button className="btn btn-primary" onClick={onSave} disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar plantilla'}
            </button>
            {template && (
              <button
                className="btn btn-ghost"
                onClick={() => {
                  setEditing(false);
                  setForm({
                    insignia: null, insigniaPreview: null,
                    fondo: null, fondoPreview: null,
                    carousel: null, carouselPreview: null,
                    resetFondo: false,
                    resetCarousel: false,
                    descripcion: template?.descripcion || '',
                  });
                }}
              >
                Cancelar
              </button>
            )}
          </div>
        </div>
      )}

      {template && !editing && (
        <div className="template-summary" style={{ marginTop: 14 }}>
          <div className="tpl-two-cols">
            <div className="tpl-dropzone">
              <h4>Insignia</h4>
              {insigniaActualUrl ? (
                <div className="tpl-dropzone-preview is-insignia">
                  <img alt="insignia" src={insigniaActualUrl} />
                </div>
              ) : (
                <div className="tpl-dropzone-preview is-insignia empty">Sin insignia</div>
              )}
              <div style={{ fontSize: 12, color: 'var(--idc-muted)' }}>
                Estado: <strong>{templateStatusLabel(template.status)}</strong>
              </div>
            </div>

            <div className="tpl-dropzone">
              <h4>Fondo</h4>
              {fondoActualUrl ? (
                <div className="tpl-dropzone-preview is-fondo">
                  <img alt="fondo" src={fondoActualUrl} />
                </div>
              ) : (
                <div className="tpl-dropzone-preview is-fondo empty">Usando fondo IDC por defecto</div>
              )}
            </div>
          </div>

          <div className="tpl-descripcion-summary" style={{ marginTop: 16 }}>
            <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--idc-muted)', fontWeight: 600, marginBottom: 6 }}>
              Descripción pública
            </div>
            {template.descripcion ? (
              <div
                className="tpl-descripcion-preview-body"
                style={{ padding: 12, border: '1px solid var(--idc-border)', borderRadius: 8, background: '#fff' }}
                dangerouslySetInnerHTML={{ __html: template.descripcion }}
              />
            ) : (
              <div style={{ fontSize: 13, color: 'var(--idc-muted)', fontStyle: 'italic' }}>
                Sin descripción custom — en la página pública se usa la descripción de Odoo.
              </div>
            )}
          </div>

          <div style={{ marginTop: 20 }}>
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
