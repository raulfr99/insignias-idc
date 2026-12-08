// Correos de activación y restablecimiento. Mismo look del correo de constancias:
// tablas, estilos en línea, 600px, logo inline si APP_URL es localhost.
import { readFile } from 'fs/promises';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { getTransport, getFrom, wrapForTestMode, isSesSandboxError } from './transport.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = resolve(__dirname, '../constancias/assets/logo-idc.png');

function isLocalhostUrl(u) { return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u || ''); }

function layout({ title, intro, buttonText, url, vigencia, logoSrc, fromEmail }) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#f3f3f3;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f3f3;">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr><td align="center" style="padding:28px 24px 8px 24px;">
        <img src="${logoSrc}" alt="IDC" width="140" style="display:block;border:0;outline:none;max-width:140px;height:auto;">
      </td></tr>
      <tr><td style="padding:20px 32px 0 32px;font-size:20px;font-weight:600;color:#1c1c1c;">${title}</td></tr>
      <tr><td style="padding:14px 32px 0 32px;font-size:15px;line-height:1.55;color:#333333;">${intro}</td></tr>
      <tr><td align="center" style="padding:24px 32px 0 32px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr><td align="center" bgcolor="#C21532" style="border-radius:6px;">
            <a href="${url}" style="display:inline-block;padding:12px 28px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;font-family:Arial,Helvetica,sans-serif;">${buttonText}</a>
          </td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:16px 32px 0 32px;font-size:13px;color:#6b6b6b;">O copia este enlace en tu navegador:<br><a href="${url}" style="color:#6b6b6b;word-break:break-all;">${url}</a></td></tr>
      <tr><td style="padding:16px 32px 0 32px;font-size:12px;color:#6b6b6b;">Este enlace es válido por ${vigencia}. Si no lo solicitaste, puedes ignorar este correo.</td></tr>
      <tr><td style="padding:24px 32px 24px 32px;border-top:1px solid #eeeeee;font-size:12px;color:#6b6b6b;">Soporte: <a href="mailto:${fromEmail}" style="color:#6b6b6b;">${fromEmail}</a></td></tr>
    </table>
  </td></tr>
</table></body></html>`;
}

async function buildMail({ to, subject, title, intro, buttonText, url, vigencia }) {
  const urlLocalhost = isLocalhostUrl(process.env.APP_URL);
  const attachments = [];
  let logoSrc;
  if (urlLocalhost) {
    const logoBuf = await readFile(LOGO_PATH);
    attachments.push({ filename: 'logo-idc.png', content: logoBuf, cid: 'logo-idc@idc', contentType: 'image/png', contentDisposition: 'inline' });
    logoSrc = 'cid:logo-idc@idc';
  } else {
    logoSrc = `${(process.env.APP_URL || '').replace(/\/+$/, '')}/api/files/assets/logo-idc.png`;
  }
  const fromEmail = process.env.FROM_EMAIL;
  const html = layout({ title, intro, buttonText, url, vigencia, logoSrc, fromEmail });
  const text = [title, '', intro.replace(/<[^>]+>/g, ''), '', buttonText + ': ' + url, '', `Vigencia: ${vigencia}`, '', `Soporte: ${fromEmail}`].join('\n');
  const wrapped = wrapForTestMode({ to, subject });
  return { attachments, html, text, wrapped };
}

export async function sendActivationMail({ to, nombre, url }) {
  const m = await buildMail({
    to,
    subject: 'Crea tu contraseña para IDC',
    title: 'Activa tu cuenta',
    intro: `Hola${nombre ? ', ' + nombre : ''}: acabas de recibir una constancia en IDC. Crea una contraseña para ver tu historial y descargar tus PDFs cuando quieras.`,
    buttonText: 'Crear mi contraseña',
    url,
    vigencia: '7 días',
  });
  try {
    await getTransport().sendMail({ from: getFrom(), to: m.wrapped.to, subject: m.wrapped.subject, html: m.html, text: m.text, attachments: m.attachments });
    return { ok: true, to: m.wrapped.to };
  } catch (err) {
    const msg = isSesSandboxError(err) ? `SES sandbox: ${err.message}` : err.message;
    const e = new Error(msg); e.code = 'MAIL_FAILED'; throw e;
  }
}

export async function sendInterestMail({ event, contacto, sessionUser }) {
  const to = process.env.INTEREST_TO || process.env.FROM_EMAIL;
  if (!to) throw new Error('INTEREST_TO / FROM_EMAIL no configurados');

  const urlLocalhost = isLocalhostUrl(process.env.APP_URL);
  const attachments = [];
  let logoSrc;
  if (urlLocalhost) {
    const logoBuf = await readFile(LOGO_PATH);
    attachments.push({ filename: 'logo-idc.png', content: logoBuf, cid: 'logo-idc@idc', contentType: 'image/png', contentDisposition: 'inline' });
    logoSrc = 'cid:logo-idc@idc';
  } else {
    logoSrc = `${(process.env.APP_URL || '').replace(/\/+$/, '')}/api/files/assets/logo-idc.png`;
  }
  const fromEmail = process.env.FROM_EMAIL;

  const fechaStr = event.fecha ? new Date(event.fecha.replace(' ', 'T') + 'Z').toLocaleString('es-MX', {
    timeZone: 'America/Mexico_City', dateStyle: 'full', timeStyle: 'short',
  }) : '—';

  const escape = (s) => String(s || '').replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f3f3f3;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c;">
<table role="presentation" width="100%"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="600" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;">
    <tr><td align="center" style="padding:28px 24px 8px;">
      <img src="${logoSrc}" alt="IDC" width="140" style="display:block;border:0;max-width:140px;height:auto;">
    </td></tr>
    <tr><td style="padding:20px 32px 0;font-size:20px;font-weight:600;">Nueva solicitud de información</td></tr>
    <tr><td style="padding:14px 32px 0;font-size:15px;line-height:1.55;color:#333333;">
      Un contacto está interesado en el siguiente evento:
    </td></tr>

    <tr><td style="padding:16px 32px 0;">
      <div style="background:#FBE7EB;border-left:4px solid #C21532;padding:14px 16px;border-radius:6px;">
        <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#6b6b6b;">${escape(event.tipo || 'Evento')}</div>
        <div style="font-size:17px;font-weight:700;margin:4px 0;">${escape(event.name)}</div>
        <div style="font-size:13px;color:#6b6b6b;">${escape(fechaStr)}</div>
        <div style="font-size:12px;color:#6b6b6b;margin-top:6px;">ID Odoo: ${event.id}</div>
      </div>
    </td></tr>

    <tr><td style="padding:20px 32px 0;">
      <h3 style="margin:0 0 10px;font-size:14px;letter-spacing:1px;text-transform:uppercase;color:#6b6b6b;">Datos del contacto</h3>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        <tr><td style="padding:6px 0;color:#6b6b6b;font-size:13px;width:110px;">Nombre</td><td style="padding:6px 0;font-weight:600;">${escape(contacto.nombre)}</td></tr>
        <tr><td style="padding:6px 0;color:#6b6b6b;font-size:13px;">Correo</td><td style="padding:6px 0;"><a href="mailto:${escape(contacto.email)}" style="color:#C21532;text-decoration:none;">${escape(contacto.email)}</a></td></tr>
        ${contacto.telefono ? `<tr><td style="padding:6px 0;color:#6b6b6b;font-size:13px;">Teléfono</td><td style="padding:6px 0;"><a href="tel:${escape(contacto.telefono)}" style="color:#1c1c1c;text-decoration:none;">${escape(contacto.telefono)}</a></td></tr>` : ''}
        ${sessionUser ? `<tr><td style="padding:6px 0;color:#6b6b6b;font-size:13px;">Cuenta IDC</td><td style="padding:6px 0;color:#6b6b6b;">${escape(sessionUser)}</td></tr>` : ''}
      </table>
    </td></tr>

    ${contacto.mensaje ? `
    <tr><td style="padding:16px 32px 0;">
      <h3 style="margin:0 0 10px;font-size:14px;letter-spacing:1px;text-transform:uppercase;color:#6b6b6b;">Mensaje</h3>
      <div style="padding:12px 14px;background:#fafafa;border:1px solid #eeeeee;border-radius:6px;font-size:14px;line-height:1.5;white-space:pre-wrap;">${escape(contacto.mensaje)}</div>
    </td></tr>` : ''}

    <tr><td style="padding:22px 32px 24px;border-top:1px solid #eeeeee;margin-top:20px;font-size:12px;color:#6b6b6b;">
      Responde directamente a este correo o contacta al cliente en su correo/teléfono.
    </td></tr>
  </table>
</td></tr></table></body></html>`;

  const text = [
    `Nueva solicitud de información`,
    ``,
    `Evento: ${event.name} (id ${event.id})`,
    `Fecha: ${fechaStr}`,
    ``,
    `Contacto:`,
    `  Nombre: ${contacto.nombre}`,
    `  Correo: ${contacto.email}`,
    contacto.telefono ? `  Teléfono: ${contacto.telefono}` : null,
    sessionUser ? `  Cuenta IDC: ${sessionUser}` : null,
    ``,
    contacto.mensaje ? `Mensaje:\n${contacto.mensaje}` : null,
    ``,
    `Responde a ${contacto.email}`,
  ].filter(Boolean).join('\n');

  const subject = `Interés en "${event.name}" — ${contacto.nombre}`;
  const wrapped = wrapForTestMode({ to, subject });

  try {
    await getTransport().sendMail({
      from: getFrom(), to: wrapped.to, subject: wrapped.subject,
      html, text, attachments,
      replyTo: contacto.email,
    });
    return { ok: true };
  } catch (err) {
    const msg = isSesSandboxError(err) ? `SES sandbox: ${err.message}` : err.message;
    const e = new Error(msg); e.code = 'MAIL_FAILED'; throw e;
  }
}

export async function sendClaimsPendingMail({ to, items }) {
  const urlLocalhost = isLocalhostUrl(process.env.APP_URL);
  const attachments = [];
  let logoSrc;
  if (urlLocalhost) {
    const logoBuf = await readFile(LOGO_PATH);
    attachments.push({ filename: 'logo-idc.png', content: logoBuf, cid: 'logo-idc@idc', contentType: 'image/png', contentDisposition: 'inline' });
    logoSrc = 'cid:logo-idc@idc';
  } else {
    logoSrc = `${(process.env.APP_URL || '').replace(/\/+$/, '')}/api/files/assets/logo-idc.png`;
  }
  const fromEmail = process.env.FROM_EMAIL;
  const rows = items.map((it) => (
    `<tr><td style="padding:12px 0;border-bottom:1px solid #eeeeee;">
      <div style="font-size:11px;color:#6b6b6b;text-transform:uppercase;letter-spacing:1px;">${it.nombre || ''}</div>
      <div style="font-size:15px;font-weight:600;color:#1c1c1c;margin:2px 0 4px;">${it.evento}</div>
      <div style="font-size:12px;color:#6b6b6b;margin-bottom:8px;">Folio ${it.folio}</div>
      <a href="${it.url}" style="display:inline-block;padding:8px 18px;background:#C21532;color:#ffffff;border-radius:6px;text-decoration:none;font-size:13px;font-weight:600;">Reclamar</a>
    </td></tr>`
  )).join('');
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f3f3f3;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c;">
<table role="presentation" width="100%"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="600" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;">
    <tr><td align="center" style="padding:28px 24px 8px;">
      <img src="${logoSrc}" alt="IDC" width="140" style="display:block;border:0;max-width:140px;height:auto;">
    </td></tr>
    <tr><td style="padding:20px 32px 0;font-size:20px;font-weight:600;">Tus constancias pendientes</td></tr>
    <tr><td style="padding:14px 32px 0;font-size:15px;line-height:1.55;color:#333333;">
      Encontramos ${items.length} constancia(s) emitida(s) para este correo. Haz clic en "Reclamar" para guardar cada una en tu cuenta y poder descargarlas o compartirlas cuando quieras.
    </td></tr>
    <tr><td style="padding:16px 32px 0;"><table role="presentation" width="100%">${rows}</table></td></tr>
    <tr><td style="padding:16px 32px 24px;border-top:1px solid #eeeeee;font-size:12px;color:#6b6b6b;">Soporte: <a href="mailto:${fromEmail}" style="color:#6b6b6b;">${fromEmail}</a></td></tr>
  </table>
</td></tr></table></body></html>`;
  const text = [
    `Encontramos ${items.length} constancia(s) pendientes:`,
    '',
    ...items.map((it) => `- ${it.evento} (folio ${it.folio}, para ${it.nombre || 'destinatario'}): ${it.url}`),
    '',
    `Soporte: ${fromEmail}`,
  ].join('\n');
  const wrapped = wrapForTestMode({ to, subject: `Tus constancias pendientes de IDC (${items.length})` });
  try {
    await getTransport().sendMail({
      from: getFrom(), to: wrapped.to, subject: wrapped.subject,
      html, text, attachments,
    });
    return { ok: true };
  } catch (err) {
    const msg = isSesSandboxError(err) ? `SES sandbox: ${err.message}` : err.message;
    const e = new Error(msg); e.code = 'MAIL_FAILED'; throw e;
  }
}

export async function sendResetMail({ to, nombre, url }) {
  const m = await buildMail({
    to,
    subject: 'Restablece tu contraseña de IDC',
    title: 'Restablecer contraseña',
    intro: `Hola${nombre ? ', ' + nombre : ''}: recibimos una solicitud para restablecer tu contraseña. Si no fuiste tú, ignora este correo.`,
    buttonText: 'Elegir nueva contraseña',
    url,
    vigencia: '1 hora',
  });
  try {
    await getTransport().sendMail({ from: getFrom(), to: m.wrapped.to, subject: m.wrapped.subject, html: m.html, text: m.text, attachments: m.attachments });
    return { ok: true, to: m.wrapped.to };
  } catch (err) {
    const msg = isSesSandboxError(err) ? `SES sandbox: ${err.message}` : err.message;
    const e = new Error(msg); e.code = 'MAIL_FAILED'; throw e;
  }
}
