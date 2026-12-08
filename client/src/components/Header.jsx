import { useState, useRef, useEffect } from 'react';
import { NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import { ChevronDown, LogOut, User, Award, LayoutDashboard, Compass, Menu, X } from 'lucide-react';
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
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function onDoc(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // Cerrar el drawer móvil al cambiar de ruta.
  useEffect(() => { setMobileOpen(false); }, [loc.pathname]);

  // Bloquear scroll de body cuando el drawer está abierto.
  useEffect(() => {
    if (mobileOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = prev; };
    }
  }, [mobileOpen]);

  async function onLogout() { setOpen(false); setMobileOpen(false); await logout(); nav('/login'); }

  const displayName = (user?.nombre || user?.email || '').split('@')[0];

  return (
    <header className="idc-header">
      <div className="idc-header-inner">
        <NavLink to="/" className="idc-logo">
          <img src="/logo-idc.png" alt="IDC" className="idc-logo-img" />
        </NavLink>

        {/* Nav desktop */}
        <nav className="idc-header-nav idc-header-nav-desktop">
          <NavLink to="/explora" className={({ isActive }) => 'idc-nav-link' + (isActive ? ' is-active' : '')}>
            Explora
          </NavLink>
          {!loading && user?.role === 'admin' && (
            <NavLink to="/eventos" className={({ isActive }) => 'idc-nav-link' + (isActive ? ' is-active' : '')}>
              Panel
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
                      <Link to="/explora" onClick={() => setOpen(false)}><Compass size={16} /> Explora eventos</Link>
                      {user.role === 'admin' && (
                        <Link to="/eventos" onClick={() => setOpen(false)}><LayoutDashboard size={16} /> Panel admin</Link>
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

        {/* Botón hamburguesa móvil */}
        <button
          className="idc-header-burger"
          aria-label={mobileOpen ? 'Cerrar menú' : 'Abrir menú'}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {/* Drawer móvil */}
      {mobileOpen && (
        <div className="idc-mobile-drawer" onClick={() => setMobileOpen(false)}>
          <div className="idc-mobile-panel" onClick={(e) => e.stopPropagation()}>
            {user && (
              <div className="idc-mobile-user">
                <span className="user-avatar lg">{initials(user)}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{user.nombre || displayName}</div>
                  <div style={{ fontSize: 12, color: 'var(--idc-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</div>
                </div>
              </div>
            )}

            <nav className="idc-mobile-nav">
              <NavLink to="/explora" className={({ isActive }) => 'idc-mobile-link' + (isActive ? ' is-active' : '')}>
                <Compass size={18} /> Explora eventos
              </NavLink>
              {user?.role === 'admin' && (
                <NavLink to="/eventos" className={({ isActive }) => 'idc-mobile-link' + (isActive ? ' is-active' : '')}>
                  <LayoutDashboard size={18} /> Panel admin
                </NavLink>
              )}
              {user && (
                <>
                  <NavLink to="/mis-insignias" className={({ isActive }) => 'idc-mobile-link' + (isActive ? ' is-active' : '')}>
                    <Award size={18} /> Mis insignias
                  </NavLink>
                  <NavLink to="/perfil" className={({ isActive }) => 'idc-mobile-link' + (isActive ? ' is-active' : '')}>
                    <User size={18} /> Perfil
                  </NavLink>
                </>
              )}
            </nav>

            <div className="idc-mobile-footer">
              {!loading && !user && (
                <Link to="/login" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
                  Iniciar sesión
                </Link>
              )}
              {!loading && user && (
                <button className="btn btn-ghost" onClick={onLogout} style={{ width: '100%', justifyContent: 'center' }}>
                  <LogOut size={16} /> Cerrar sesión
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
