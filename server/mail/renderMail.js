// Prepara los campos (html, text, attachments) para un envío con nodemailer.
// Si APP_URL es localhost, las imágenes van como cid inline; si es público,
// van por URL para que Gmail/Outlook las descarguen.
import { readFile } from 'fs/promises';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import Handlebars from 'handlebars';
import { buildShareLinks } from '../share/links.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = resolve(__dirname, 'templates/constancia.hbs');
const LOGO_PATH = resolve(__dirname, '../constancias/assets/logo-idc.png');

let compiled;
async function tpl() {
  if (!compiled) compiled = Handlebars.compile(await readFile(TEMPLATE_PATH, 'utf8'));
  return compiled;
}

function slug(s) {
  return (s || '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60);
}

function isLocalhostUrl(u) {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u || '');
}

function shareLinks({ evento, folio, urlPublica, pngUrl, fecha }) {
  const year = fecha?.year || new Date().getFullYear();
  const month = fecha?.month || (new Date().getMonth() + 1);
  return buildShareLinks({ evento, folio, urlPublica, pngUrl, year, month });
}

/**
 * @param {Object} p
 * @param {string} p.nombre
 * @param {string} p.evento
 * @param {string} p.tipoEvento
 * @param {string} p.fechaLarga
 * @param {{year:number,month:number}} p.fecha
 * @param {string} p.folio
 * @param {string} p.authLink
 * @param {string} p.urlPublica
 * @param {string} p.pngUrl                URL del PNG (storage)
 * @param {Buffer} p.pdfBuffer
 * @param {Buffer} p.pngBuffer
 * @param {string} p.fromEmail
 */
export async function renderCorreoConstancia(p) {
  const t = await tpl();
  const urlLocalhost = isLocalhostUrl(process.env.APP_URL);

  const attachments = [];
  let logoSrc, constanciaSrc;

  if (urlLocalhost) {
    const logoBuf = await readFile(LOGO_PATH);
    attachments.push({
      filename: 'logo-idc.png', content: logoBuf,
      cid: 'logo-idc@idc', contentType: 'image/png', contentDisposition: 'inline',
    });
    attachments.push({
      filename: `constancia-${p.folio}.png`, content: p.pngBuffer,
      cid: 'constancia@idc', contentType: 'image/png', contentDisposition: 'inline',
    });
    logoSrc = 'cid:logo-idc@idc';
    constanciaSrc = 'cid:constancia@idc';
  } else {
    logoSrc = `${(process.env.APP_URL || '').replace(/\/+$/, '')}/api/files/assets/logo-idc.png`;
    constanciaSrc = p.pngUrl;
  }

  attachments.push({
    filename: `Constancia-${slug(p.evento)}-${p.folio}.pdf`,
    content: p.pdfBuffer,
    contentType: 'application/pdf',
  });

  const share = shareLinks({
    evento: p.evento, folio: p.folio, urlPublica: p.urlPublica,
    pngUrl: p.pngUrl, fecha: p.fecha,
  });

  const html = t({
    nombre: p.nombre,
    evento: p.evento,
    tipoEvento: p.tipoEvento,
    fecha: p.fechaLarga,
    folio: p.folio,
    authLink: p.authLink,
    isActivation: !!p.isActivation,
    ctaText: p.isActivation ? 'Crear contraseña y ver mis insignias' : 'Iniciar sesión y ver mis insignias',
    ctaIntro: p.isActivation
      ? 'Crea una contraseña rápida para ver tu historial de constancias y compartir tus insignias cuando quieras:'
      : 'Inicia sesión en tu cuenta de IDC para ver tu historial de constancias y compartir tus insignias:',
    urlPublica: p.urlPublica,
    fromEmail: p.fromEmail,
    logoSrc,
    constanciaSrc,
    share,
  });

  const text = [
    `Hola, ${p.nombre}:`,
    '',
    `Gracias por participar en el ${p.tipoEvento} "${p.evento}" el ${p.fechaLarga}.`,
    'Ya puedes descargar tu constancia y compartir tu insignia.',
    '',
    p.isActivation
      ? `Crea una contraseña para ver tu historial: ${p.authLink}`
      : `Inicia sesión para ver tu historial: ${p.authLink}`,
    `Verificar autenticidad (folio ${p.folio}): ${p.urlPublica}`,
    '',
    'Compartir:',
    `- LinkedIn (agregar a perfil): ${share.linkedinCert}`,
    `- LinkedIn (publicar): ${share.linkedinShare}`,
    `- Facebook: ${share.facebook}`,
    `- X: ${share.twitter}`,
    `- WhatsApp: ${share.whatsapp}`,
    `- Imagen para Instagram: ${share.instagramPng}`,
    '',
    `Soporte: ${p.fromEmail}`,
  ].join('\n');

  return {
    html, text, attachments,
    subject: `Tu constancia de "${p.evento}" ya está disponible`,
  };
}

export { slug };
