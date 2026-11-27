import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchMyBadge } from '../api.js';

export default function BadgeDetail() {
  const { folio } = useParams();
  const [b, setB] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchMyBadge(folio)
      .then((r) => alive && setB(r))
      .catch((e) => alive && setErr(e?.response?.data?.error || 'No encontrada'));
    return () => { alive = false; };
  }, [folio]);

  if (err) return <div className="page"><div className="alert alert-error">{err}</div><Link to="/mis-insignias" className="btn btn-ghost">Volver</Link></div>;
  if (!b) return <div className="page"><div className="loading"><div className="spinner" /></div></div>;

  const s = b.share || {};

  return (
    <div className="page-wide">
      <div className="breadcrumb">
        <Link to="/mis-insignias">Mis insignias</Link> / {b.evento}
      </div>
      <div className="badge-detail-grid">
        <img src={b.pngUrl} alt={b.evento} className="badge-detail-img" />
        <div>
          <h1 style={{ marginBottom: 6 }}>{b.evento}</h1>
          <div style={{ color: 'var(--idc-muted)', marginBottom: 12 }}>{b.tipoEvento} · Folio {b.folio}{b.isTest ? ' · PRUEBA' : ''}</div>
          <dl className="meta-list">
            <dt>Fecha</dt><dd>{b.pie?.[0]}</dd>
            <dt>Modalidad</dt><dd>{b.pie?.[1]}</dd>
            <dt>Duración</dt><dd>{b.pie?.[2]}</dd>
            <dt>Formato</dt><dd>{b.pie?.[3]}</dd>
            <dt>Nombre</dt><dd>{b.nombre}</dd>
          </dl>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 18 }}>
            <a className="btn btn-primary" href={b.pdfUrl} target="_blank" rel="noreferrer">Descargar PDF</a>
            <a className="btn btn-ghost" href={b.pngUrl} target="_blank" rel="noreferrer">Imagen (Instagram)</a>
            <a className="btn btn-ghost" href={b.urlPublica} target="_blank" rel="noreferrer">Verificar</a>
          </div>

          <div style={{ marginTop: 20 }}>
            <strong style={{ display: 'block', marginBottom: 8 }}>Compartir</strong>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a className="btn btn-share btn-linkedin" href={s.linkedinCert} target="_blank" rel="noreferrer">Agregar a LinkedIn</a>
              <a className="btn btn-share btn-linkedin" href={s.linkedinShare} target="_blank" rel="noreferrer">Publicar en LinkedIn</a>
              <a className="btn btn-share btn-facebook" href={s.facebook} target="_blank" rel="noreferrer">Facebook</a>
              <a className="btn btn-share btn-twitter" href={s.twitter} target="_blank" rel="noreferrer">X (Twitter)</a>
              <a className="btn btn-share btn-whatsapp" href={s.whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
