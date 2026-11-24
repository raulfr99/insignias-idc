import { Link } from 'react-router-dom';
import { CATEGORIES } from '../utils/category.js';

const CAT_ORDER = ['fiscal', 'seguridad', 'comercio', 'juridico', 'finanzas', 'laboral'];

export default function Landing() {
  return (
    <div className="page">
      <section className="hero">
        <div>
          <span className="spark">✦</span>
          <h1>Tu actualizacion profesional, respaldada por expertos.</h1>
          <p>
            Consulta, descarga y comparte las <strong>Insignias Digitales IDC</strong> de tus
            seminarios y eventos. Acredita tu dominio tecnico y demuestra tu compromiso con la
            excelencia empresarial en cada etapa de tu carrera.
          </p>
          <div className="accent" />
        </div>
        <div className="hero-art">
          <div className="big-word">
            INSIGNIAS<br />DIGITALES<br />IDC
          </div>
        </div>
      </section>

      <section>
        <h2 className="section-title">Mas que un certificado: un sello de especializacion y acompanamiento</h2>
        <p className="section-lead">
          Obtener una <strong>insignia IDC</strong> valida que cuentas con las herramientas practicas para tomar
          decisiones estrategicas. Al capacitarte en nuestros seminarios y eventos, accedes a un
          ecosistema de conocimiento disenado para blindar tu operacion diaria.
        </p>

        <h3 style={{ marginTop: 32, marginBottom: 16, fontSize: 18 }}>
          Nuestros programas de capacitacion cubren las areas clave
        </h3>
        <div className="cat-grid">
          {CAT_ORDER.map((key) => {
            const cat = CATEGORIES[key];
            return (
              <div key={key} className="cat-chip">
                <div className="cat-ring">
                  <div className="circle" style={{ background: cat.color }}>
                    <span style={{ fontSize: 18 }}>▼</span>
                  </div>
                </div>
                <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 1 }}>
                  IDC {cat.label}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="cta-block">
        <div className="cta-art">+</div>
        <div>
          <h2>¿Listo para sumar tu siguiente insignia?</h2>
          <p>
            El entorno normativo y financiero cambia todos los dias. Mantente a la vanguardia y sigue
            construyendo tu ruta de especializacion con nuestros proximos seminarios.
          </p>
          <Link to="/mis-insignias" className="cta-btn">Consultar mis insignias</Link>
          <Link to="/eventos" className="cta-btn" style={{ background: '#1C1C1C', marginLeft: 10 }}>
            Ver eventos
          </Link>
        </div>
      </section>
    </div>
  );
}
