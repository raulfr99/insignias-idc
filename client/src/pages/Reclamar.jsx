import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, CheckCircle2 } from 'lucide-react';
import { requestPendingClaims } from '../api.js';
import AuthLayout from '../components/AuthLayout.jsx';
import EmailField from '../components/EmailField.jsx';

export default function Reclamar() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState(null);

  async function onSubmit(e) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      await requestPendingClaims(email);
      setSent(true);
    } catch (e2) {
      setErr(e2?.response?.data?.error || e2.message);
    } finally { setBusy(false); }
  }

  if (sent) {
    return (
      <AuthLayout title="Revisa tu correo" subtitle="Si hay constancias asociadas a ese correo, te mandamos el detalle.">
        <div className="auth-identity">
          <CheckCircle2 size={18} />
          <div>
            <div className="auth-identity-label">Enviado a</div>
            <div className="auth-identity-value">{email}</div>
          </div>
        </div>
        <p style={{ fontSize: 14, color: 'var(--idc-muted)', lineHeight: 1.5, marginTop: 14 }}>
          Dentro del correo encontrarás un botón <strong>Reclamar</strong> para cada constancia.
          Al dar clic abrirás una cuenta y la insignia quedará guardada en tu perfil.
        </p>
        <div className="auth-links">
          <Link to="/login">Volver al inicio de sesión</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="¿Tienes constancias pendientes?"
      subtitle="Si asististe a un evento de IDC y no activaste tu constancia, te la reenviamos."
    >
      <form onSubmit={onSubmit}>
        <div style={{ fontSize: 13, color: 'var(--idc-muted)', marginBottom: 8 }}>
          Usa el correo con el que te registraron en el evento (puede ser tuyo o el de tu empresa).
        </div>
        <EmailField value={email} onChange={setEmail} autoFocus />
        {err && <div className="auth-alert">{err}</div>}
        <button className="btn btn-primary auth-btn auth-btn-main" disabled={busy}>
          <Mail size={18} /> {busy ? 'Buscando…' : 'Enviarme mis constancias'}
        </button>
      </form>
      <div className="auth-links">
        <Link to="/login">Ya tengo cuenta</Link>
      </div>
    </AuthLayout>
  );
}
