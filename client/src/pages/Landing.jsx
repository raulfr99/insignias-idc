import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Mail, Share2, Calendar, Clock, Monitor, MapPin, ChevronLeft, ChevronRight } from 'lucide-react';
import { CATEGORIES } from '../utils/category.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { fetchPublicEvents } from '../api.js';
import { formatLong, eventStatus, hoursBetween } from '../utils/date.js';

import fondoLanding from '../assets/fondoLanding.png';
import insigniaFiscal from '../assets/Insignias-fiscal.png';
import insigniaSS from '../assets/Insignias-ss.png';
import insigniaCE from '../assets/Insignias-ce.png';
import insigniaJE from '../assets/Insignias-je.png';
import insigniaFinanzas from '../assets/Insignias-finanzas.png';
import insigniaLaboral from '../assets/Insignias-laboral.png';

const CAT_ORDER = ['fiscal', 'seguridad', 'comercio', 'juridico', 'finanzas', 'laboral'];
const CAT_IMG = {
  fiscal: insigniaFiscal,
  seguridad: insigniaSS,
  comercio: insigniaCE,
  juridico: insigniaJE,
  finanzas: insigniaFinanzas,
  laboral: insigniaLaboral,
};

export default function Landing() {
  const { user } = useAuth();
  const ctaHref = user ? '/mis-insignias' : '/explora';

  const [events, setEvents] = useState(null); // null = loading, [] = sin próximos
  useEffect(() => {
    let alive = true;
    fetchPublicEvents()
      .then((list) => {
        if (!alive) return;
        // Solo eventos próximos (ni "en curso" ni "terminados")
        const filtered = list.filter((e) => eventStatus(e.date_begin, e.date_end) === 'upcoming');
        filtered.sort((a, b) => (a.date_begin || '').localeCompare(b.date_begin || ''));
        setEvents(filtered);
      })
      .catch(() => { if (alive) setEvents([]); });
    return () => { alive = false; };
  }, []);

  return (
    <div>
      {/* ============== HERO (fondoLanding como background único) ============== */}
      <section
        className="landing-hero"
        style={{ backgroundImage: `url(${fondoLanding})` }}
      >
        <div className="landing-hero-overlay" />
        <div className="landing-hero-inner">
          <div className="landing-hero-content">
            <div className="eyebrow">Insignias digitales IDC</div>
            <h1>Tu actualización profesional, <br />respaldada por expertos.</h1>
            <p>
              Consulta, descarga y comparte tus constancias de los seminarios y eventos de IDC.
              Acredita tu dominio técnico y demuestra tu compromiso con la excelencia empresarial.
            </p>
            <div className="landing-hero-cta">
              <Link to={ctaHref} className="btn btn-primary btn-lg">
                {user ? 'Ver mis insignias' : 'Explora nuestros eventos'}
              </Link>
              {!user && <Link to="/login" className="btn btn-ghost btn-lg">Iniciar sesión</Link>}
              {user?.role === 'admin' && <Link to="/eventos" className="btn btn-ghost btn-lg">Panel admin</Link>}
            </div>
          </div>
        </div>
      </section>

      {/* ============== CARRUSEL DE EVENTOS PRÓXIMOS ============== */}
      {events !== null && (
        <section className="page" style={{ paddingTop: 24, paddingBottom: 24 }}>
          {events.length > 0 ? (
            <EventsCarousel events={events} />
          ) : (
            <div>
              <h2 className="section-title">Próximos eventos</h2>
              <p className="section-lead">
                No hay eventos próximos por el momento. Vuelve pronto para conocer los seminarios
                y talleres que tenemos programados.
              </p>
              <div className="empty" style={{ marginTop: 12 }}>
                Mientras tanto, puedes explorar nuestros{' '}
                <Link to="/explora" style={{ color: 'var(--idc-red)', fontWeight: 600 }}>
                  eventos recientes
                </Link>.
              </div>
            </div>
          )}
        </section>
      )}

      {/* ============== CÓMO FUNCIONA ============== */}
      <section className="page" style={{ paddingTop: 24 }}>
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

      {/* ============== NUESTROS PROGRAMAS (con insignias reales) ============== */}
      <section className="page" style={{ paddingTop: 48 }}>
        <h2 className="section-title">Nuestros programas</h2>
        <p className="section-lead">
          Capacitación práctica en las áreas que más impactan tu operación diaria.
          Cada insignia que obtienes queda en tu perfil como evidencia de tu especialización.
        </p>
        <div className="insignias-grid">
          {CAT_ORDER.map((key) => {
            const cat = CATEGORIES[key];
            const img = CAT_IMG[key];
            return (
              <article key={key} className="insignia-card">
                <div className="insignia-card-img">
                  <img src={img} alt={`Insignia IDC ${cat.label}`} />
                </div>
                <div className="insignia-card-label" style={{ color: cat.color }}>
                  <span className="insignia-card-eyebrow">IDC</span>
                  <strong>{cat.label}</strong>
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

function EventsCarousel({ events }) {
  const scrollerRef = useRef(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    function update() {
      setCanLeft(el.scrollLeft > 8);
      setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
    }
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [events.length]);

  function scrollBy(dir) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * (el.clientWidth * 0.8), behavior: 'smooth' });
  }

  return (
    <div className="events-carousel">
      <div className="events-carousel-head">
        <div>
          <h2 className="section-title" style={{ margin: 0 }}>Próximos eventos</h2>
          <p className="section-lead" style={{ margin: '4px 0 0' }}>
            Regístrate y recibe una insignia digital IDC al participar.
          </p>
        </div>
        <div className="events-carousel-nav">
          <button
            type="button"
            className="icon-btn"
            onClick={() => scrollBy(-1)}
            disabled={!canLeft}
            aria-label="Anterior"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => scrollBy(1)}
            disabled={!canRight}
            aria-label="Siguiente"
          >
            <ChevronRight size={18} />
          </button>
          <Link to="/explora" className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }}>
            Ver todos
          </Link>
        </div>
      </div>

      <div className="events-carousel-scroller" ref={scrollerRef}>
        {events.map((e) => (
          <Link key={e.id} to={`/explora/${e.id}`} className="events-carousel-card">
            <div className="events-carousel-card-head">
              <div>
                <div className="events-carousel-eyebrow">
                  {eventStatus(e.date_begin, e.date_end) === 'live' ? 'EN CURSO' : 'PRÓXIMO'}
                </div>
                <h3>{e.name}</h3>
              </div>
              {e.insigniaUrl && (
                <img src={e.insigniaUrl} alt="" className="events-carousel-badge" />
              )}
            </div>
            <div className="events-carousel-meta">
              <span><Calendar size={13} /> {formatLong(e.date_begin)}</span>
              {hoursBetween(e.date_begin, e.date_end) !== null && (
                <span><Clock size={13} /> {hoursBetween(e.date_begin, e.date_end)} horas</span>
              )}
              {e.isOnline
                ? <span><Monitor size={13} /> Online</span>
                : e.ubicacion && <span><MapPin size={13} /> {e.ubicacion}</span>}
            </div>
            <div className="events-carousel-card-foot">
              <span>Más información →</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
