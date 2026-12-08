import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Gift } from 'lucide-react';
import { fetchMyBadges, selfClaimBadge } from '../api.js';
import SocialShare from '../components/SocialShare.jsx';
import { useUI } from '../components/UIProvider.jsx';

export default function MyBadges() {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState(null);
  const [busyFolio, setBusyFolio] = useState(null);
  const { toast, confirm } = useUI();

  async function reload() {
    try {
      const r = await fetchMyBadges();
      setItems(r);
    } catch (e) { setErr(e?.response?.data?.error || e.message); }
  }

  useEffect(() => { reload(); /* eslint-disable-next-line */ }, []);

  async function onClaim(b) {
    const ok = await confirm({
      title: 'Agregar a tu cuenta',
      message: `La constancia "${b.evento}" fue emitida a tu correo a nombre de ${b.nombre}. ¿Agregarla a tu perfil?`,
      confirmText: 'Agregar',
    });
    if (!ok) return;
    try {
      setBusyFolio(b.folio);
      await selfClaimBadge(b.folio);
      toast('Constancia agregada a tu perfil', { type: 'success' });
      await reload();
    } catch (e) {
      toast(e?.response?.data?.error || e.message, { type: 'error' });
    } finally {
      setBusyFolio(null);
    }
  }

  if (err) return <div className="page"><div className="alert alert-error">{err}</div></div>;
  if (!items) return <div className="page"><div className="loading"><div className="spinner" /></div></div>;

  const claimed = items.filter((b) => !b.pending);
  const pending = items.filter((b) => b.pending);

  return (
    <div className="page">
      <h1 className="section-title">Mis insignias</h1>

      {items.length === 0 && (
        <div className="empty">
          Aún no tienes constancias. Cuando IDC te envíe una, aparecerá aquí.
          <div style={{ marginTop: 12 }}>
            <Link to="/reclamar" className="btn btn-primary">¿Asististe a un evento? Reclama tu constancia</Link>
          </div>
        </div>
      )}

      {pending.length > 0 && (
        <section className="pending-section">
          <div className="pending-head">
            <Gift size={20} />
            <div>
              <h2>Tienes {pending.length} constancia{pending.length === 1 ? '' : 's'} pendiente{pending.length === 1 ? '' : 's'} de reclamar</h2>
              <p>Fueron emitidas a tu correo. Haz clic en "Reclamar" para agregarlas a tu cuenta y poder descargarlas o compartirlas.</p>
            </div>
          </div>
          <div className="badges-grid">
            {pending.map((b) => (
              <BadgeCard
                key={b.folio}
                badge={b}
                busy={busyFolio === b.folio}
                onClaim={() => onClaim(b)}
              />
            ))}
          </div>
        </section>
      )}

      {claimed.length > 0 && (
        <section style={{ marginTop: pending.length > 0 ? 32 : 0 }}>
          {pending.length > 0 && (
            <h2 style={{ fontSize: 18, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Award size={18} /> En tu cuenta
            </h2>
          )}
          <div className="badges-grid">
            {claimed.map((b) => <BadgeCard key={b.folio} badge={b} />)}
          </div>
        </section>
      )}
    </div>
  );
}

function BadgeCard({ badge, busy, onClaim }) {
  const isPending = badge.pending;
  return (
    <div className={`badge-card ${isPending ? 'is-pending' : ''}`}>
      <Link to={`/mis-insignias/${badge.folio}`} className="badge-card-link">
        {badge.insigniaUrl && <img src={badge.insigniaUrl} alt="" className="badge-card-insignia" />}
        <div className="badge-card-body">
          <div className="badge-card-eyebrow">
            {badge.tipoEvento}
            {badge.isTest ? ' · PRUEBA' : ''}
            {isPending && <span className="pending-tag">Pendiente</span>}
          </div>
          <h3>{badge.evento}</h3>
          <div className="badge-card-meta">
            <span>{badge.pie?.[0]}</span>
            <span>Folio {badge.folio}</span>
          </div>
          {isPending && badge.nombre && (
            <div style={{ fontSize: 12, color: 'var(--idc-muted)', marginTop: 6 }}>
              A nombre de: <strong>{badge.nombre}</strong>
            </div>
          )}
        </div>
      </Link>
      <div className="badge-card-actions">
        {isPending ? (
          <button className="btn btn-primary btn-sm" onClick={onClaim} disabled={busy}>
            {busy ? 'Agregando…' : 'Reclamar'}
          </button>
        ) : (
          <>
            <SocialShare badge={badge} compact />
            <Link to={`/mis-insignias/${badge.folio}`} className="btn btn-primary btn-sm">Ver</Link>
          </>
        )}
      </div>
    </div>
  );
}
