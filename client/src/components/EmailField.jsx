import { Mail } from 'lucide-react';

export default function EmailField({ label = 'Correo', value, onChange, autoFocus, placeholder = 'tu@correo.com', readOnly = false }) {
  return (
    <label className="auth-field">
      <span className="auth-field-label">{label}</span>
      <div className="auth-field-wrap">
        <Mail size={18} className="auth-field-icon" />
        <input
          type="email"
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          required
          autoComplete="email"
          readOnly={readOnly}
          className="auth-field-input"
        />
      </div>
    </label>
  );
}
