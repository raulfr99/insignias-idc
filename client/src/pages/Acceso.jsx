import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Send, Mail } from 'lucide-react';
import { requestLink } from '../api.js';
import AuthLayout from '../components/AuthLayout.jsx';
import EmailField from '../components/EmailField.jsx';

export default function Acceso() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    try { await requestLink(email); setDone(true); }
    finally { setBusy(false); }
  }

  if (done) {
    return (
      <AuthLayout
        title="Revisa tu correo"
        subtitle={`Si tu cuenta está registrada, te enviamos un enlace a ${email}.`}
      >
        <div className="auth-success">
          <Mail size={28} />
          <p>El enlace de activación vence en 7 días; el de restablecimiento, en 1 hora.</p>
        </div>
        <Link className="btn btn-ghost auth-btn" to="/login">Volver a iniciar sesión</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Recibir enlace de acceso"
      subtitle="Si ya tienes contraseña, te mandamos un enlace para restablecerla. Si es tu primera vez, uno de activación."
    >
      <form onSubmit={onSubmit}>
        <EmailField value={email} onChange={setEmail} autoFocus />
        <button className="btn btn-primary auth-btn auth-btn-main" disabled={busy || !email}>
          <Send size={18} /> {busy ? 'Enviando…' : 'Enviarme el enlace'}
        </button>
      </form>
      <div className="auth-links">
        <Link to="/login">Regresar al inicio de sesión</Link>
      </div>
    </AuthLayout>
  );
}
