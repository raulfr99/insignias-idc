import { Link } from 'react-router-dom';
import { Award, Mail, Share2, Scale, Shield, Globe, Landmark, Coins, Briefcase } from 'lucide-react';
import { CATEGORIES } from '../utils/category.js';
import { useAuth } from '../auth/AuthContext.jsx';

const CAT_ORDER = ['fiscal', 'seguridad', 'comercio', 'juridico', 'finanzas', 'laboral'];
const CAT_ICON = {
  fiscal: Landmark,
  seguridad: Shield,
  comercio: Globe,
  juridico: Scale,
  finanzas: Coins,
  laboral: Briefcase,
};

export default function Landing() {
  const { user } = useAuth();
  const ctaHref = user ? '/mis-insignias' : '/login';

  return (
    <div className="page">
      <section className="hero-v2">
        <div className="hero-v2-bg" />
        <div className="hero-v2-inner">
          <div className="eyebrow">Insignias digitales IDC</div>
          <h1>Tu actualización profesional, respaldada por expertos.</h1>
          <p>
            Consulta, descarga y comparte tus constancias de los seminarios y eventos de IDC. Acredita tu
            dominio técnico y demuestra tu compromiso con la excelencia empresarial.
          </p>
          <div style={{ display: 'flex', gap: 12, marginTop: 24, flexWrap: 'wrap' }}>
            <Link to={ctaHref} className="btn btn-primary btn-lg">Ver mis insignias</Link>
            {user?.role === 'admin' && (
              <Link to="/eventos" className="btn btn-ghost btn-lg">Panel de eventos</Link>
            )}
          </div>
        </div>
      </section>

      <section className="section" style={{ marginTop: 32 }}>
        <h2 className="section-title">Cómo funciona</h2>
        <div className="how-grid">
          <article className="how-card">
            <div className="how-icon"><Award size={28} /></div>
            <h3>Asistes a tu evento</h3>
            <p>Participas en un seminario, curso o taller de IDC. Nosotros lo tomamos desde ahí.</p>
          </article>
          <article className="how-card">
            <div className="how-icon"><Mail size={28} /></div>
            <h3>Recibes tu constancia por correo</h3>
            <p>Un correo con el PDF listo para imprimir y un botón para crear tu cuenta y ver tu historial.</p>
          </article>
          <article className="how-card">
            <div className="how-icon"><Share2 size={28} /></div>
            <h3>La compartes en tus redes</h3>
            <p>Un clic para agregarla a tu perfil de LinkedIn o publicarla en Facebook, X o WhatsApp.</p>
          </article>
        </div>
      </section>

      <section className="section" style={{ marginTop: 40 }}>
        <h2 className="section-title">Nuestros programas</h2>
        <p className="section-lead">
          Capacitación práctica en las áreas que más impactan tu operación diaria.
        </p>
        <div className="cat-grid-v2">
          {CAT_ORDER.map((key) => {
            const cat = CATEGORIES[key];
            const Icon = CAT_ICON[key] || Award;
            return (
              <article key={key} className="cat-card">
                <div className="cat-card-icon" style={{ background: cat.color + '20', color: cat.color }}>
                  <Icon size={22} />
                </div>
                <div className="cat-card-body">
                  <div className="cat-card-eyebrow">IDC</div>
                  <h3>{cat.label}</h3>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <img src="/logo-idc.png" alt="IDC" style={{ height: 32 }} />
            <span style={{ color: 'var(--idc-muted)', fontSize: 13 }}>
              © {new Date().getFullYear()} IDC Asesores
            </span>
          </div>
          <div style={{ display: 'flex', gap: 18, fontSize: 13 }}>
            <a href="https://idconline.mx" target="_blank" rel="noreferrer">idconline.mx</a>
            <a href="#">Aviso de privacidad</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
