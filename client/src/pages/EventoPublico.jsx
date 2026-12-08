import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Calendar, Clock, MapPin, Monitor, Award, MessageCircle, Send } from 'lucide-react';
import { fetchPublicEvent, postEventInterest } from '../api.js';
import { detectCategory } from '../utils/category.js';
import { formatLong, eventStatus, STATUS_LABEL, hoursBetween } from '../utils/date.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useUI } from '../components/UIProvider.jsx';

export default function EventoPublico() {
  const { id } = useParams();
  const { user } = useAuth();
  const { toast } = useUI();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState(null);
  const [showInterest, setShowInterest] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchPublicEvent(id)
      .then((r) => alive && setEvent(r))
      .catch((e) => alive && setError(e?.response?.data?.error || e.message));
    return () => { alive = false; };
  }, [id]);

  if (error) {
    return (
      <div className="page">
        <div className="alert alert-error">{error}</div>
        <Link to="/explora" className="btn btn-ghost">← Volver</Link>
      </div>
    );
  }
  if (!event) return <div className="page"><div className="loading"><div className="spinner" /></div></div>;

  const status = eventStatus(event.date_begin, event.date_end);
  const hours = hoursBetween(event.date_begin, event.date_end);
  const cat = detectCategory({ name: event.name });

  return (
    <div className="page">
      <div className="breadcrumb">
        <Link to="/explora">Explora</Link> / {event.name}
      </div>

      <div className="publico-grid">
        <div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            <span className="cat-tag" style={{ background: cat.color }}>{cat.label}</span>
            <span className={`status-pill status-${status}`}>{STATUS_LABEL[status]}</span>
          </div>
          <h1 style={{ margin: '0 0 14px', lineHeight: 1.15 }}>{event.name}</h1>

          <div className="publico-meta">
            <div className="publico-meta-item">
              <Calendar size={16} />
              <div>
                <div className="k">Fecha</div>
                <div className="v">{formatLong(event.date_begin)}</div>
              </div>
            </div>
            {hours !== null && (
              <div className="publico-meta-item">
                <Clock size={16} />
                <div>
                  <div className="k">Duración</div>
                  <div className="v">{hours} horas</div>
                </div>
              </div>
            )}
            <div className="publico-meta-item">
              {event.isOnline ? <Monitor size={16} /> : <MapPin size={16} />}
              <div>
                <div className="k">Modalidad</div>
                <div className="v">{event.isOnline ? 'En línea' : (event.ubicacion || 'Presencial')}</div>
              </div>
            </div>
            {event.tipo && (
              <div className="publico-meta-item">
                <Award size={16} />
                <div>
                  <div className="k">Tipo</div>
                  <div className="v">{event.tipo}</div>
                </div>
              </div>
            )}
          </div>

          {event.description && (
            <div
              className="publico-description"
              dangerouslySetInnerHTML={{ __html: event.description }}
            />
          )}

          <div style={{ marginTop: 28, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-primary btn-lg" onClick={() => setShowInterest(true)}>
              <MessageCircle size={18} /> Quiero más información de este evento
            </button>
            <Link to="/explora" className="btn btn-ghost btn-lg">← Volver</Link>
          </div>
        </div>

        <aside className="publico-sidebar">
          <div className="publico-insignia-card">
            <h3>Recibirás esta insignia</h3>
            <p>
              Al participar en el evento recibirás la insignia digital IDC, lista para descargar,
              compartir en LinkedIn y acumular en tu perfil profesional.
            </p>
            <div className="publico-insignia-preview">
              {event.insigniaUrl ? (
                <img src={event.insigniaUrl} alt="Insignia del evento" />
              ) : (
                <div className="publico-insignia-fallback" style={{ background: cat.color + '22', color: cat.color }}>
                  <Award size={64} />
                  <div style={{ marginTop: 10, fontWeight: 700, letterSpacing: 2 }}>IDC {cat.label}</div>
                </div>
              )}
            </div>
            {user ? (
              <div style={{ fontSize: 12, color: 'var(--idc-muted)', textAlign: 'center' }}>
                Sesión como <strong>{user.email}</strong>
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--idc-muted)', textAlign: 'center' }}>
                ¿Ya recibiste una insignia antes? <Link to="/login" style={{ color: 'var(--idc-red)', fontWeight: 600 }}>Entra a tu perfil</Link>
              </div>
            )}
          </div>
        </aside>
      </div>

      {showInterest && (
        <InterestModal
          event={event}
          onClose={() => setShowInterest(false)}
          onSuccess={() => { setShowInterest(false); toast('Recibimos tu solicitud. Te contactaremos pronto.', { type: 'success', duration: 7000 }); }}
          defaultValues={user ? { nombre: user.nombre || '', email: user.email } : {}}
        />
      )}
    </div>
  );
}

function InterestModal({ event, defaultValues, onClose, onSuccess }) {
  const { toast } = useUI();
  const [form, setForm] = useState({
    nombre: defaultValues.nombre || '',
    email: defaultValues.email || '',
    telefono: '',
    mensaje: '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  async function onSubmit(e) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      await postEventInterest(event.id, form);
      onSuccess?.();
    } catch (e2) {
      const msg = e2?.response?.data?.error || e2.message;
      setErr(msg);
      toast(msg, { type: 'error' });
    } finally { setBusy(false); }
  }

  return (
    <div className="ui-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="ui-modal interest-modal" onSubmit={onSubmit}>
        <div className="ui-modal-icon"><MessageCircle size={22} /></div>
        <h3 className="ui-modal-title">Quiero más información</h3>
        <p className="ui-modal-message">
          Déjanos tus datos y un asesor te contactará por correo o teléfono para platicarte sobre
          <strong> {event.name}</strong>.
        </p>

        <label className="interest-field">
          <span>Nombre completo *</span>
          <input
            type="text"
            value={form.nombre}
            onChange={(e) => setForm({ ...form, nombre: e.target.value })}
            required
            minLength={2}
            placeholder="Como quieres que te llamemos"
          />
        </label>
        <label className="interest-field">
          <span>Correo *</span>
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
            placeholder="tu@correo.com"
          />
        </label>
        <label className="interest-field">
          <span>Teléfono (opcional)</span>
          <input
            type="tel"
            value={form.telefono}
            onChange={(e) => setForm({ ...form, telefono: e.target.value })}
            placeholder="55 1234 5678"
          />
        </label>
        <label className="interest-field">
          <span>Mensaje (opcional)</span>
          <textarea
            rows={3}
            value={form.mensaje}
            onChange={(e) => setForm({ ...form, mensaje: e.target.value })}
            placeholder="¿Tienes alguna pregunta específica?"
          />
        </label>

        {err && <div className="auth-alert">{err}</div>}

        <div className="ui-modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Enviando…' : <><Send size={16} /> Enviar solicitud</>}
          </button>
        </div>
      </form>
    </div>
  );
}
