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
    secure: port === 465, // STARTTLS en 587 (secure=false)
    requireTLS: port === 587,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  return cached;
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
