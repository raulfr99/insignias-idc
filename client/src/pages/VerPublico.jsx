import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShieldCheck, AlertCircle, Download, Award } from 'lucide-react';
import { fetchPublicBadge } from '../api.js';

/**
 * Verificación pública de una constancia IDC.
 * Ruta: /v/:folio (sin login requerido).
 * Pensado para que cualquiera (ej. RRHH de otra empresa) confirme que la
 * constancia es auténtica. Solo muestra nombre + evento + fecha + folio.
 */
export default function VerPublico() {
  const { folio } = useParams();
  const [badge, setBadge] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchPublicBadge(folio)
      .then((b) => alive && setBadge(b))
      .catch((e) => alive && setErr(e?.response?.data?.error || 'No encontrada'));
    return () => { alive = false; };
  }, [folio]);

  if (err) {
    return (
      <div className="verpub-wrap">
        <div className="verpub-card verpub-error">
          <AlertCircle size={40} />
          <h1>Constancia no encontrada</h1>
          <p>El folio <code>{folio}</code> no corresponde a una constancia emitida por IDC.</p>
          <Link to="/" className="btn btn-ghost" style={{ marginTop: 16 }}>Volver al inicio</Link>
        </div>
      </div>
    );
  }
  if (!badge) {
    return (
      <div className="verpub-wrap">
        <div className="verpub-card">
          <div className="loading"><div className="spinner" /></div>
        </div>
      </div>
    );
  }

  return (
    <div className="verpub-wrap">
      <div className="verpub-card">
        <div className="verpub-badge-ok">
          <ShieldCheck size={22} />
          <span>Constancia verificada</span>
        </div>

        <h1 className="verpub-title">{badge.evento}</h1>
        <p className="verpub-sub">{badge.tipoEvento}</p>

        <div className="verpub-nombre">
          <div className="verpub-label">Emitida a</div>
          <div className="verpub-value">{badge.nombre}</div>
        </div>

        {badge.pie && badge.pie.length > 0 && (
          <div className="verpub-meta">
            {badge.pie[0] && <div><span className="k">Fecha</span><span className="v">{badge.pie[0]}</span></div>}
            {badge.pie[1] && <div><span className="k">Modalidad</span><span className="v">{badge.pie[1]}</span></div>}
            {badge.pie[2] && <div><span className="k">Duración</span><span className="v">{badge.pie[2]}</span></div>}
            {badge.pie[3] && <div><span className="k">Formato</span><span className="v">{badge.pie[3]}</span></div>}
          </div>
        )}

        <div className="verpub-folio">
          <span>Folio</span>
          <code>{badge.folio}</code>
        </div>

        {badge.pngUrl && (
          <div className="verpub-img">
            <img src={badge.pngUrl} alt={`Constancia ${badge.folio}`} />
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 18 }}>
          {badge.pngUrl && (
            <a href={badge.pngUrl} target="_blank" rel="noreferrer" className="btn btn-ghost" download>
              <Download size={16} /> Descargar imagen
            </a>
          )}
          <Link to="/explora" className="btn btn-primary">
            <Award size={16} /> Conoce nuestros eventos
          </Link>
        </div>

        <div className="verpub-footer">
          Emitida por <strong>{badge.emitidoPor}</strong>
        </div>
      </div>
    </div>
  );
}
