// Links para compartir en redes. Los usan el correo (renderMail.js) y la API
// del historial del usuario (/api/me/badges). Mantén la URL de IDC en LinkedIn,
// así se puede cambiar en un solo lugar.
const enc = encodeURIComponent;

export function buildShareLinks({ evento, folio, urlPublica, pngUrl, year, month }) {
  const text = `Obtuve mi constancia de "${evento}" con IDC Online. Folio ${folio}`;
  return {
    linkedinCert: `https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=${enc(evento)}&organizationName=${enc('IDC Online')}&issueYear=${year}&issueMonth=${month}&certUrl=${enc(urlPublica)}&certId=${enc(folio)}`,
    linkedinShare: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(urlPublica)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(urlPublica)}`,
    twitter: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(urlPublica)}`,
    whatsapp: `https://wa.me/?text=${enc(text + ' ' + urlPublica)}`,
    instagramPng: pngUrl,
  };
}
