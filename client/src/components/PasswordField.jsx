import { useState } from 'react';
import { Lock, Eye, EyeOff } from 'lucide-react';

export default function PasswordField({ label, value, onChange, autoFocus, autoComplete = 'current-password', required = true, placeholder }) {
  const [show, setShow] = useState(false);
  return (
    <label className="auth-field">
      <span className="auth-field-label">{label}</span>
      <div className="auth-field-wrap">
        <Lock size={18} className="auth-field-icon" />
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder || '••••••••'}
          autoFocus={autoFocus}
          required={required}
          autoComplete={autoComplete}
          className="auth-field-input"
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="auth-field-toggle"
          aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          tabIndex={-1}
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </label>
  );
}
