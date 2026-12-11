import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Award, CheckCircle2, AlertCircle, User } from 'lucide-react';
import { checkClaimToken, claimBadge } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useUI } from '../components/UIProvider.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import EmailField from '../components/EmailField.jsx';
import PasswordField from '../components/PasswordField.jsx';
import PasswordHints from '../components/PasswordHints.jsx';

/**
 * Reclamar insignia desde el link del correo.
 * Flujo:
 *  1. ?t=<token> → GET /api/claim/check para validar.
 *  2a. Usuario logeado → botón "Agregar a mi perfil".
 *  2b. Sin sesión → formulario de alta (correo preferido + nombre + password).
 *  3. Al éxito → redirige a /mis-insignias/<folio>.
 */
export default function Claim() {
  const [params] = useSearchParams();
  const token = params.get('t') || '';
  const nav = useNavigate();
  const { user, setUser, refresh } = useAuth();
  const { toast } = useUI();

  const [state, setState] = useState({ loading: true, check: null });
  const [email, setEmail] = useState('');
  const [nombre, setNombre] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await checkClaimToken(token);
        if (!alive) return;
        setState({ loading: false, check: r });
        if (r?.valid) {
          // Pre-fill con lo que sabemos del badge (el destinatario original).
          setNombre(r.destinatarioNombre || '');
          if (r.destinatarioEmail && !r.destinatarioEmail.includes('+test')) {
            setEmail(r.destinatarioEmail);
          }
          // AUTO-CLAIM: si el usuario llega ya logueado (ej. tras login redirigido),
          // reclamamos sin que tenga que dar otro clic.
          if (user && !busy) {
            setBusy(true);
            try {
              const cl = await claimBadge({ token });
              await refresh({ force: true });
              toast('Constancia agregada a tu cuenta', { type: 'success' });
              nav(`/mis-insignias/${cl.folio}`, { replace: true });
            } catch (e) {
              const msg = e?.response?.data?.error || e.message;
              // Si ya la tenía, también OK: vamos a verla.
              if (/ya\s*(estaba|reclamada)/i.test(msg)) {
                nav(`/mis-insignias/${r.folio}`, { replace: true });
              } else {
                setErr(msg);
                setBusy(false);
              }
            }
          }
        }
      } catch (e) {
        if (alive) setState({ loading: false, check: { valid: false, reason: 'invalido' } });
      }
    })();
    return () => { alive = false; };
  }, [token, user]); // eslint-disable-line react-hooks/exhaustive-deps

  async function claimAsUser() {
    setErr(null); setBusy(true);
    try {
      const r = await claimBadge({ token });
      await refresh({ force: true });
      nav(`/mis-insignias/${r.folio}`, { replace: true });
    } catch (e) {
      setErr(e?.response?.data?.error || e.message);
    } finally { setBusy(false); }
  }

  async function onSignup(e) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      const r = await claimBadge({
        token,
        ownerEmail: email,
        nombre,
        password,
        passwordConfirm,
      });
      setUser(r.user);
      nav(`/mis-insignias/${r.folio}`, { replace: true });
    } catch (e2) {
      const code = e2?.response?.data?.code;
      if (code === 'ACCOUNT_EXISTS') {
        // Mejor UX: lo mandamos directo al login con el email pre-llenado y
        // ?next apuntando a este mismo claim. Después del login, Claim detecta
        // sesión activa y agrega la constancia con un clic.
        toast('Esta cuenta ya existe. Inicia sesión y te agregamos la constancia automáticamente.', {
          type: 'info', duration: 6000,
        });
        setTimeout(() => {
          const next = encodeURIComponent(`/claim?t=${token}`);
          nav(`/login?email=${encodeURIComponent(email)}&next=${next}`, { replace: true });
        }, 1500);
      } else {
        setErr(e2?.response?.data?.error || e2.message);
      }
    } finally { setBusy(false); }
  }

  if (state.loading) {
    return <AuthLayout title="Abriendo tu insignia…"><div className="loading"><div className="spinner" /></div></AuthLayout>;
  }

  const check = state.check || {};

  if (!check.valid) {
    const msg = check.reason === 'ya_reclamada'
      ? `Esta insignia ya fue reclamada${check.claimedBy ? ` por ${check.claimedBy}` : ''}. Si eres el dueño, inicia sesión.`
      : check.reason === 'usado' ? 'Este enlace ya se usó. Si eres el dueño, inicia sesión.'
      : check.reason === 'expirado' ? 'El enlace expiró. Pide un reenvío abajo.'
      : 'El enlace no es válido.';
    return (
      <AuthLayout title="No pudimos abrir tu insignia" subtitle="Revisa el mensaje o solicita uno nuevo.">
        <div className="auth-alert alert-row">
          <AlertCircle size={18} />
          <span>{msg}</span>
        </div>
        <Link to="/login" className="btn btn-primary auth-btn auth-btn-main">Iniciar sesión</Link>
        <div className="auth-links">
          <Link to="/reclamar">¿No tienes el enlace? Reenviar a mi correo</Link>
        </div>
      </AuthLayout>
    );
  }

  const prettyEvento = check.evento || 'tu insignia';

  if (user) {
    return (
      <AuthLayout title="Agrega esta constancia a tu cuenta" subtitle={`Sesión iniciada como ${user.email}.`}>
        <div className="auth-identity">
          <Award size={18} />
          <div>
            <div className="auth-identity-label">{check.tipoEvento}</div>
            <div className="auth-identity-value">{prettyEvento}</div>
          </div>
        </div>
        {err && <div className="auth-alert">{err}</div>}
        <button className="btn btn-primary auth-btn auth-btn-main" onClick={claimAsUser} disabled={busy}>
          {busy ? 'Agregando…' : 'Agregar a mi perfil'}
        </button>
        <div className="auth-links">
          <Link to="/mis-insignias">Ir a mis insignias sin agregar</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Guarda esta constancia en tu cuenta"
      subtitle={`"${prettyEvento}" — crea una cuenta rápida para tenerla siempre disponible.`}
    >
      <div className="auth-identity">
        <CheckCircle2 size={18} />
        <div>
          <div className="auth-identity-label">A nombre de</div>
          <div className="auth-identity-value">{check.destinatarioNombre || 'destinatario'}</div>
        </div>
      </div>

      <form onSubmit={onSignup}>
        <div style={{ fontSize: 12, color: 'var(--idc-muted)', marginBottom: 6 }}>
          Tu correo personal (puede ser distinto al que aparece en la constancia).
        </div>
        <EmailField value={email} onChange={setEmail} autoFocus />
        <label className="auth-field">
          <span className="auth-field-label">Tu nombre</span>
          <div className="auth-field-wrap">
            <User size={18} className="auth-field-icon" />
            <input
              type="text"
              className="auth-field-input"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Nombre con el que quieres identificarte"
              required
            />
          </div>
        </label>
        <PasswordField label="Contraseña" value={password} onChange={setPassword} autoComplete="new-password" />
        <PasswordField label="Confirma tu contraseña" value={passwordConfirm} onChange={setPasswordConfirm} autoComplete="new-password" />
        <PasswordHints password={password} confirm={passwordConfirm} />

        {err && <div className="auth-alert">{err}</div>}

        <button className="btn btn-primary auth-btn auth-btn-main" disabled={busy}>
          {busy ? 'Reclamando…' : 'Crear cuenta y guardar constancia'}
        </button>
      </form>

      <div className="auth-links">
        <span>¿Ya tienes cuenta? </span>
        <Link to={`/login?next=${encodeURIComponent('/claim?t=' + token)}`}>Inicia sesión primero</Link>
      </div>
    </AuthLayout>
  );
}
