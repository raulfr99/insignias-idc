import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchMyBadges } from '../api.js';

export default function MyBadges() {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchMyBadges()
      .then((r) => alive && setItems(r))
      .catch((e) => alive && setErr(e?.response?.data?.error || e.message));
    return () => { alive = false; };
  }, []);

  if (err) return <div className="page"><div className="alert alert-error">{err}</div></div>;
  if (!items) return <div className="page"><div className="loading"><div className="spinner" /></div></div>;

  return (
    <div className="page">
      <h1 className="section-title">Mis insignias</h1>
      {items.length === 0 && (
        <div className="empty">Aún no tienes constancias. Cuando IDC te envíe una, aparecerá aquí.</div>
      )}
      <div className="badges-grid">
        {items.map((b) => (
          <Link to={`/mis-insignias/${b.folio}`} key={b.folio} className="badge-card">
            {b.insigniaUrl && <img src={b.insigniaUrl} alt="" className="badge-card-insignia" />}
            <div className="badge-card-body">
              <div className="badge-card-eyebrow">{b.tipoEvento}{b.isTest ? ' · PRUEBA' : ''}</div>
              <h3>{b.evento}</h3>
              <div className="badge-card-meta">
                <span>{b.pie?.[0]}</span>
                <span>Folio {b.folio}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
