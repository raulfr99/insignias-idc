import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { fetchAttendees, fetchEvent, finishEvent } from '../api.js';
import { detectCategory } from '../utils/category.js';
import {
  eventStatus,
  formatLong,
  hoursBetween,
  parseOdooDate,
  STATUS_LABEL,
} from '../utils/date.js';

const STATE_LABEL = {
  draft: ['Borrador', 'state-draft'],
  open: ['Confirmado', 'state-open'],
  done: ['Asistio', 'state-done'],
  cancel: ['Cancelado', 'state-cancel'],
};

export default function EventDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [event, setEvent] = useState(null);
  const [attendees, setAttendees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([fetchEvent(id), fetchAttendees(id)])
      .then(([ev, att]) => {
        if (!alive) return;
        setEvent(ev);
        setAttendees(att);
      })
      .catch((e) => alive && setError(e?.response?.data?.error || e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [id]);

  const cat = useMemo(() => event ? detectCategory(event) : null, [event]);
  const status = event ? eventStatus(event.date_begin, event.date_end) : 'unknown';
  const hours = event ? hoursBetween(event.date_begin, event.date_end) : null;
  const now = new Date();
  const startsAt = parseOdooDate(event?.date_begin);
  const canSendBadges = status === 'finished' || status === 'live' ||
    (startsAt && startsAt < now); // permitimos para demo

  async function onFinishAndSend() {
    if (!window.confirm('¿Finalizar este evento y preparar las insignias para los asistentes?')) return;
    try {
      setFinishing(true);
      await finishEvent(id);
      navigate(`/mis-insignias/${id}`);
    } catch (e) {
      alert('Error: ' + (e?.response?.data?.error || e.message));
    } finally {
      setFinishing(false);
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
              </div>
            </div>
          </div>

          <div className="detail-info-grid">
            <div className="cell">
              <div className="k">Inicio</div>
              <div className="v">{formatLong(event.date_begin)}</div>
            </div>
            <div className="cell">
              <div className="k">Fin</div>
              <div className="v">{formatLong(event.date_end)}</div>
            </div>
            <div className="cell">
              <div className="k">Duracion</div>
              <div className="v">{hours !== null ? `${hours} horas` : '-'}</div>
            </div>
            <div className="cell">
              <div className="k">Tipo</div>
              <div className="v">
                {event.event_type_idc ? event.event_type_idc[1] :
                 event.event_type_id ? event.event_type_id[1] : '-'}
              </div>
            </div>
            <div className="cell">
              <div className="k">Modalidad</div>
              <div className="v">{event.in_online ? 'En linea' : 'Presencial'}</div>
            </div>
            <div className="cell">
              <div className="k">Ubicacion</div>
              <div className="v">{event.address_id ? event.address_id[1] : '-'}</div>
            </div>
            <div className="cell">
              <div className="k">Organizador</div>
              <div className="v">{event.organizer_id ? event.organizer_id[1] : '-'}</div>
            </div>
            <div className="cell">
              <div className="k">Responsable</div>
              <div className="v">{event.user_id ? event.user_id[1] : '-'}</div>
            </div>
            <div className="cell">
              <div className="k">Lugares</div>
              <div className="v">
                {event.seats_taken || 0}
                {event.seats_limited && event.seats_max ? ` / ${event.seats_max}` : ' (sin limite)'}
              </div>
            </div>
          </div>

          <div className="attendees-head">
            <h2>Asistentes <span style={{ color: 'var(--idc-muted)', fontWeight: 400, fontSize: 14 }}>({attendees.length})</span></h2>
          </div>

          {attendees.length === 0 ? (
            <div className="empty">Aun no hay registros en <code>event.registration</code> para este evento.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="attendee-table">
                <thead>
                  <tr>
                    <th>Asistente</th>
                    <th>Contacto</th>
                    <th>Boleto</th>
                    <th>Registro</th>
                    <th>Estado</th>
                    <th>Venta</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {attendees.map((a) => {
                    const [stateLabel, stateCls] = STATE_LABEL[a.state] || [a.state || '-', 'state-draft'];
                    return (
                      <tr key={a.id}>
                        <td style={{ fontWeight: 500 }}>{a.name || '-'}</td>
                        <td>
                          {a.email && <div>{a.email}</div>}
                          {(a.phone || a.mobile) && <div style={{ color: 'var(--idc-muted)' }}>{a.phone || a.mobile}</div>}
                        </td>
                        <td>{a.event_ticket_id ? a.event_ticket_id[1] : '-'}</td>
                        <td>{formatLong(a.create_date)}</td>
                        <td><span className={`state-pill ${stateCls}`}>{stateLabel}</span></td>
                        <td>{a.sale_status || '-'}</td>
                        <td>
                          <Link
                            to={`/insignia/${event.id}/${a.id}`}
                            className="btn btn-ghost"
                            style={{ padding: '6px 12px', fontSize: 12 }}
                          >
                            Ver insignia
                          </Link>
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
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canSendBadges || finishing || attendees.length === 0}
            onClick={onFinishAndSend}
          >
            {finishing ? 'Preparando...' : 'Finalizar y enviar insignias'}
          </button>
          <Link to={`/mis-insignias/${event.id}`} className="btn btn-ghost">
            Ver insignias generadas
          </Link>
          <button type="button" className="btn btn-ghost" disabled title="Proximamente">
            Editar evento
          </button>
          <button type="button" className="btn btn-ghost" disabled title="Proximamente">
            Agregar asistente
          </button>

          <div style={{ fontSize: 12, color: 'var(--idc-muted)', lineHeight: 1.5, marginTop: 8 }}>
            Nota: el envio real por correo se conectara via <code>mail.mail</code> en Odoo. Por ahora
            renderizamos y permitimos descarga de PDF.
          </div>
        </aside>
      </div>
    </div>
  );
}
