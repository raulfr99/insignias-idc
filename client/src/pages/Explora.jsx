import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Clock, MapPin, Monitor, Award } from 'lucide-react';
import { fetchPublicEvents } from '../api.js';
import { formatLong, eventStatus, STATUS_LABEL, hoursBetween } from '../utils/date.js';
import { detectCategory } from '../utils/category.js';

const FILTERS = [
  { key: 'all', label: 'Todos' },
  { key: 'upcoming', label: 'Próximos' },
  { key: 'live', label: 'En curso' },
  { key: 'finished', label: 'Recientes' },
];

export default function Explora() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('upcoming');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let alive = true;
    fetchPublicEvents()
      .then((r) => alive && setItems(r))
      .catch((e) => alive && setError(e?.response?.data?.error || e.message));
    return () => { alive = false; };
  }, []);

  const visible = useMemo(() => {
    if (!items) return [];
    const term = search.trim().toLowerCase();
    return items.filter((e) => {
      const s = eventStatus(e.date_begin, e.date_end);
      if (filter !== 'all' && s !== filter) return false;
      if (term && !(e.name || '').toLowerCase().includes(term)) return false;
      return true;
    });
  }, [items, filter, search]);

  return (
    <div className="page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <Award size={22} style={{ color: 'var(--idc-red)' }} />
        <h1 className="section-title" style={{ margin: 0 }}>Explora nuestros eventos</h1>
      </div>
      <p className="section-lead">
        Seminarios, cursos y talleres de IDC Asesores. Al participar obtienes una insignia digital
        que puedes compartir y acumular en tu perfil profesional.
      </p>

      <div className="toolbar">
        <div className="filter-tabs">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              className={filter === f.key ? 'active' : ''}
              onClick={() => setFilter(f.key)}
              type="button"
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          className="search-input"
          placeholder="Buscar evento…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {items === null && !error && (
        <div className="loading"><div className="spinner" /></div>
      )}

      {items && visible.length === 0 && !error && (
        <div className="empty">No hay eventos en esta categoría por el momento.</div>
      )}

      <div className="event-grid">
        {visible.map((e) => <PublicEventCard key={e.id} event={e} />)}
      </div>
    </div>
  );
}

function PublicEventCard({ event }) {
  const status = eventStatus(event.date_begin, event.date_end);
  const hours = hoursBetween(event.date_begin, event.date_end);
  const cat = detectCategory({ name: event.name });

  return (
    <Link to={`/explora/${event.id}`} className="event-card">
      <div className="event-card-head">
        <h3>{event.name}</h3>
        <span className={`status-pill status-${status}`}>{STATUS_LABEL[status]}</span>
      </div>

      <div className="meta">
        <span><Calendar size={14} /> {formatLong(event.date_begin)}</span>
        {hours !== null && <span><Clock size={14} /> {hours} horas</span>}
        {event.isOnline
          ? <span><Monitor size={14} /> Online</span>
          : event.ubicacion && <span><MapPin size={14} /> {event.ubicacion}</span>}
      </div>

      {event.insigniaUrl && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0 2px' }}>
          <img
            src={event.insigniaUrl}
            alt=""
            style={{ width: 56, height: 56, objectFit: 'contain' }}
          />
          <div style={{ fontSize: 12, color: 'var(--idc-muted)', lineHeight: 1.4 }}>
            Recibirás esta<br /><strong style={{ color: cat.color }}>insignia</strong> al participar
          </div>
        </div>
      )}

      <div className="event-card-footer">
        <span className="cat-tag" style={{ background: cat.color }}>{cat.label}</span>
        <span style={{ fontSize: 12, color: 'var(--idc-red)', fontWeight: 600 }}>Ver detalle →</span>
      </div>
    </Link>
  );
}
