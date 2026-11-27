import { Check, Dot } from 'lucide-react';

export default function PasswordHints({ password, confirm }) {
  const checks = [
    { ok: (password || '').length >= 8, label: 'Al menos 8 caracteres' },
    { ok: /[A-Za-z]/.test(password || ''), label: 'Al menos una letra' },
    { ok: /\d/.test(password || ''), label: 'Al menos un número' },
    { ok: password && confirm && password === confirm, label: 'Las contraseñas coinciden' },
  ];
  return (
    <ul className="password-hints">
      {checks.map((c, i) => (
        <li key={i} className={c.ok ? 'ok' : ''}>
          {c.ok ? <Check size={14} /> : <Dot size={14} />} {c.label}
        </li>
      ))}
    </ul>
  );
}
