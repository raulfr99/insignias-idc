export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <a href="/" className="auth-logo-wrap" aria-label="Volver al inicio">
          <img src="/logo-idc.png" alt="IDC" className="auth-logo" />
        </a>
        <h1 className="auth-title">{title}</h1>
        {subtitle && <p className="auth-subtitle">{subtitle}</p>}
        <div className="auth-body">{children}</div>
      </div>
      <div className="auth-footnote">
        © {new Date().getFullYear()} IDC Asesores Fiscal, Jurídico y Laboral
      </div>
    </div>
  );
}
