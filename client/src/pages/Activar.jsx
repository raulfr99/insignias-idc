import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { activate, activateCheck, requestLink } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import PasswordField from '../components/PasswordField.jsx';
import PasswordHints from '../components/PasswordHints.jsx';

export default function Activar() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const nav = useNavigate();
  const { setUser } = useAuth();

  const [state, setState] = useState({ loading: true, valid: false, email: '', nombre: '', reason: null });
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sentAgain, setSentAgain] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const r = await activateCheck(token);
        setState({ loading: false, valid: r.valid, email: r.email || '', nombre: r.nombre || '', reason: r.reason || null });
      } catch (e) {
        setState({ loading: false, valid: false, email: '', nombre: '', reason: 'invalido' });
      }
    })();
  }, [token]);

  async function onSubmit(e) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      const { user } = await activate({ token, password, passwordConfirm });
      setUser(user);
      nav(user.role === 'admin' ? '/eventos' : '/mis-insignias', { replace: true });
    } catch (e2) { setErr(e2?.response?.data?.error || e2.message); }
    finally { setBusy(false); }
  }

  async function sendAgain() {
    try { await requestLink(state.email); setSentAgain(true); }
    catch (e) { setErr(e?.response?.data?.error || e.message); }
  }

  if (state.loading) {
    return <AuthLayout title="Verificando enlace…"><div className="loading"><div className="spinner" /></div></AuthLayout>;
  }

  if (!state.valid) {
    const msg = state.reason === 'usado' ? 'Este enlace ya se usó. Si ya creaste tu contraseña, inicia sesión.' :
      state.reason === 'expirado' ? 'El enlace expiró. Pide uno nuevo y lo recibirás por correo.' :
      'El enlace no es válido.';
    return (
      <AuthLayout title="Enlace inválido" subtitle="No pudimos abrir tu enlace de activación.">
        <div className="auth-alert alert-row">
          <AlertCircle size={18} />
          <span>{msg}</span>
        </div>
        <button className="btn btn-primary auth-btn auth-btn-main" onClick={sendAgain} disabled={sentAgain}>
          {sentAgain ? 'Enviado — revisa tu correo' : 'Enviarme un enlace nuevo'}
        </button>
        <div className="auth-links"><Link to="/login">Volver al inicio de sesión</Link></div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Crea tu contraseña"
      subtitle={`Hola${state.nombre ? ', ' + state.nombre : ''}. Vamos a activar tu cuenta.`}
    >
      <div className="auth-identity">
        <CheckCircle2 size={18} />
        <div>
          <div className="auth-identity-label">Activando</div>
          <div className="auth-identity-value">{state.email}</div>
        </div>
      </div>

      <form onSubmit={onSubmit}>
        <PasswordField
          label="Nueva contraseña"
          value={password}
          onChange={setPassword}
          autoFocus
          autoComplete="new-password"
        />
        <PasswordField
          label="Confirma tu contraseña"
          value={passwordConfirm}
          onChange={setPasswordConfirm}
          autoComplete="new-password"
        />
        <PasswordHints password={password} confirm={passwordConfirm} />
        {err && <div className="auth-alert">{err}</div>}
        <button className="btn btn-primary auth-btn auth-btn-main" disabled={busy}>
          {busy ? 'Activando…' : 'Activar mi cuenta'}
        </button>
      </form>
    </AuthLayout>
  );
}
