import { useState } from 'react';
import { Copy, Check, Share2 } from 'lucide-react';
import { useUI } from './UIProvider.jsx';

// Iconos de redes como SVG inline (lucide-react 1.x no exporta Linkedin/Facebook).
const LinkedinIcon = (p) => (
  <svg width={p.size || 18} height={p.size || 18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.86-3.04-1.85 0-2.14 1.45-2.14 2.95v5.66H9.33V9h3.42v1.56h.05c.48-.9 1.64-1.86 3.37-1.86 3.6 0 4.27 2.37 4.27 5.45v6.3ZM5.34 7.43A2.06 2.06 0 1 1 5.34 3.3a2.06 2.06 0 0 1 0 4.13ZM7.12 20.45H3.56V9h3.56v11.45ZM22.23 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.22.79 24 1.77 24h20.46c.98 0 1.77-.78 1.77-1.73V1.73C24 .77 23.21 0 22.23 0Z"/>
  </svg>
);
const FacebookIcon = (p) => (
  <svg width={p.size || 18} height={p.size || 18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M22.675 0H1.325C.593 0 0 .593 0 1.326v21.348C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.464.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.326V1.326C24 .593 23.407 0 22.675 0z"/>
  </svg>
);
const TwitterIcon = (p) => (
  <svg width={p.size || 18} height={p.size || 18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
  </svg>
);
const InstagramIcon = (p) => (
  <svg width={p.size || 18} height={p.size || 18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2.16c3.2 0 3.58 0 4.85.07 1.17.05 1.8.25 2.23.42.56.22.96.48 1.38.9.42.42.68.82.9 1.38.17.42.37 1.06.42 2.22.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.42 2.22-.22.56-.48.96-.9 1.38a3.7 3.7 0 0 1-1.38.9c-.42.17-1.06.37-2.22.42-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.42a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.17-.42-.37-1.05-.42-2.22C2.17 15.58 2.16 15.2 2.16 12s0-3.58.07-4.85c.05-1.16.25-1.8.42-2.22.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.17 1.06-.37 2.23-.42C8.42 2.17 8.8 2.16 12 2.16M12 0C8.74 0 8.33.01 7.05.07 5.78.13 4.9.33 4.14.63a5.86 5.86 0 0 0-2.13 1.38A5.86 5.86 0 0 0 .63 4.14C.33 4.9.13 5.78.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.06 1.27.26 2.15.56 2.91a5.86 5.86 0 0 0 1.38 2.13c.66.65 1.33 1.06 2.13 1.38.76.3 1.64.5 2.91.56C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c1.27-.06 2.15-.26 2.91-.56a5.86 5.86 0 0 0 2.13-1.38 5.86 5.86 0 0 0 1.38-2.13c.3-.76.5-1.64.56-2.91.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.06-1.27-.26-2.15-.56-2.91a5.86 5.86 0 0 0-1.38-2.13A5.86 5.86 0 0 0 19.86.63C19.1.33 18.22.13 16.95.07 15.67.01 15.26 0 12 0zm0 5.84A6.16 6.16 0 1 0 12 18.16 6.16 6.16 0 0 0 12 5.84zm0 10.16A4 4 0 1 1 12 8a4 4 0 0 1 0 8zm6.4-11.85a1.44 1.44 0 1 0 0 2.88 1.44 1.44 0 0 0 0-2.88z"/>
  </svg>
);
const DownloadIcon = (p) => (
  <svg width={p.size || 16} height={p.size || 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
);

/**
 * Botonera de compartir. Admite dos variantes:
 *   <SocialShare badge={b} />          → mostrarse completa en el detalle
 *   <SocialShare badge={b} compact />  → botón único "Compartir" que abre popover
 *
 * Los links vienen de `badge.share` (backend). El PNG (badge.pngUrl) es lo que
 * el usuario puede descargar o pegar en apps que no tienen auto-preview.
 */
export default function SocialShare({ badge, compact = false }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const { toast } = useUI();

  if (!badge?.share) return null;
  const s = badge.share;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(badge.pngUrl || badge.urlPublica);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast('Enlace copiado', { type: 'success' });
    } catch (_) {
      toast('No pude copiar el enlace', { type: 'error' });
    }
  }

  async function nativeShare() {
    if (!navigator.share) {
      setOpen(true);
      return;
    }
    try {
      await navigator.share({
        title: `Constancia IDC — ${badge.evento}`,
        text: `Obtuve mi constancia de "${badge.evento}" con IDC Online.`,
        url: badge.pngUrl || badge.urlPublica,
      });
    } catch (_) { /* usuario canceló */ }
  }

  if (compact) {
    return (
      <>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); nativeShare(); }}
          title="Compartir insignia"
        >
          <Share2 size={14} /> Compartir
        </button>
        {open && (
          <SharePopover
            badge={badge}
            onClose={() => setOpen(false)}
            onCopy={copyLink}
            copied={copied}
          />
        )}
      </>
    );
  }

  return (
    <div className="share-bar">
      <a className="share-btn linkedin" href={s.linkedinCert} target="_blank" rel="noreferrer" title="Agregar como certificación en LinkedIn">
        <LinkedinIcon size={18} /> <span>Agregar a LinkedIn</span>
      </a>
      <a className="share-btn linkedin-outline" href={s.linkedinShare} target="_blank" rel="noreferrer" title="Publicar en LinkedIn">
        <LinkedinIcon size={18} /> <span>Publicar</span>
      </a>
      <a className="share-btn facebook" href={s.facebook} target="_blank" rel="noreferrer" title="Compartir en Facebook">
        <FacebookIcon size={18} /> <span>Facebook</span>
      </a>
      <a className="share-btn twitter" href={s.twitter} target="_blank" rel="noreferrer" title="Compartir en X (antes Twitter)">
        <TwitterIcon size={18} /> <span>X</span>
      </a>
      <a className="share-btn whatsapp" href={s.whatsapp} target="_blank" rel="noreferrer" title="Enviar por WhatsApp">
        <WhatsAppIcon /> <span>WhatsApp</span>
      </a>
      <a className="share-btn instagram" href={badge.pngUrl} target="_blank" rel="noreferrer" download title="Descarga la imagen para publicarla en Instagram o historias">
        <InstagramIcon size={18} /> <span>Imagen para IG</span>
      </a>
      <button type="button" className="share-btn copy" onClick={copyLink} title="Copiar enlace a la imagen">
        {copied ? <Check size={18} /> : <Copy size={18} />}
        <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
      </button>
    </div>
  );
}

function SharePopover({ badge, onClose, onCopy, copied }) {
  const s = badge.share;
  return (
    <div className="ui-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ui-modal share-modal" role="dialog" aria-modal="true">
        <div className="ui-modal-icon"><Share2 size={22} /></div>
        <h3 className="ui-modal-title">Compartir insignia</h3>
        <p className="ui-modal-message">
          Elige dónde publicar tu constancia de <strong>{badge.evento}</strong>.
        </p>
        <div className="share-grid">
          <a className="share-tile linkedin" href={s.linkedinCert} target="_blank" rel="noreferrer">
            <LinkedinIcon size={22} />
            <span>Agregar a LinkedIn</span>
          </a>
          <a className="share-tile facebook" href={s.facebook} target="_blank" rel="noreferrer">
            <FacebookIcon size={22} />
            <span>Facebook</span>
          </a>
          <a className="share-tile twitter" href={s.twitter} target="_blank" rel="noreferrer">
            <TwitterIcon size={22} />
            <span>X</span>
          </a>
          <a className="share-tile whatsapp" href={s.whatsapp} target="_blank" rel="noreferrer">
            <WhatsAppIcon />
            <span>WhatsApp</span>
          </a>
          <a className="share-tile instagram" href={badge.pngUrl} target="_blank" rel="noreferrer" download>
            <InstagramIcon size={22} />
            <span>Descargar imagen</span>
          </a>
          <button type="button" className="share-tile copy" onClick={onCopy}>
            {copied ? <Check size={22} /> : <Copy size={22} />}
            <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
          </button>
        </div>
        <div className="ui-modal-actions" style={{ marginTop: 14 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

// WhatsApp no está en lucide; glyph oficial como SVG inline.
function WhatsAppIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19.11 4.86A9.92 9.92 0 0 0 12.05 2a9.94 9.94 0 0 0-8.6 14.9L2 22l5.26-1.38a9.93 9.93 0 0 0 4.79 1.22h.01a9.94 9.94 0 0 0 7.05-16.98Zm-7.06 15.27h-.01a8.25 8.25 0 0 1-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.25 8.25 0 1 1 15.3-4.37 8.19 8.19 0 0 1-8.3 8.23Zm4.52-6.17c-.25-.12-1.47-.72-1.7-.8-.23-.09-.4-.12-.56.12s-.64.8-.78.97c-.14.17-.29.18-.54.06a6.77 6.77 0 0 1-2-1.24 7.47 7.47 0 0 1-1.38-1.72c-.14-.25-.02-.38.1-.5.11-.11.25-.29.37-.43.13-.14.17-.25.26-.42.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.42h-.48a.9.9 0 0 0-.66.3c-.23.25-.86.85-.86 2.06s.88 2.4 1 2.57c.12.17 1.74 2.66 4.22 3.73.59.25 1.05.4 1.4.52.59.19 1.12.16 1.55.1.47-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.07-.11-.23-.17-.48-.29Z"/>
    </svg>
  );
}
