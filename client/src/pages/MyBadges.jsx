import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import BadgeStar from '../components/BadgeStar.jsx';
import { fetchAttendees, fetchEvent, fetchEvents } from '../api.js';
import { detectCategory } from '../utils/category.js';
import { formatShortMonthYear, hoursBetween } from '../utils/date.js';

export default function MyBadges() {
  const { eventId } = useParams();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        if (eventId) {
          const [ev, atts] = await Promise.all([fetchEvent(eventId), fetchAttendees(eventId)]);
          if (!alive) return;
          setRows(atts.map((a) => ({ event: ev, attendee: a })));
        } else {
          // Sin eventId: para el demo mostramos una insignia por evento (el primer asistente)
          const events = await fetchEvents(12);
          const sample = [];
          for (const ev of events.slice(0, 6)) {
            try {
              const atts = await fetchAttendees(ev.id);
              if (atts && atts.length) sample.push({ event: ev, attendee: atts[0] });
            } catch {}
          }
          if (alive) setRows(sample);
        }
      } catch (e) {
        if (alive) setError(e?.response?.data?.error || e.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [eventId]);

  return (
    <div className="page">
      <section className="my-badges-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ color: 'var(--idc-red)' }}>✦</span>
          <h1 style={{ margin: 0 }}>Mis insignias IDC</h1>
        </div>
        <p className="section-lead" style={{ marginTop: 10 }}>
          Este es el respaldo de tu actualizacion constante. Consulta tus Insignias IDC y acredita
          tu especializacion frente al entorno empresarial.
        </p>
      </section>

      {loading && <div className="loading"><div className="spinner" /><p>Preparando insignias...</p></div>}
      {error && <div className="alert"><strong>Error:</strong> {error}</div>}
      {!loading && !error && rows.length === 0 && (
        <div className="empty">
          No hay insignias para mostrar. <Link to="/eventos" style={{ color: 'var(--idc-red)', fontWeight: 600 }}>Ver eventos</Link>
        </div>
      )}

      <div className="badge-list">
        {rows.map(({ event, attendee }) => <BadgeRow key={`${event.id}-${attendee.id}`} event={event} attendee={attendee} />)}
      </div>

      {eventId && (
        <div style={{ textAlign: 'center', marginTop: 32 }}>
          <Link to="/eventos" className="cta-btn">Mas seminarios</Link>
        </div>
      )}
    </div>
  );
}

function BadgeRow({ event, attendee }) {
  const cat = useMemo(() => detectCategory(event), [event]);
  const hours = hoursBetween(event.date_begin, event.date_end);

  return (
    <div className="badge-row">
      <div className="badge-side">
        <BadgeStar size={170} color={cat.color} category={cat.label.split(' ')[0]} label="IDC" />
      </div>
      <div>
        <div className="label-section">SEMINARIO</div>
        <h3>{event.name}</h3>
        <p className="duration">
          {hours !== null && <>Duracion: {hours} horas<br /></>}
          <span className="month">{formatShortMonthYear(event.date_begin)}</span>
        </p>
        <div className="actions">
          <button className="btn btn-dark" type="button" onClick={() => share(event, attendee)}>
            Compartir
          </button>
          <Link to={`/insignia/${event.id}/${attendee.id}`} className="btn btn-primary">
            Descargar
          </Link>
        </div>
        <div className="socials">
          {['f', 'in', 'X', 'yt', 'ig', 'tt', '@', 'wa'].map((s) => (
            <span key={s} className="social-dot">{s}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function share(event, attendee) {
  const txt = `Obtuve mi insignia IDC "${event.name}" - ${attendee.name}`;
  if (navigator.share) {
    navigator.share({ title: 'Insignia IDC', text: txt }).catch(() => {});
  } else {
    navigator.clipboard?.writeText(txt);
    alert('Texto copiado al portapapeles');
  }
}
