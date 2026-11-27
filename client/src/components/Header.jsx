import { useState, useRef, useEffect } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, User, Award, LayoutDashboard } from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';

function initials(user) {
  const src = (user?.nombre || user?.email || '?').trim();
  if (user?.nombre) {
    return src.split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
  }
  return src[0].toUpperCase();
}

export default function Header() {
  const { user, loading, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function onDoc(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  async function onLogout() { setOpen(false); await logout(); nav('/login'); }

  const displayName = (user?.nombre || user?.email || '').split('@')[0];

  return (
    <header className="idc-header">
      <div className="idc-header-inner">
        <NavLink to="/" className="idc-logo">
          <img src="/logo-idc.png" alt="IDC" className="idc-logo-img" />
        </NavLink>

        <nav className="idc-header-nav">
          {!loading && user?.role === 'admin' && (
            <NavLink to="/eventos" className={({ isActive }) => 'idc-nav-link' + (isActive ? ' is-active' : '')}>
              Eventos
            </NavLink>
          )}
          {!loading && user && (
            <NavLink to="/mis-insignias" className={({ isActive }) => 'idc-nav-link' + (isActive ? ' is-active' : '')}>
              Mis insignias
            </NavLink>
          )}

          {!loading && !user && (
            <Link to="/login" className="idc-login-btn">Iniciar sesión</Link>
          )}

          {!loading && user && (
            <>
              <div ref={ref} className="user-menu-wrap">
                <button className="user-chip" onClick={() => setOpen((v) => !v)}>
                  <span className="user-avatar">{initials(user)}</span>
                  <span className="user-name">{displayName}</span>
                  <ChevronDown size={16} />
                </button>
                {open && (
                  <div className="user-menu">
                    <div className="user-menu-head">
                      <span className="user-avatar lg">{initials(user)}</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{user.nombre || displayName}</div>
                        <div style={{ fontSize: 12, color: 'var(--idc-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</div>
                      </div>
                    </div>
                    <div className="user-menu-items">
                      {user.role === 'admin' && (
                        <Link to="/eventos" onClick={() => setOpen(false)}><LayoutDashboard size={16} /> Eventos</Link>
                      )}
                      <Link to="/mis-insignias" onClick={() => setOpen(false)}><Award size={16} /> Mis insignias</Link>
                      <Link to="/perfil" onClick={() => setOpen(false)}><User size={16} /> Perfil</Link>
                    </div>
                    <button className="user-menu-logout" onClick={onLogout}>
                      <LogOut size={16} /> Cerrar sesión
                    </button>
                  </div>
                )}
              </div>
              <button className="icon-btn logout-shortcut" title="Cerrar sesión" onClick={onLogout}>
                <LogOut size={18} />
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
