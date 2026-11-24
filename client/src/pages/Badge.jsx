import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import BadgeStar from '../components/BadgeStar.jsx';
import { fetchAttendees, fetchEvent } from '../api.js';
import { detectCategory } from '../utils/category.js';
import { formatBadgeDate, hoursBetween } from '../utils/date.js';

export default function Badge() {
  const { eventId, attendeeId } = useParams();
  const [event, setEvent] = useState(null);
  const [attendee, setAttendee] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const badgeRef = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [ev, atts] = await Promise.all([fetchEvent(eventId), fetchAttendees(eventId)]);
        if (!alive) return;
        setEvent(ev);
        setAttendee(atts.find((a) => String(a.id) === String(attendeeId)));
      } catch (e) {
        if (alive) setError(e?.response?.data?.error || e.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [eventId, attendeeId]);

  const cat = useMemo(() => event ? detectCategory(event) : null, [event]);
  const hours = useMemo(() => event ? hoursBetween(event.date_begin, event.date_end) : null, [event]);
  const modality = event?.in_online ? 'STREAMING' : (event?.event_type_idc?.[1]?.toUpperCase() || 'PRESENCIAL');
  const city = event?.address_id?.[1] || 'CDMX';

  async function downloadPdf() {
    if (!badgeRef.current) return;
    try {
      setExporting(true);
      const canvas = await html2canvas(badgeRef.current, { scale: 2, backgroundColor: '#ffffff' });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [canvas.width, canvas.height] });
      pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
      const fname = `insignia-${(attendee?.name || 'asistente').replace(/\s+/g, '_')}-${event?.id}.pdf`;
      pdf.save(fname);
    } catch (e) {
      alert('No se pudo generar el PDF: ' + e.message);
    } finally {
      setExporting(false);
    }
  }

  async function downloadPng() {
    if (!badgeRef.current) return;
    try {
      setExporting(true);
      const canvas = await html2canvas(badgeRef.current, { scale: 2, backgroundColor: '#ffffff' });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `insignia-${(attendee?.name || 'asistente').replace(/\s+/g, '_')}-${event?.id}.png`;
      a.click();
    } finally {
      setExporting(false);
    }
  }

  if (loading) return <div className="page"><div className="loading"><div className="spinner" /><p>Cargando insignia...</p></div></div>;
  if (error) return <div className="page"><div className="alert">{error}</div></div>;
  if (!event || !attendee) return (
    <div className="page">
      <div className="empty">No se encontro la insignia. <Link to="/eventos">Volver</Link></div>
    </div>
  );

  return (
    <div className="page">
      <div className="breadcrumb">
        <Link to="/eventos">Eventos</Link> / <Link to={`/eventos/${event.id}`}>{event.name}</Link> / Insignia
      </div>

      <div className="badge-tools">
        <button className="btn btn-primary" onClick={downloadPdf} disabled={exporting}>
          {exporting ? 'Generando...' : 'Descargar PDF'}
        </button>
        <button className="btn btn-dark" onClick={downloadPng} disabled={exporting}>
          Descargar PNG
        </button>
        <Link to={`/eventos/${event.id}`} className="btn btn-ghost">← Volver al evento</Link>
      </div>

      <div className="badge-page-wrap">
        <div className="badge-art" ref={badgeRef}>
          <div className="badge-art-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#1C1C1C' }}>
              <div style={{ fontSize: 42, fontWeight: 900, letterSpacing: -2 }}>
                IDC<span style={{ color: 'var(--idc-red)' }}>.</span>
              </div>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 1.5, lineHeight: 1.2, fontWeight: 600 }}>
                Asesor fiscal,<br />juridico<br />y laboral
              </div>
            </div>
          </div>

          <div className="badge-body">
            <div className="star-wrap">
              <BadgeStar size={280} color={cat.color} label="IDC" />
            </div>
            <div>
              <h5>ASESORES Y CONSULTORES</h5>
              <p className="kicker">OTORGA LA PRESENTE CONSTANCIA A:</p>
              <h2 className="attendee-name">{attendee.name}</h2>
              <p className="seminar-label">Por su participacion en el seminario</p>
              <p className="seminar-name">{event.name}</p>
            </div>
          </div>

          <div className="badge-footer">
            <span>{formatBadgeDate(event.date_begin)}</span>
            <span className="sep">+</span>
            <span>{modality} {city.toUpperCase()}</span>
            <span className="sep">+</span>
            <span>{hours !== null ? `${hours} HORAS` : 'DURACION'}</span>
            <span className="sep">+</span>
            <span>TEORICO PRACTICO</span>
          </div>
        </div>
      </div>
    </div>
  );
}
