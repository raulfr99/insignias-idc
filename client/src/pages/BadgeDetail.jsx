import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Download, ShieldCheck, FileText, Gift } from 'lucide-react';
import { fetchMyBadge, selfClaimBadge } from '../api.js';
import SocialShare from '../components/SocialShare.jsx';
import { useUI } from '../components/UIProvider.jsx';

export default function BadgeDetail() {
  const { folio } = useParams();
  const nav = useNavigate();
  const { toast, confirm } = useUI();
  const [b, setB] = useState(null);
  const [err, setErr] = useState(null);
  const [claiming, setClaiming] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchMyBadge(folio)
      .then((r) => alive && setB(r))
      .catch((e) => alive && setErr(e?.response?.data?.error || 'No encontrada'));
    return () => { alive = false; };
  }, [folio]);

  async function onClaim() {
    const ok = await confirm({
      title: 'Agregar a tu cuenta',
      message: `Esta constancia fue emitida a tu correo a nombre de ${b.nombre}. ¿Agregarla a tu perfil?`,
      confirmText: 'Agregar',
    });
    if (!ok) return;
    try {
      setClaiming(true);
      await selfClaimBadge(folio);
      toast('Constancia agregada a tu perfil', { type: 'success' });
      const refreshed = await fetchMyBadge(folio);
      setB(refreshed);
    } catch (e) {
      toast(e?.response?.data?.error || e.message, { type: 'error' });
    } finally { setClaiming(false); }
  }

  if (err) return <div className="page"><div className="alert alert-error">{err}</div><Link to="/mis-insignias" className="btn btn-ghost">Volver</Link></div>;
  if (!b) return <div className="page"><div className="loading"><div className="spinner" /></div></div>;

  return (
    <div className="page-wide">
      <div className="breadcrumb">
        <Link to="/mis-insignias">Mis insignias</Link> / {b.evento}
      </div>
      <div className="badge-detail-grid">
        <img src={b.pngUrl} alt={b.evento} className="badge-detail-img" />
        <div>
          <h1 style={{ marginBottom: 6 }}>{b.evento}</h1>
          <div style={{ color: 'var(--idc-muted)', marginBottom: 12 }}>
            {b.tipoEvento} · Folio {b.folio}{b.isTest ? ' · PRUEBA' : ''}
          </div>
          <dl className="meta-list">
            <dt>Fecha</dt><dd>{b.pie?.[0]}</dd>
            <dt>Modalidad</dt><dd>{b.pie?.[1]}</dd>
            <dt>Duración</dt><dd>{b.pie?.[2]}</dd>
            <dt>Formato</dt><dd>{b.pie?.[3]}</dd>
            <dt>Nombre</dt><dd>{b.nombre}</dd>
          </dl>

          {b.pending ? (
            <div className="alert" style={{ marginTop: 18, display: 'flex', gap: 12, alignItems: 'center' }}>
              <Gift size={20} style={{ flex: 'none', color: 'var(--idc-red)' }} />
              <div style={{ flex: 1 }}>
                <strong>Esta constancia está pendiente de agregar a tu cuenta.</strong>
                <div style={{ fontSize: 13, color: 'var(--idc-muted)', marginTop: 4 }}>
                  Fue emitida a tu correo pero aún no la has reclamado. Haz clic para agregarla y poder descargarla o compartirla.
                </div>
              </div>
              <button className="btn btn-primary" onClick={onClaim} disabled={claiming}>
                {claiming ? 'Agregando…' : 'Reclamar'}
              </button>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 18 }}>
                <a className="btn btn-primary" href={b.pdfUrl} target="_blank" rel="noreferrer">
                  <FileText size={16} /> Descargar PDF
                </a>
                <a className="btn btn-ghost" href={b.pngUrl} target="_blank" rel="noreferrer" download>
                  <Download size={16} /> Descargar imagen
                </a>
                <a className="btn btn-ghost" href={b.urlPublica} target="_blank" rel="noreferrer">
                  <ShieldCheck size={16} /> Verificar
                </a>
              </div>

              <div style={{ marginTop: 24 }}>
                <strong style={{ display: 'block', marginBottom: 10, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--idc-muted)' }}>
                  Comparte tu insignia
                </strong>
                <SocialShare badge={b} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
