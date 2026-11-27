import { useEffect, useRef, useState } from 'react';
import {
  fetchSendSummary, fetchSendStatus, sendBatch, sendTest,
  deleteTestBadges, resendAll, resetEventSend,
} from '../api.js';

export default function SendModal({ eventId, onClose, onFinished }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [testEmail, setTestEmail] = useState('');
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const pollRef = useRef(null);

  async function reloadSummary() {
    const s = await fetchSendSummary(eventId);
    setSummary(s);
    return s;
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const s = await reloadSummary();
        if (!alive) return;
        setTestEmail(s.testRecipients?.[0] || '');
        if (s.enCurso) startPolling();
      } catch (e) {
        if (alive) setError(e?.response?.data?.error || e.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; stopPolling(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  function startPolling() {
    setBatchBusy(true);
    setShowDone(false);
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const s = await fetchSendStatus(eventId);
        setStatus(s);
        if (!s.enCurso) {
          stopPolling();
          setBatchBusy(false);
          setShowDone(true);
          onFinished?.();
          reloadSummary();
        }
      } catch (e) {
        stopPolling();
        setBatchBusy(false);
        setError(e?.response?.data?.error || e.message);
      }
    }, 2000);
  }
  function stopPolling() {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }

  async function onTest() {
    if (!testEmail) return;
    setTestBusy(true); setTestResult(null);
    try {
      const r = await sendTest(eventId, testEmail);
      setTestResult({ ok: true, info: `Enviado a ${r.to}` });
      onFinished?.(); reloadSummary();
    } catch (e) {
      setTestResult({ ok: false, info: e?.response?.data?.error || e.message });
    } finally { setTestBusy(false); }
  }

  async function onBatch() {
    if (!window.confirm(`Enviar constancias a ${summary.aEnviar} asistentes. ¿Continuar?`)) return;
    try { await sendBatch(eventId); startPolling(); }
    catch (e) { setError(e?.response?.data?.error || e.message); }
  }

  async function onResendAll() {
    const typed = window.prompt(`Esto reenviará la misma constancia a los ${summary.yaEnviados} asistentes ya enviados.\n\nEscribe el número ${summary.yaEnviados} para confirmar:`);
    if (String(typed) !== String(summary.yaEnviados)) return;
    try { await resendAll(eventId); startPolling(); }
    catch (e) { setError(e?.response?.data?.error || e.message); }
  }

  async function onDeleteTestBadges() {
    if (!window.confirm('¿Borrar las constancias de prueba de este evento?')) return;
    try { await deleteTestBadges(eventId); await reloadSummary(); onFinished?.(); }
    catch (e) { setError(e?.response?.data?.error || e.message); }
  }

  async function onReset() {
    const typed = window.prompt(`Reiniciar envío borrará TODAS las constancias (prueba o reales) del evento ${eventId}.\n\nEscribe ${eventId} para confirmar:`);
    if (String(typed) !== String(eventId)) return;
    try { await resetEventSend(eventId); await reloadSummary(); onFinished?.(); }
    catch (e) { setError(e?.response?.data?.error || e.message); }
  }

  if (loading) {
    return (
      <div className="modal-back" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <p>Cargando resumen…</p>
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="modal-back" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <div className="alert alert-error">{error}</div>
          <div style={{ textAlign: 'right', marginTop: 12 }}>
            <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Enviar constancias</h3>

        {summary.testMode && (
          <div className="alert" style={{ background: '#FFF8E0', color: '#8a6d12', borderColor: '#F3E1A6', marginBottom: 12 }}>
            <strong>Modo prueba activo.</strong> Los correos se enviarán a: <code>{summary.testRecipients.join(', ')}</code>.
          </div>
        )}
        {!summary.hasTemplate && <div className="alert">Este evento aún no tiene plantilla.</div>}
        {!summary.testMode && !summary.eventEnded && (
          <div className="alert">El evento no ha terminado. En Odoo QA puedes editar <code>date_end</code> para probar.</div>
        )}

        <div className="send-stats">
          <div><strong>{summary.total}</strong><span>Asistentes</span></div>
          <div><strong>{summary.aEnviar}</strong><span>Por enviar</span></div>
          <div><strong>{summary.yaEnviados}</strong><span>Ya enviados</span></div>
          <div><strong>{summary.sinCorreo.length}</strong><span>Sin correo</span></div>
        </div>

        {summary.sinCorreo.length > 0 && (
          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: 'pointer', color: 'var(--idc-muted)' }}>Ver asistentes sin correo ({summary.sinCorreo.length})</summary>
            <ul className="failure-list">
              {summary.sinCorreo.map((a) => (<li key={a.id}>{a.name} <span style={{ color: 'var(--idc-muted)' }}>#{a.id}</span></li>))}
            </ul>
          </details>
        )}

        <hr style={{ margin: '16px 0', border: 0, borderTop: '1px solid var(--idc-border)' }} />

        <div>
          <label className="field">
            <span>Enviar prueba a</span>
            <input type="email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="correo@ejemplo.com" />
          </label>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button className="btn btn-ghost" onClick={onTest} disabled={testBusy || !testEmail}>
              {testBusy ? 'Enviando…' : 'Enviar prueba'}
            </button>
          </div>
          {testResult && (
            <div className={`alert ${testResult.ok ? '' : 'alert-error'}`} style={{ marginTop: 10 }}>{testResult.info}</div>
          )}
        </div>

        <hr style={{ margin: '16px 0', border: 0, borderTop: '1px solid var(--idc-border)' }} />

        {!batchBusy && (
          <button className="btn btn-primary" style={{ width: '100%' }}
            disabled={!summary.hasTemplate || summary.aEnviar === 0}
            onClick={onBatch}>
            Enviar a {summary.aEnviar} asistentes
          </button>
        )}

        {summary.yaEnviados > 0 && !batchBusy && (
          <button className="btn btn-ghost" style={{ width: '100%', marginTop: 8 }} onClick={onResendAll}>
            Reenviar a los {summary.yaEnviados} que ya la recibieron
          </button>
        )}

        {batchBusy && status && (
          <div className="progress-block">
            <p>Enviando… {status.sent + status.failed + status.skipped}/{status.total}</p>
            <div className="progress-bar">
              <div className="progress-fill" style={{
                width: `${Math.round(100 * (status.sent + status.failed + status.skipped) / Math.max(1, status.total))}%`,
              }} />
            </div>
            <div style={{ display: 'flex', gap: 14, marginTop: 6, fontSize: 12, color: 'var(--idc-muted)' }}>
              <span>Enviados: {status.sent}</span>
              <span>Fallidos: {status.failed}</span>
              <span>Omitidos: {status.skipped}</span>
            </div>
          </div>
        )}

        {showDone && status && (
          <div style={{ marginTop: 10 }}>
            <div className="alert" style={{ background: '#E8F5EC', color: '#0E8A3A', borderColor: '#B7E1C3' }}>
              Terminado. Enviados: <strong>{status.sent}</strong> · Fallidos: <strong>{status.failed}</strong> · Omitidos: <strong>{status.skipped}</strong>.
            </div>
            {status.failures?.length > 0 && (
              <details open style={{ marginTop: 8 }}>
                <summary style={{ cursor: 'pointer' }}>Fallidos ({status.failures.length})</summary>
                <ul className="failure-list">
                  {status.failures.map((f, i) => (<li key={i}><strong>#{f.attendeeId}:</strong> {f.error}</li>))}
                </ul>
              </details>
            )}
          </div>
        )}

        {(summary.testBadges > 0 || summary.allowReset) && (
          <>
            <hr style={{ margin: '16px 0', border: 0, borderTop: '1px solid var(--idc-border)' }} />
            <div style={{ fontSize: 12, color: 'var(--idc-muted)', marginBottom: 6 }}>Acciones avanzadas</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {summary.testBadges > 0 && (
                <button className="btn btn-ghost" onClick={onDeleteTestBadges}>
                  Borrar constancias de prueba ({summary.testBadges})
                </button>
              )}
              {summary.allowReset && (
                <button className="btn btn-ghost" onClick={onReset}>
                  Reiniciar envío del evento
                </button>
              )}
            </div>
          </>
        )}

        <div style={{ textAlign: 'right', marginTop: 16 }}>
          <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}
