import { useEffect, useMemo, useState } from 'react';
import { fetchEvents, fetchTemplatesBatch } from '../api.js';
import EventCard from '../components/EventCard.jsx';
import { eventStatus } from '../utils/date.js';

const FILTERS = [
  { key: 'all', label: 'Todos' },
  { key: 'live', label: 'En curso' },
  { key: 'upcoming', label: 'Proximos' },
  { key: 'finished', label: 'Terminados' },
];

export default function Events() {
  const [events, setEvents] = useState([]);
  const [templates, setTemplates] = useState({});
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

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
      } catch (e) {
        if (alive) setError(e?.response?.data?.error || e.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return events.filter((e) => {
      if (filter !== 'all' && eventStatus(e.date_begin, e.date_end) !== filter) return false;
      if (term && !(e.name || '').toLowerCase().includes(term)) return false;
      return true;
    });
  }, [events, filter, search]);

  return (
    <div className="page">
      <h1 className="section-title">Eventos y seminarios</h1>
      <p className="section-lead">
        Panel administrativo. Fuente: <code>event.event</code> en Odoo. Selecciona un evento para ver
        asistentes y gestionar el envio de insignias.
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
          placeholder="Buscar por nombre..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading && (
        <div className="loading"><div className="spinner" /><p>Consultando Odoo...</p></div>
      )}

      {error && (
        <div className="alert">
          <strong>No pude leer los eventos:</strong> {error}
          <div style={{ fontSize: 12, marginTop: 6, opacity: 0.8 }}>
            Revisa que el servidor este corriendo (puerto 4000) y que las credenciales de .env sean validas.
          </div>
        </div>
      )}

      {!loading && !error && visible.length === 0 && (
        <div className="empty">No hay eventos que coincidan con el filtro.</div>
      )}

      {!loading && visible.length > 0 && (
        <div className="event-grid">
          {visible.map((ev) => (
            <EventCard key={ev.id} event={ev} template={templates[String(ev.id)]} />
          ))}
        </div>
      )}
    </div>
  );
}
