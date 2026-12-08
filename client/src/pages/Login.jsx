import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { login, requestLink } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import EmailField from '../components/EmailField.jsx';
import PasswordField from '../components/PasswordField.jsx';

export default function Login() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { setUser } = useAuth();
  const [email, setEmail] = useState(params.get('email') || '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [err, setErr] = useState(null);
  const [needsActivation, setNeedsActivation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [linkSent, setLinkSent] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setErr(null); setNeedsActivation(false); setBusy(true);
    try {
      const { user } = await login({ email, password, remember });
      setUser(user);
      const next = params.get('next');
      if (next) nav(decodeURIComponent(next), { replace: true });
      else nav(user.role === 'admin' ? '/eventos' : '/mis-insignias', { replace: true });
    } catch (e2) {
      const code = e2?.response?.data?.code;
      if (code === 'NEEDS_ACTIVATION') { setNeedsActivation(true); setErr('Esta cuenta aún no tiene contraseña.'); }
      else setErr(e2?.response?.data?.error || e2.message);
    } finally { setBusy(false); }
  }

  async function sendActivationLink() {
    try { await requestLink(email); setLinkSent(true); }
    catch (e) { setErr(e?.response?.data?.error || e.message); }
  }

  return (
    <AuthLayout title="Bienvenido de vuelta" subtitle="Inicia sesión con tu correo y contraseña.">
      <form onSubmit={onSubmit}>
        <EmailField value={email} onChange={setEmail} autoFocus />
        <PasswordField
          label="Contraseña"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
        <label className="auth-check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Recordarme en este dispositivo</span>
        </label>

        {err && <div className="auth-alert">{err}</div>}

        {needsActivation && (
          <button type="button" className="btn btn-ghost auth-btn" onClick={sendActivationLink} disabled={linkSent}>
            {linkSent ? 'Enlace enviado — revisa tu correo' : 'Enviarme un enlace para crear mi contraseña'}
          </button>
        )}

        <button className="btn btn-primary auth-btn auth-btn-main" disabled={busy}>
          <LogIn size={18} /> {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>

      <div className="auth-links">
        <Link to="/acceso">¿Olvidaste tu contraseña?</Link>
        <span className="auth-links-sep">·</span>
        <Link to="/reclamar">¿Asististe a un evento y no activaste tu constancia?</Link>
      </div>
    </AuthLayout>
  );
}
