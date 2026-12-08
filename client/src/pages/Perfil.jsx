import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, KeyRound, LogOut, Check } from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';
import { changePassword, updateMyProfile } from '../api.js';
import PasswordField from '../components/PasswordField.jsx';
import PasswordHints from '../components/PasswordHints.jsx';

export default function Perfil() {
  const { user, refresh, logout } = useAuth();
  const nav = useNavigate();

  const [nombre, setNombre] = useState(user?.nombre || '');
  const [profileMsg, setProfileMsg] = useState(null);
  const [savingName, setSavingName] = useState(false);

  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [pwdMsg, setPwdMsg] = useState(null);
  const [savingPwd, setSavingPwd] = useState(false);

  async function saveNombre(e) {
    e.preventDefault();
    setSavingName(true);
    try {
      await updateMyProfile(nombre);
      await refresh();
      setProfileMsg({ ok: true, info: 'Nombre actualizado.' });
    } catch (e2) { setProfileMsg({ ok: false, info: e2?.response?.data?.error || e2.message }); }
    finally { setSavingName(false); }
  }

  async function savePwd(e) {
    e.preventDefault();
    setSavingPwd(true);
    try {
      await changePassword({ current, password, passwordConfirm });
      setCurrent(''); setPassword(''); setPasswordConfirm('');
      setPwdMsg({ ok: true, info: 'Contraseña actualizada.' });
    } catch (e2) { setPwdMsg({ ok: false, info: e2?.response?.data?.error || e2.message }); }
    finally { setSavingPwd(false); }
  }

  async function onLogout() { await logout(); nav('/login', { replace: true }); }

  return (
    <div className="page">
      <div className="profile-head">
        <div className="profile-avatar">
          {(user?.nombre || user?.email || '?').split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase()}
        </div>
        <div>
          <h1 className="profile-name">{user?.nombre || 'Mi perfil'}</h1>
          <p className="profile-email">{user?.email}</p>
        </div>
      </div>

      <section className="card profile-card">
        <header className="section-header">
          <div>
            <h2><User size={18} /> Datos</h2>
            <p className="section-note">Cambiar tu nombre no modifica las constancias ya emitidas.</p>
          </div>
        </header>
        <form onSubmit={saveNombre} className="profile-form">
          <label className="auth-field">
            <span className="auth-field-label">Nombre completo</span>
            <div className="auth-field-wrap">
              <User size={18} className="auth-field-icon" />
              <input className="auth-field-input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Tu nombre como aparecerá en nuevas constancias" />
            </div>
          </label>
          <label className="auth-field">
            <span className="auth-field-label">Correo</span>
            <div className="auth-field-wrap">
              <input className="auth-field-input" value={user?.email || ''} readOnly />
            </div>
          </label>
          {profileMsg && <div className={profileMsg.ok ? 'auth-success alert-row' : 'auth-alert'}>{profileMsg.ok && <Check size={16} />} {profileMsg.info}</div>}
          <button className="btn btn-primary auth-btn" disabled={savingName}>
            {savingName ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </form>
      </section>

      <section className="card profile-card">
        <header className="section-header">
          <div>
            <h2><KeyRound size={18} /> Cambiar contraseña</h2>
            <p className="section-note">Elige una contraseña fuerte. Debe tener al menos 8 caracteres, una letra y un número.</p>
          </div>
        </header>
        <form onSubmit={savePwd} className="profile-form">
          <PasswordField label="Contraseña actual" value={current} onChange={setCurrent} autoComplete="current-password" />
          <PasswordField label="Nueva contraseña" value={password} onChange={setPassword} autoComplete="new-password" />
          <PasswordField label="Confirmar nueva contraseña" value={passwordConfirm} onChange={setPasswordConfirm} autoComplete="new-password" />
          <PasswordHints password={password} confirm={passwordConfirm} />
          {pwdMsg && <div className={pwdMsg.ok ? 'auth-success alert-row' : 'auth-alert'}>{pwdMsg.ok && <Check size={16} />} {pwdMsg.info}</div>}
          <button className="btn btn-primary auth-btn" disabled={savingPwd}>
            {savingPwd ? 'Guardando…' : 'Actualizar contraseña'}
          </button>
        </form>
      </section>

      <section className="card profile-card">
        <header className="section-header">
          <div>
            <h2><LogOut size={18} /> Sesión</h2>
            <p className="section-note">Cierra tu sesión en este dispositivo.</p>
          </div>
        </header>
        <button className="btn btn-ghost auth-btn" style={{ color: 'var(--idc-red-dark)' }} onClick={onLogout}>
          <LogOut size={16} /> Cerrar sesión
        </button>
      </section>
    </div>
  );
}
