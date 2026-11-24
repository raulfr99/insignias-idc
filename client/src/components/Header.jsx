import { NavLink } from 'react-router-dom';

export default function Header() {
  return (
    <header className="idc-header">
      <div className="idc-header-inner">
        <NavLink to="/" className="idc-logo">
          <div className="idc-logo-mark">
            IDC<span className="dot">.</span>
          </div>
          <div className="idc-logo-tag">
            Asesor fiscal,<br />juridico<br />y laboral
          </div>
        </NavLink>

        <nav className="idc-header-nav">
          <NavLink to="/eventos" className={({ isActive }) => 'idc-nav-link' + (isActive ? ' is-active' : '')}>
            Eventos
          </NavLink>
          <NavLink to="/mis-insignias" className={({ isActive }) => 'idc-nav-link' + (isActive ? ' is-active' : '')}>
            Mis insignias
          </NavLink>
          <button className="idc-login-btn" type="button" title="Demo - login no integrado">
            <span>👤</span> Iniciar sesion
          </button>
        </nav>
      </div>
    </header>
  );
}
