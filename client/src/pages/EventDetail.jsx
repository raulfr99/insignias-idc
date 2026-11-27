import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  fetchAttendees, fetchEvent, fetchTemplate, fetchBadges,
  deleteTestBadges, resendAttendee, regenerateAttendee,
} from '../api.js';
import { detectCategory } from '../utils/category.js';
import {
  eventStatus,
  formatLong,
  hoursBetween,
  parseOdooDate,
  STATUS_LABEL,
} from '../utils/date.js';
import TemplateSection from '../components/TemplateSection.jsx';
import AttendeeEmailCell from '../components/AttendeeEmailCell.jsx';
import AttendeeNameCell from '../components/AttendeeNameCell.jsx';
import SendModal from '../components/SendModal.jsx';

const STATE_LABEL = {
  draft: ['Borrador', 'state-draft'],
  open: ['Confirmado', 'state-open'],
  done: ['Asistio', 'state-done'],
  cancel: ['Cancelado', 'state-cancel'],
};

function badgeCellFor(badge) {
  if (!badge) return { label: 'No enviada', cls: 'tpl-missing' };
  if (badge.isTest) return { label: 'Prueba', cls: 'tpl-draft' };
  if (badge.status === 'sent') return { label: `Enviada ${badge.sentAt ? badge.sentAt.slice(0,10) : ''}`, cls: 'tpl-sent' };
  if (badge.status === 'failed') return { label: `Falló: ${badge.error || 'error'}`, cls: 'tpl-missing' };
  return { label: badge.status, cls: 'tpl-draft' };
}

export default function EventDetail() {
  const { id } = useParams();

  const [event, setEvent] = useState(null);
  const [attendees, setAttendees] = useState([]);
  const [template, setTemplate] = useState(null);
  const [badges, setBadges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showSendModal, setShowSendModal] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [rowBusy, setRowBusy] = useState({});

  function reloadAttendees() {
    return fetchAttendees(id).then(setAttendees);
  }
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
        setTestMode((bg || []).some((b) => b.isTest));
      })
      .catch((e) => alive && setError(e?.response?.data?.error || e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [id]);

  const cat = useMemo(() => event ? detectCategory(event) : null, [event]);
  const status = event ? eventStatus(event.date_begin, event.date_end) : 'unknown';
  const hours = event ? hoursBetween(event.date_begin, event.date_end) : null;
  const endedAt = parseOdooDate(event?.date_end);
  const hasEnded = endedAt && endedAt < new Date();

  const invalidEmails = attendees.filter((a) => !a.emailValid).length;
  const badgeByReg = useMemo(() => {
    const m = new Map();
    for (const b of badges) m.set(String(b.registrationId), b);
    return m;
  }, [badges]);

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
      alert(e?.response?.data?.error || e.message);
    } finally {
      setRowBusy((s) => ({ ...s, [attendeeId]: false }));
    }
  }

  async function onDeleteTestBadges() {
    if (!window.confirm('¿Borrar las constancias de prueba de este evento?')) return;
    try {
      await deleteTestBadges(id);
      await reloadBadges();
      alert('Constancias de prueba borradas.');
    } catch (e) {
      alert(e?.response?.data?.error || e.message);
    }
  }

  if (loading) {
    return <div className="page"><div className="loading"><div className="spinner" /><p>Cargando evento...</p></div></div>;
  }
  if (error) {
    return (
      <div className="page">
        <div className="alert"><strong>Error:</strong> {error}</div>
        <Link to="/eventos" className="btn btn-ghost">← Volver a eventos</Link>
      </div>
    );
  }
  if (!event) return null;

  const hasTestBadges = badges.some((b) => b.isTest);

  return (
    <div className="page-wide">
      <div className="breadcrumb">
        <Link to="/eventos">Eventos</Link> / {event.name}
      </div>

      <div className="detail-grid">
        <div>
          <div className="detail-head">
            <div>
              <h1>{event.name}</h1>
              <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'center' }}>
                <span className="cat-tag" style={{ background: cat.color }}>{cat.label}</span>
                <span className={`status-pill status-${status}`}>{STATUS_LABEL[status]}</span>
                {template && (
                  <span className={`tpl-pill tpl-${template.status}`}>
                    {template.status === 'sent' ? 'Enviado' : template.status === 'ready' ? 'Plantilla lista' : 'Borrador'}
                  </span>
                )}
                {!template && <span className="tpl-pill tpl-missing">Sin plantilla</span>}
              </div>
            </div>
          </div>

          <div className="detail-info-grid">
            <div className="cell"><div className="k">Inicio</div><div className="v">{formatLong(event.date_begin)}</div></div>
            <div className="cell"><div className="k">Fin</div><div className="v">{formatLong(event.date_end)}</div></div>
            <div className="cell"><div className="k">Duracion</div><div className="v">{hours !== null ? `${hours} horas` : '-'}</div></div>
            <div className="cell"><div className="k">Tipo</div><div className="v">
              {event.event_type_idc ? event.event_type_idc[1] : event.event_type_id ? event.event_type_id[1] : '-'}
            </div></div>
            <div className="cell"><div className="k">Modalidad</div><div className="v">{event.in_online ? 'En linea' : 'Presencial'}</div></div>
            <div className="cell"><div className="k">Ubicacion</div><div className="v">{event.address_id ? event.address_id[1] : '-'}</div></div>
            <div className="cell"><div className="k">Organizador</div><div className="v">{event.organizer_id ? event.organizer_id[1] : '-'}</div></div>
            <div className="cell"><div className="k">Responsable</div><div className="v">{event.user_id ? event.user_id[1] : '-'}</div></div>
            <div className="cell"><div className="k">Lugares</div><div className="v">
              {event.seats_taken || 0}
              {event.seats_limited && event.seats_max ? ` / ${event.seats_max}` : ' (sin limite)'}
            </div></div>
          </div>

          <TemplateSection
            eventId={event.id}
            attendees={attendees}
            onTemplateChange={setTemplate}
          />

          <div className="attendees-head">
            <h2>
              Asistentes <span style={{ color: 'var(--idc-muted)', fontWeight: 400, fontSize: 14 }}>({attendees.length})</span>
              {invalidEmails > 0 && (
                <span className="chip-warn" style={{ marginLeft: 10 }}>{invalidEmails} sin correo válido</span>
              )}
            </h2>
            <div style={{ fontSize: 12, color: 'var(--idc-muted)' }}>
              Las correcciones a nombre o correo solo aplican a la constancia; no modifican Odoo.
            </div>
          </div>

          {attendees.length === 0 ? (
            <div className="empty">Aun no hay registros en <code>event.registration</code> para este evento.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="attendee-table">
                <thead>
                  <tr>
                    <th>Asistente</th>
                    <th>Correo</th>
                    <th>Constancia</th>
                    <th>Registro</th>
                    <th>Estado Odoo</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {attendees.map((a) => {
                    const [stateLabel, stateCls] = STATE_LABEL[a.state] || [a.state || '-', 'state-draft'];
                    const bad = !a.emailValid;
                    const badge = badgeByReg.get(String(a.id));
                    const bc = badgeCellFor(badge);
                    const busy = rowBusy[a.id];
                    return (
                      <tr key={a.id} className={bad ? 'row-invalid' : ''}>
                        <td>
                          <AttendeeNameCell eventId={event.id} attendee={a} onUpdate={onAttendeeUpdate} />
                        </td>
                        <td>
                          <AttendeeEmailCell eventId={event.id} attendee={a} onUpdate={onAttendeeUpdate} />
                          {(a.phone) && <div style={{ color: 'var(--idc-muted)', fontSize: 12, marginTop: 4 }}>{a.phone}</div>}
                        </td>
                        <td>
                          <span className={`tpl-pill ${bc.cls}`}>{bc.label}</span>
                          {badge?.folio && <div style={{ fontSize: 11, color: 'var(--idc-muted)', marginTop: 4 }}>{badge.folio}</div>}
                        </td>
                        <td>{formatLong(a.create_date)}</td>
                        <td><span className={`state-pill ${stateCls}`}>{stateLabel}</span></td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {badge?.pdfKey && (
                              <a className="btn btn-ghost" style={{ padding: '4px 8px', fontSize: 11 }}
                                href={`/api/files/${badge.pdfKey}`} target="_blank" rel="noreferrer">PDF</a>
                            )}
                            <button className="btn btn-ghost" style={{ padding: '4px 8px', fontSize: 11 }}
                              disabled={busy || !a.emailValid || !template}
                              onClick={() => doAction(() => resendAttendee(event.id, a.id), a.id)}>
                              Reenviar
                            </button>
                            <button className="btn btn-ghost" style={{ padding: '4px 8px', fontSize: 11 }}
                              disabled={busy || !a.emailValid || !template}
                              onClick={() => doAction(() => regenerateAttendee(event.id, a.id), a.id)}>
                              Regenerar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="side-panel">
          <h3>Acciones</h3>
          <div title={sendBlockReason || ''}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canOpenSend}
              onClick={() => setShowSendModal(true)}
              style={{ width: '100%' }}
            >
              Enviar insignias
            </button>
          </div>
          {sendBlockReason && (
            <div style={{ fontSize: 12, color: 'var(--idc-muted)', lineHeight: 1.5 }}>
              {sendBlockReason}
            </div>
          )}
          {hasTestBadges && (
            <button type="button" className="btn btn-ghost" onClick={onDeleteTestBadges} style={{ width: '100%' }}>
              Borrar constancias de prueba
            </button>
          )}
          <Link to={`/mis-insignias/${event.id}`} className="btn btn-ghost">Ver insignias generadas</Link>
          <button type="button" className="btn btn-ghost" disabled title="Proximamente">Editar evento</button>
          <button type="button" className="btn btn-ghost" disabled title="Proximamente">Agregar asistente</button>

          <div style={{ fontSize: 12, color: 'var(--idc-muted)', lineHeight: 1.5, marginTop: 8 }}>
            Fase 2: envío de correos. Las correcciones a nombre/correo van a overrides locales (DynamoDB), nunca a Odoo.
          </div>
        </aside>
      </div>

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
