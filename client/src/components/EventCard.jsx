import { Link } from 'react-router-dom';
import { detectCategory } from '../utils/category.js';
import { formatLong, eventStatus, STATUS_LABEL, hoursBetween } from '../utils/date.js';

function templatePillLabel(tpl) {
  if (!tpl) return { label: 'Sin plantilla', cls: 'tpl-missing' };
  if (tpl.status === 'sent') return { label: 'Enviado', cls: 'tpl-sent' };
  return { label: 'Plantilla lista', cls: 'tpl-ready' };
}

export default function EventCard({ event, template }) {
  const cat = detectCategory(event);
  const status = eventStatus(event.date_begin, event.date_end);
  const hours = hoursBetween(event.date_begin, event.date_end);
  const tpl = templatePillLabel(template);

  return (
    <Link to={`/eventos/${event.id}`} className="event-card">
      <div className="event-card-head">
        <h3>{event.name}</h3>
        <span className={`status-pill status-${status}`}>{STATUS_LABEL[status]}</span>
      </div>

      <div className="meta">
        <span>📅 {formatLong(event.date_begin)}</span>
        {hours !== null && <span>⏱ Duracion: {hours} horas</span>}
        {event.address_id && event.address_id[1] && (
          <span>📍 {event.address_id[1]}</span>
        )}
      </div>

      <div className="event-card-footer">
        <span className="cat-tag" style={{ background: cat.color }}>{cat.label}</span>
        <span className={`tpl-pill ${tpl.cls}`}>{tpl.label}</span>
      </div>

      <div className="event-card-footer" style={{ marginTop: 6, color: 'var(--idc-muted)', fontSize: 12 }}>
        <span>
          {event.seats_taken || 0}
          {event.seats_limited && event.seats_max ? ` / ${event.seats_max}` : ''} asistentes
        </span>
      </div>
    </Link>
  );
}
