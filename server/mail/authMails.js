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
