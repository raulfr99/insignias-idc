import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Send, Calendar, Clock, MapPin, Users, Briefcase, Monitor,
  Download, RefreshCw, RotateCcw, Mail,
} from 'lucide-react';
import {
  fetchAttendees, fetchEvent, fetchTemplate, fetchBadges,
  resendAttendee, regenerateAttendee, fetchSendSummary,
} from '../api.js';
import { detectCategory } from '../utils/category.js';
import {
  eventStatus, formatLong, hoursBetween, parseOdooDate, STATUS_LABEL,
} from '../utils/date.js';
import TemplateSection from '../components/TemplateSection.jsx';
import AttendeeEmailCell from '../components/AttendeeEmailCell.jsx';
import AttendeeNameCell from '../components/AttendeeNameCell.jsx';
import SendModal from '../components/SendModal.jsx';
import { templateStatusLabel, badgeStateLabel } from '../utils/labels.js';
import { SkeletonLine } from '../components/Skeleton.jsx';
import { useUI } from '../components/UIProvider.jsx';

const STATE_LABEL = {
  draft: ['Borrador', 'state-draft'],
  open: ['Confirmado', 'state-open'],
  done: ['Asistió', 'state-done'],
  cancel: ['Cancelado', 'state-cancel'],
};

function initials(name) {
  const t = (name || '?').trim();
  return t.split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
}

export default function EventDetail() {
  const { id } = useParams();
  const { toast } = useUI();

  const [event, setEvent] = useState(null);
  const [attendees, setAttendees] = useState([]);
  const [template, setTemplate] = useState(null);
  const [badges, setBadges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showSendModal, setShowSendModal] = useState(false);
  const [rowBusy, setRowBusy] = useState({});

  function reloadBadges() {
    return fetchBadges(id).then(setBadges).catch(() => {});
  }

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([fetchEvent(id), fetchAttendees(id), fetchTemplate(id), fetchBadges(id).catch(() => [])])
      .then(([ev, att, tpl, bg]) => {
        if (!alive) return;
        setEvent(ev);
        setAttendees(att);
        setTemplate(tpl);
        setBadges(bg || []);
      })
      .catch((e) => alive && setError(e?.response?.data?.error || e.message))
      .finally(() => alive && setLoading(false));

    // Si hay un envío en curso para este evento, abrir el modal automáticamente
    // para que el admin vea el progreso sin tener que re-hacer clic en "Enviar".
    fetchSendSummary(id)
      .then((s) => { if (alive && s?.enCurso) setShowSendModal(true); })
      .catch(() => { /* sin template no hay summary, ignoramos */ });

    return () => { alive = false; };
  }, [id]);

  const cat = useMemo(() => event ? detectCategory(event) : null, [event]);
  const status = event ? eventStatus(event.date_begin, event.date_end) : 'unknown';
  const hours = event ? hoursBetween(event.date_begin, event.date_end) : null;

  const invalidEmails = attendees.filter((a) => !a.emailValid).length;
  const badgeByReg = useMemo(() => {
    const m = new Map();
    for (const b of badges) m.set(String(b.registrationId), b);
    return m;
  }, [badges]);
  const sentCount = badges.filter((b) => b.status === 'sent').length;

  const canOpenSend = !!template && attendees.length > 0;
  const sendBlockReason = !template ? 'Este evento aún no tiene plantilla.' :
    attendees.length === 0 ? 'No hay asistentes registrados.' : null;

  function onAttendeeUpdate(updated) {
    setAttendees((list) => list.map((a) => a.id === updated.id ? { ...a, ...updated } : a));
  }

  async function doAction(fn, attendeeId) {
    setRowBusy((s) => ({ ...s, [attendeeId]: true }));
    try {
      await fn();
      await reloadBadges();
    } catch (e) {
      toast(e?.response?.data?.error || e.message, { type: 'error' });
    } finally {
      setRowBusy((s) => ({ ...s, [attendeeId]: false }));
    }
  }

  if (loading) {
    return (
      <div className="page-wide">
        <SkeletonLine width="200px" />
        <div className="event-hero" style={{ marginTop: 16 }}>
          <SkeletonLine width="40%" />
          <div style={{ height: 8 }} />
          <SkeletonLine width="70%" />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <div className="alert alert-error"><strong>Error:</strong> {error}</div>
        <Link to="/eventos" className="btn btn-ghost"><ArrowLeft size={14} /> Volver a eventos</Link>
      </div>
    );
  }
  if (!event) return null;

  return (
    <div className="page-wide">
      <Link to="/eventos" className="back-link"><ArrowLeft size={14} /> Eventos</Link>

      {/* HERO del evento */}
      <section className="event-hero">
        <div className="event-hero-left">
          <div className="event-chips">
            <span className="cat-tag" style={{ background: cat.color }}>{cat.label}</span>
            <span className={`status-pill status-${status}`}>{STATUS_LABEL[status]}</span>
            {template ? (
              <span className={`tpl-pill tpl-${template.status}`}>{templateStatusLabel(template.status)}</span>
            ) : (
              <span className="tpl-pill tpl-missing">Sin plantilla</span>
            )}
          </div>
          <h1 className="event-hero-title">{event.name}</h1>
          <div className="event-hero-meta">
            <span><Calendar size={16} /> {formatLong(event.date_begin)}</span>
            {hours !== null && <span><Clock size={16} /> {hours} horas</span>}
            {event.address_id?.[1] && <span><MapPin size={16} /> {event.address_id[1]}</span>}
            {event.in_online && <span><Monitor size={16} /> En línea</span>}
          </div>
        </div>
        <div className="event-hero-right">
          <div className="stat-tile">
            <div className="stat-tile-value">{attendees.length}</div>
            <div className="stat-tile-label"><Users size={12} /> Asistentes</div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-value">{sentCount}</div>
            <div className="stat-tile-label"><Send size={12} /> Enviadas</div>
          </div>
          <div className="stat-tile" title={sendBlockReason || ''}>
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={!canOpenSend}
              onClick={() => setShowSendModal(true)}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              <Send size={16} /> Enviar insignias
            </button>
          </div>
        </div>
      </section>

      {/* Datos del evento en cards pequeñas */}
      <div className="info-grid">
        <div className="info-cell">
          <div className="k"><Calendar size={13} /> Inicio</div>
          <div className="v">{formatLong(event.date_begin)}</div>
        </div>
        <div className="info-cell">
          <div className="k"><Calendar size={13} /> Fin</div>
          <div className="v">{formatLong(event.date_end)}</div>
        </div>
        <div className="info-cell">
          <div className="k"><Briefcase size={13} /> Tipo</div>
          <div className="v">{event.event_type_idc ? event.event_type_idc[1] : event.event_type_id ? event.event_type_id[1] : '—'}</div>
        </div>
        <div className="info-cell">
          <div className="k"><MapPin size={13} /> Ubicación</div>
          <div className="v">{event.address_id?.[1] || '—'}</div>
        </div>
        <div className="info-cell">
          <div className="k"><Users size={13} /> Organizador</div>
          <div className="v">{event.organizer_id?.[1] || '—'}</div>
        </div>
        <div className="info-cell">
          <div className="k"><Users size={13} /> Lugares</div>
          <div className="v">
            {event.seats_taken || 0}
            {event.seats_limited && event.seats_max ? ` / ${event.seats_max}` : ' (sin límite)'}
          </div>
        </div>
      </div>

      {/* Plantilla */}
      <TemplateSection
        eventId={event.id}
        attendees={attendees}
        onTemplateChange={setTemplate}
      />

      {/* Asistentes */}
      <section className="card" style={{ marginTop: 16 }}>
        <header className="section-header">
          <div>
            <h2 style={{ margin: 0 }}>
              Asistentes <span className="section-count">{attendees.length}</span>
            </h2>
            <p className="section-note">
              Las correcciones a nombre o correo solo aplican a la constancia; no modifican Odoo.
            </p>
          </div>
          {invalidEmails > 0 && (
            <span className="chip-warn"><Mail size={12} /> {invalidEmails} sin correo válido</span>
          )}
        </header>

        {attendees.length === 0 ? (
          <div className="empty">Aún no hay registros en <code>event.registration</code> para este evento.</div>
        ) : (
          <div className="attendee-list">
            {attendees.map((a) => {
              const [stateLabel, stateCls] = STATE_LABEL[a.state] || [a.state || '-', 'state-draft'];
              const bad = !a.emailValid;
              const badge = badgeByReg.get(String(a.id));
              const bc = badgeStateLabel(badge);
              const busy = rowBusy[a.id];
              return (
                <article key={a.id} className={`attendee-row ${bad ? 'row-invalid' : ''}`}>
                  <div className="attendee-avatar">{initials(a.effectiveName || a.name)}</div>
                  <div className="attendee-main">
                    <AttendeeNameCell eventId={event.id} attendee={a} onUpdate={onAttendeeUpdate} />
                    <AttendeeEmailCell eventId={event.id} attendee={a} onUpdate={onAttendeeUpdate} />
                    {a.phone && <div className="attendee-extra">{a.phone}</div>}
                    <div className="attendee-tags">
                      <span className={`state-pill ${stateCls}`}>{stateLabel}</span>
                      <span className="attendee-reg">Reg. {formatLong(a.create_date)}</span>
                    </div>
                  </div>
                  <div className="attendee-cert">
                    <span className={`tpl-pill ${bc.cls}`}>{bc.label}</span>
                    {badge?.folio && <div className="attendee-folio">{badge.folio}</div>}
                  </div>
                  <div className="attendee-actions">
                    {badge?.pdfKey && (
                      <a className="icon-btn" title="Ver PDF"
                        href={`/api/files/${badge.pdfKey}`} target="_blank" rel="noreferrer">
                        <Download size={16} />
                      </a>
                    )}
                    <button className="icon-btn" title="Reenviar correo"
                      disabled={busy || !a.emailValid || !template}
                      onClick={() => doAction(() => resendAttendee(event.id, a.id), a.id)}>
                      <Send size={16} />
                    </button>
                    <button className="icon-btn" title="Regenerar PDF y reenviar"
                      disabled={busy || !a.emailValid || !template}
                      onClick={() => doAction(() => regenerateAttendee(event.id, a.id), a.id)}>
                      <RefreshCw size={16} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {showSendModal && (
        <SendModal
          eventId={event.id}
          onClose={() => { setShowSendModal(false); reloadBadges(); }}
          onFinished={reloadBadges}
        />
      )}
    </div>
  );
}
