import nodemailer from 'nodemailer';

let cached;

export function getTransport() {
  if (cached) return cached;
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  if (!host) throw new Error('SMTP_HOST no configurado');
  cached = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    // Pool controlado: evita el "bad record type" por conexiones zombies.
    // SES SMTP cierra conexiones ociosas; con estos valores las abrimos/cerramos sanamente.
    pool: true,
    maxConnections: 2,
    maxMessages: 5,          // tras 5 correos recicla la conexión
    socketTimeout: 30_000,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    tls: { minVersion: 'TLSv1.2' },
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  return cached;
}

/**
 * Envía un correo con reintentos ante errores transitorios de red/SSL.
 * SES SMTP a veces cierra la conexión a medias; el primer reintento resuelve
 * la mayoría de esos casos.
 */
export async function sendMailWithRetry(mail, { retries = 2, backoffMs = 800 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await getTransport().sendMail(mail);
    } catch (err) {
      lastErr = err;
      const transient = /bad record type|ECONNRESET|ETIMEDOUT|EPIPE|socket hang up|Connection closed|Greeting never received/i.test(
        (err && (err.code || err.message || err.response || '')).toString(),
      );
      if (!transient || attempt === retries) throw err;
      // Resetea el transport para forzar nueva conexión
      cached = null;
      await new Promise((r) => setTimeout(r, backoffMs * (attempt + 1)));
    }
  }
  throw lastErr;
}

export function getFrom() {
  const name = process.env.FROM_NAME || 'IDC';
  const email = process.env.FROM_EMAIL;
  if (!email) throw new Error('FROM_EMAIL no configurado');
  return `"${name.replace(/"/g, '\\"')}" <${email}>`;
}

export function isTestMode() {
  return String(process.env.EMAIL_TEST_MODE).toLowerCase() === 'true';
}

export function testRecipients() {
  return (process.env.EMAIL_TEST_RECIPIENTS || '')
    .split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * Formatea los destinatarios y el asunto según el modo prueba.
 * - Si testMode: redirige a EMAIL_TEST_RECIPIENTS y antepone "[PRUEBA → original]".
 * - Si no: usa el correo real.
 */
export function wrapForTestMode({ to, subject }) {
  if (!isTestMode()) return { to, subject };
  const rcpt = testRecipients();
  if (!rcpt.length) {
    throw new Error('EMAIL_TEST_MODE=true pero EMAIL_TEST_RECIPIENTS está vacío');
  }
  return {
    to: rcpt.join(', '),
    subject: `[PRUEBA → ${to}] ${subject}`,
  };
}

// Detecta errores de SES sandbox (emisor/receptor no verificado).
export function isSesSandboxError(err) {
  const msg = (err?.response || err?.message || '').toString();
  return /Email address is not verified|not authorized to send|MessageRejected/i.test(msg);
}
