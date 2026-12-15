import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Mail, Share2, Calendar, Clock, Monitor, MapPin, ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import { CATEGORIES, detectCategory } from '../utils/category.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { fetchPublicEvents } from '../api.js';
import { formatLong, eventStatus, hoursBetween } from '../utils/date.js';

import fondoLanding from '../assets/fondoLanding.png';
import insigniaFiscal from '../assets/Insignias-fiscal.png';
import insigniaSS from '../assets/Insignias-ss.png';
import insigniaCE from '../assets/Insignias-ce.png';
import insigniaJE from '../assets/Insignias-je.png';
import insigniaPractica from '../assets/Insignia-practica.png';
import insigniaLaboral from '../assets/Insignias-laboral.png';

const CAT_ORDER = ['fiscal', 'seguridad', 'comercio', 'juridico', 'finanzas', 'laboral'];
const CAT_IMG = {
  fiscal: insigniaFiscal,
  seguridad: insigniaSS,
  comercio: insigniaCE,
  juridico: insigniaJE,
  finanzas: insigniaPractica,
  laboral: insigniaLaboral,
};

// Cache en memoria del resultado filtered+sorted. Lo usa el primer render
// post-login para evitar la sensación de "página pegada" mientras Lambda
// hace cold-start: pintamos de inmediato los slides cacheados y en paralelo
// refrescamos (SWR: stale-while-revalidate).
const CACHE_KEY = 'idc.public-events.v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

function readCachedEvents() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (!Array.isArray(data) || Date.now() - ts > CACHE_TTL_MS) return null;
    return data;
  } catch (_) { return null; }
}
function writeCachedEvents(data) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch (_) { /* quota, modo privado, etc. */ }
}

export default function Landing() {
  const { user } = useAuth();
  // Semilla: cache si existe → primera pintura es instantánea.
  const [events, setEvents] = useState(() => readCachedEvents());

  useEffect(() => {
    let alive = true;
    fetchPublicEvents()
      .then((list) => {
        if (!alive) return;
        const filtered = list.filter((e) => eventStatus(e.date_begin, e.date_end) === 'upcoming');
        filtered.sort((a, b) => (a.date_begin || '').localeCompare(b.date_begin || ''));
        setEvents(filtered);
        writeCachedEvents(filtered);
      })
      .catch(() => { if (alive && events == null) setEvents([]); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      {/* ============== HERO CARRUSEL ============== */}
      <HeroCarousel events={events} user={user} />

      {/* ============== CÓMO FUNCIONA ============== */}
      <section className="page" style={{ paddingTop: 48 }}>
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

      {/* ============== NUESTROS PROGRAMAS ============== */}
      <section className="page" style={{ paddingTop: 48 }}>
        <h2 className="section-title">Nuestros programas</h2>
        <p className="section-lead">
          Capacitación práctica en las áreas que más impactan tu operación diaria.
          Cada insisgnia que obtienes fortalece tu perfil profesional y lleva tu especialización a otro nivel.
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
          <div className="footer-col footer-brand">
            <img src="/logo-idc.png" alt="IDC" className="footer-logo" />
            <p className="footer-tag">
              Insignias digitales de IDC Asesor Fiscal, Jurídico y Laboral.
              Capacitación práctica certificada.
            </p>
          </div>

          <div className="footer-col">
            <h4>Plataforma</h4>
            <Link to="/explora">Eventos próximos</Link>
            <Link to="/login">Iniciar sesión</Link>
          </div>

          <div className="footer-col">
            <h4>IDC</h4>
            <a href="https://idconline.mx" target="_blank" rel="noreferrer">idconline.mx</a>
            <a href="https://idconline.mx/aviso-de-privacidad" target="_blank" rel="noreferrer">
              Aviso de privacidad
            </a>
          </div>

          <div className="footer-col">
            <h4>Contacto</h4>
            <a href="mailto:soporte@idconline.mx">soporte@idconline.mx</a>
          </div>
        </div>
        <div className="landing-footer-bottom">
          <span>© {new Date().getFullYear()} IDC Asesores. Todos los derechos reservados.</span>
        </div>
      </footer>
    </div>
  );
}

/* --------------------------------------------------------
   HeroCarousel: slider con imágenes alusivas al evento.
   Si el evento tiene carouselUrl, úsalo como background.
   Si no, genera un slide con la insignia sobre el color de
   la categoría (fallback elegante, nunca "vacío").
-------------------------------------------------------- */
function HeroCarousel({ events, user }) {
  const [index, setIndex] = useState(0);
  const timerRef = useRef(null);
  const AUTO_MS = 6000;

  // Normalizamos: si no hay events (null = cargando), mostramos un slide estático.
  // Si events === [], mostramos un slide con la imagen default general.
  const slides = buildSlides(events);
  const n = slides.length;

  // Auto-rotate
  useEffect(() => {
    if (n <= 1) return;
    timerRef.current = setInterval(() => setIndex((i) => (i + 1) % n), AUTO_MS);
    return () => clearInterval(timerRef.current);
  }, [n, index]);

  // Reset auto-rotate cuando usuario navega manualmente
  function go(i) {
    clearInterval(timerRef.current);
    setIndex((i + n) % n);
  }

  const current = slides[index] || slides[0];

  return (
    <section className="hero-carousel" aria-label="Eventos próximos">
      {slides.map((s, i) => (
        <HeroSlide key={s.key} slide={s} active={i === index} />
      ))}

      {/* Contenido fijo encima: texto principal + CTA del slide actual.
          key={current.key} fuerza re-mount en cada slide → re-dispara las
          animaciones CSS de entrada (fade+slide) definidas en styles.css. */}
      <div className="hero-carousel-overlay">
        <div className="hero-carousel-inner">
          <div key={current.key} className="hero-carousel-content">
            <div className="eyebrow">{current.eyebrow}</div>
            <h1>{current.title}</h1>
            {current.subtitle && <p>{current.subtitle}</p>}
            {current.meta && current.meta.length > 0 && (
              <div className="hero-carousel-meta">
                {current.meta.map((m, i) => (
                  <span key={i} className="hero-meta-item">
                    <MetaIcon kind={m.icon} />
                    <span>{m.text}</span>
                  </span>
                ))}
              </div>
            )}
            <div className="hero-carousel-cta">
              {current.ctaHref && (
                <Link to={current.ctaHref} className="btn btn-primary btn-lg">
                  {current.ctaLabel} <ArrowRight size={18} />
                </Link>
              )}
              {user?.role === 'admin' && (
                <Link to="/eventos" className="btn btn-ghost btn-lg hero-admin-btn">Panel admin</Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {n > 1 && (
        <>
          <button
            type="button"
            className="hero-carousel-arrow prev"
            onClick={() => go(index - 1)}
            aria-label="Anterior"
          >
            <ChevronLeft size={26} />
          </button>
          <button
            type="button"
            className="hero-carousel-arrow next"
            onClick={() => go(index + 1)}
            aria-label="Siguiente"
          >
            <ChevronRight size={26} />
          </button>
          <div className="hero-carousel-dots" role="tablist">
            {slides.map((_, i) => (
              <button
                key={i}
                className={'dot' + (i === index ? ' is-active' : '')}
                onClick={() => go(i)}
                aria-label={`Ir al slide ${i + 1}`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function MetaIcon({ kind }) {
  const Icon = { calendar: Calendar, clock: Clock, monitor: Monitor, map: MapPin }[kind] || Calendar;
  return <Icon size={16} strokeWidth={2.2} />;
}

function HeroSlide({ slide, active }) {
  // Si hay carouselUrl, úsalo como background completo.
  // Si no, construimos un slide con la insignia + color de categoría.
  const bgStyle = slide.imageUrl
    ? { backgroundImage: `url(${slide.imageUrl})` }
    : {
      background: `linear-gradient(135deg, ${slide.color}dd, ${slide.color}99 70%, ${slide.color}66)`,
    };

  // En slides de evento siempre mostramos la insignia (o su placeholder)
  // con un caption claro: "Recibirás esta insignia" vs "Recibirás una insignia".
  const showBadge = slide.isEvent;
  const badgeSrc = slide.insigniaUrl || slide.insigniaFallback;
  const badgeHasReal = !!slide.insigniaUrl;

  return (
    <div className={'hero-slide' + (active ? ' is-active' : '')} aria-hidden={!active} style={bgStyle}>
      {/* Overlay oscuro para legibilidad del texto */}
      <div className="hero-slide-overlay" />

      {showBadge && badgeSrc && (
        <div className={'hero-slide-badge' + (badgeHasReal ? '' : ' is-generic')} aria-hidden="true">
          <div className="hero-slide-badge-img">
            <img src={badgeSrc} alt="" />
          </div>
          <div className="hero-slide-badge-caption">
            {badgeHasReal ? 'Recibirás esta insignia' : 'Recibirás una insignia'}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Construye la lista de slides para el carrusel. Primer slide: bienvenida.
 * Después: un slide por cada evento próximo (hasta 5).
 */
function buildSlides(events) {
  // Slide de bienvenida siempre
  const welcome = {
    key: 'welcome',
    eyebrow: 'Insignias digitales IDC',
    title: 'Tu actualización profesional, respaldada por expertos.',
    subtitle: 'Consulta, descarga y comparte tus constancias de los seminarios y eventos de IDC. Acredita tu dominio técnico con insignias digitales reconocidas.',
    imageUrl: fondoLanding,
    insigniaUrl: null,
    color: '#C21532',
    ctaHref: '/explora',
    ctaLabel: 'Explora nuestros eventos',
  };

  if (!events || events.length === 0) return [welcome];

  const eventSlides = events.slice(0, 5).map((e) => {
    const cat = detectCategory({ name: e.name });
    // Si el evento no tiene insignia cargada todavía, usamos la imagen de la
    // categoría detectada como placeholder visual (sigue siendo "una insignia").
    const fallback = CAT_IMG[cat.key] || insigniaFiscal;
    return {
      key: `ev-${e.id}`,
      eyebrow: `Próximo evento`,
      title: e.name,
      subtitle: null,
      meta: eventMeta(e),
      imageUrl: e.carouselUrl || null,
      insigniaUrl: e.insigniaUrl || null,
      insigniaFallback: fallback,
      isEvent: true,
      color: cat.color,
      ctaHref: `/explora/${e.id}`,
      ctaLabel: 'Más información',
    };
  });

  return [welcome, ...eventSlides];
}

function eventSubtitle(e) {
  // devuelve null: el subtítulo rico con iconos se renderiza desde slide.meta
  return null;
}

function eventMeta(e) {
  const meta = [];
  meta.push({ icon: 'calendar', text: formatLong(e.date_begin) });
  const h = hoursBetween(e.date_begin, e.date_end);
  if (h !== null) meta.push({ icon: 'clock', text: `${h} horas` });
  meta.push({
    icon: e.isOnline ? 'monitor' : 'map',
    text: e.isOnline ? 'En línea' : (e.ubicacion || 'Presencial'),
  });
  return meta;
}
