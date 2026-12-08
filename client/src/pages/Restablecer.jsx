import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { resetPassword } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import PasswordField from '../components/PasswordField.jsx';
import PasswordHints from '../components/PasswordHints.jsx';

export default function Restablecer() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const nav = useNavigate();
  const { setUser } = useAuth();
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      const { user } = await resetPassword({ token, password, passwordConfirm });
      setUser(user);
      nav(user.role === 'admin' ? '/eventos' : '/mis-insignias', { replace: true });
    } catch (e2) { setErr(e2?.response?.data?.error || e2.message); }
    finally { setBusy(false); }
  }

  return (
    <AuthLayout
      title="Nueva contraseña"
      subtitle="Elige una contraseña fuerte. Cerraremos todas tus sesiones anteriores."
    >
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
          {busy ? 'Guardando…' : 'Guardar y entrar'}
        </button>
      </form>
    </AuthLayout>
  );
}
