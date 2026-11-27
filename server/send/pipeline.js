// Orquestación del envío de constancias. Expone:
//   - sendOneAttendee(ctx, attendee): genera (si falta), guarda Badge, envía.
//   - sendBatch(ctx, attendees, { onProgress }): corre con concurrencia 2.
//   - resendAttendee / regenerateAttendee: operaciones individuales.
// Idempotente: si ya hay Badge "sent" para el (eventId, registrationId) se omite.
import crypto from 'crypto';
import { GetCommand, PutCommand, UpdateCommand, QueryCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';
import { storage } from '../storage/index.js';
import { generateConstanciaPdf, generateConstanciaPng, closeBrowser } from '../constancias/render.js';
import { constanciaFromOdoo } from '../constancias/fromOdoo.js';
import { renderCorreoConstancia } from '../mail/renderMail.js';
import { getTransport, getFrom, isTestMode, wrapForTestMode, testRecipients, isSesSandboxError } from '../mail/transport.js';
import { postNote } from '../odoo.js';

function badgeSk(eventId, registrationId) {
  return `EVENT#${eventId}#REG#${registrationId}`;
}

function folioFor(eventId, registrationId) {
  return `IDC-${eventId}-${registrationId}`;
}

export async function findBadgeByEventAndReg(eventId, registrationId) {
  const r = await ddb.send(new QueryCommand({
    TableName: T.Badges.name,
    IndexName: 'byEvent',
    KeyConditionExpression: 'eventId = :e AND registrationId = :r',
    ExpressionAttributeValues: { ':e': String(eventId), ':r': String(registrationId) },
    Limit: 1,
  }));
  return r.Items?.[0] || null;
}

export async function listBadgesByEvent(eventId) {
  const r = await ddb.send(new QueryCommand({
    TableName: T.Badges.name,
    IndexName: 'byEvent',
    KeyConditionExpression: 'eventId = :e',
    ExpressionAttributeValues: { ':e': String(eventId) },
  }));
  return r.Items || [];
}

async function ensureUser(email, nombre) {
  if (!email) return null;
  const key = { email: email.toLowerCase() };
  const existing = await ddb.send(new GetCommand({ TableName: T.Users.name, Key: key }));
  if (existing.Item) return existing.Item;
  const now = new Date().toISOString();
  const user = { email: key.email, nombre: nombre || null, createdAt: now };
  await ddb.send(new PutCommand({ TableName: T.Users.name, Item: user }));
  return user;
}

async function createActivationToken(email) {
  const raw = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  const now = Math.floor(Date.now() / 1000);
  const item = {
    token: hash,
    type: 'activation',
    email: email.toLowerCase(),
    usado: false,
    createdAt: new Date().toISOString(),
    expiresAt: now + 7 * 24 * 3600,
  };
  await ddb.send(new PutCommand({ TableName: T.AuthTokens.name, Item: item }));
  return raw;
}

async function authLinkFor(user) {
  const base = (process.env.APP_URL || '').replace(/\/+$/, '');
  if (user?.password) return `${base}/login?email=${encodeURIComponent(user.email)}`;
  const token = await createActivationToken(user.email);
  return `${base}/activar?token=${token}`;
}

function putBadge(badge) {
  return ddb.send(new PutCommand({ TableName: T.Badges.name, Item: badge }));
}

async function updateBadge(email, sk, patch) {
  const expr = [];
  const vals = {};
  const names = {};
  for (const [k, v] of Object.entries(patch)) {
    expr.push(`#${k} = :${k}`);
    names[`#${k}`] = k;
    vals[`:${k}`] = v;
  }
  await ddb.send(new UpdateCommand({
    TableName: T.Badges.name,
    Key: { email, sk },
    UpdateExpression: 'SET ' + expr.join(', '),
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: vals,
  }));
}

export async function markTemplateSent(eventId, { isTest }) {
  const now = new Date().toISOString();
  const patch = isTest
    ? { lastTestSendAt: now }
    : { status: 'sent', sentAt: now };
  const exprParts = [];
  const vals = {};
  const names = {};
  for (const [k, v] of Object.entries(patch)) {
    exprParts.push(`#${k} = :${k}`);
    names[`#${k}`] = k;
    vals[`:${k}`] = v;
  }
  await ddb.send(new UpdateCommand({
    TableName: T.EventTemplates.name,
    Key: { eventId: String(eventId) },
    UpdateExpression: 'SET ' + exprParts.join(', '),
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: vals,
  }));
}

// Genera PDF+PNG para un asistente (usando datos efectivos ya incorporados en `data`).
// Devuelve { pdfKey, pngKey, pdfBuffer, pngBuffer, folio }.
async function renderAndStore(eventId, registrationId, data) {
  const folio = folioFor(eventId, registrationId);
  const payload = { ...data, folio };
  const [pdfBuffer, pngBuffer] = await Promise.all([
    generateConstanciaPdf(payload),
    generateConstanciaPng(payload, 1),
  ]);
  const pdfKey = `constancias/${eventId}/${folio}.pdf`;
  const pngKey = `constancias/${eventId}/${folio}.png`;
  await Promise.all([
    storage.put(pdfKey, pdfBuffer, { contentType: 'application/pdf' }),
    storage.put(pngKey, pngBuffer, { contentType: 'image/png' }),
  ]);
  return { pdfKey, pngKey, pdfBuffer, pngBuffer, folio };
}

/**
 * ctx: {
 *   eventId, event, template,              // datos del evento + plantilla EventTemplates
 *   insigniaSource,                        // "storage:<key>"
 *   isTest,                                // boolean
 * }
 * attendee: { id, name, email,  effectiveName, effectiveEmail, emailValid }
 */
export async function sendOneAttendee(ctx, attendee) {
  if (!attendee.emailValid) {
    return { status: 'skipped', reason: 'no-email', attendeeId: attendee.id };
  }
  const existing = await findBadgeByEventAndReg(ctx.eventId, attendee.id);
  if (existing?.status === 'sent') {
    return { status: 'skipped', reason: 'already-sent', attendeeId: attendee.id, badge: existing };
  }

  const emailLower = attendee.effectiveEmail.toLowerCase();
  const sk = badgeSk(ctx.eventId, attendee.id);

  const data = constanciaFromOdoo(ctx.event, { id: attendee.id, name: attendee.effectiveName, email: attendee.effectiveEmail }, {
    insignia: ctx.insigniaSource,
    tipoEvento: ctx.template.tipoEvento,
    formato: ctx.template.formato,
    ...(ctx.template.overrides || {}),
  });

  let pdfKey, pngKey, pdfBuffer, pngBuffer, folio;
  try {
    ({ pdfKey, pngKey, pdfBuffer, pngBuffer, folio } = await renderAndStore(ctx.eventId, attendee.id, data));
  } catch (err) {
    console.error(`[send] render falló ${attendee.id}:`, err.message);
    const now = new Date().toISOString();
    const badge = {
      email: emailLower, sk,
      folio: folioFor(ctx.eventId, attendee.id),
      eventId: String(ctx.eventId), registrationId: String(attendee.id),
      nombre: attendee.effectiveName, evento: ctx.event.name,
      tipoEvento: ctx.template.tipoEvento, fecha: ctx.event.date_begin,
      pie: data.pie, insigniaKey: ctx.template.insigniaKey,
      status: 'failed', error: 'render: ' + err.message, isTest: !!ctx.isTest,
      createdAt: existing?.createdAt || now,
    };
    await putBadge(badge);
    return { status: 'failed', attendeeId: attendee.id, error: err.message };
  }

  const user = await ensureUser(emailLower, attendee.effectiveName);
  const authLink = await authLinkFor(user);

  const urlPublica = `${(process.env.APP_URL || '').replace(/\/+$/, '')}/v/${folio}`;
  const pngUrl = await storage.getUrl(pngKey);

  const now = new Date().toISOString();
  const baseBadge = {
    email: emailLower, sk, folio,
    eventId: String(ctx.eventId), registrationId: String(attendee.id),
    nombre: attendee.effectiveName, evento: ctx.event.name,
    tipoEvento: ctx.template.tipoEvento, fecha: ctx.event.date_begin,
    pie: data.pie, insigniaKey: ctx.template.insigniaKey,
    pdfKey, pngKey,
    status: 'generated', isTest: !!ctx.isTest,
    createdAt: existing?.createdAt || now,
  };
  await putBadge(baseBadge);

  const fechaDate = data.pie?.[0] || '';
  const fechaForYear = ctx.event.date_begin ? new Date(ctx.event.date_begin.replace(' ', 'T') + 'Z') : new Date();
  const mail = await renderCorreoConstancia({
    nombre: attendee.effectiveName,
    evento: ctx.event.name,
    tipoEvento: ctx.template.tipoEvento,
    fechaLarga: fechaDate,
    fecha: { year: fechaForYear.getFullYear(), month: fechaForYear.getMonth() + 1 },
    folio,
    authLink,
    urlPublica,
    pngUrl,
    pdfBuffer, pngBuffer,
    fromEmail: process.env.FROM_EMAIL,
  });

  const wrapped = wrapForTestMode({ to: attendee.effectiveEmail, subject: mail.subject });

  try {
    const transporter = getTransport();
    await transporter.sendMail({
      from: getFrom(),
      to: wrapped.to,
      subject: wrapped.subject,
      html: mail.html,
      text: mail.text,
      attachments: mail.attachments,
    });
    await updateBadge(emailLower, sk, { status: 'sent', sentAt: new Date().toISOString() });
    return { status: 'sent', attendeeId: attendee.id, folio };
  } catch (err) {
    const errorMessage = isSesSandboxError(err)
      ? `SES sandbox: destinatario/remitente no verificado (${wrapped.to}). ${err.message}`
      : err.message;
    console.error(`[send] fallo envío ${attendee.id} (${wrapped.to}):`, errorMessage);
    await updateBadge(emailLower, sk, { status: 'failed', error: errorMessage });
    return { status: 'failed', attendeeId: attendee.id, error: errorMessage };
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function sendBatch(ctx, attendees, { concurrency = 2, delayMs = 400, onProgress } = {}) {
  const results = [];
  const queue = [...attendees];
  const workers = Array.from({ length: Math.min(concurrency, queue.length || 1) }, async () => {
    while (queue.length) {
      const a = queue.shift();
      const r = await sendOneAttendee(ctx, a);
      results.push(r);
      onProgress?.(r);
      await sleep(delayMs);
    }
  });
  await Promise.all(workers);
  return results;
}

// Reenviar: usa el PDF/PNG ya generados (mismo folio); si no existen aún, regenera.
export async function resendAttendee(ctx, attendee) {
  const existing = await findBadgeByEventAndReg(ctx.eventId, attendee.id);
  if (!existing || !existing.pdfKey) {
    return regenerateAttendee(ctx, attendee);
  }
  const [pdfBuffer, pngBuffer] = await Promise.all([
    storage.get(existing.pdfKey).then((r) => r.body),
    storage.get(existing.pngKey).then((r) => r.body),
  ]);
  const emailLower = attendee.effectiveEmail.toLowerCase();
  const user = await ensureUser(emailLower, attendee.effectiveName);
  const authLink = await authLinkFor(user);
  const urlPublica = `${(process.env.APP_URL || '').replace(/\/+$/, '')}/v/${existing.folio}`;
  const pngUrl = await storage.getUrl(existing.pngKey);

  const fechaForYear = ctx.event.date_begin ? new Date(ctx.event.date_begin.replace(' ', 'T') + 'Z') : new Date();
  const mail = await renderCorreoConstancia({
    nombre: attendee.effectiveName,
    evento: ctx.event.name,
    tipoEvento: ctx.template.tipoEvento,
    fechaLarga: existing.pie?.[0] || '',
    fecha: { year: fechaForYear.getFullYear(), month: fechaForYear.getMonth() + 1 },
    folio: existing.folio,
    authLink, urlPublica, pngUrl,
    pdfBuffer, pngBuffer,
    fromEmail: process.env.FROM_EMAIL,
  });
  const wrapped = wrapForTestMode({ to: attendee.effectiveEmail, subject: mail.subject });
  try {
    await getTransport().sendMail({
      from: getFrom(), to: wrapped.to, subject: wrapped.subject,
      html: mail.html, text: mail.text, attachments: mail.attachments,
    });
    await updateBadge(emailLower, existing.sk, { status: 'sent', sentAt: new Date().toISOString(), resentAt: new Date().toISOString() });
    if (!ctx.isTest) {
      postNote('event.event', ctx.eventId,
        `Constancia <b>${existing.folio}</b> reenviada para ${attendee.effectiveName} (${attendee.effectiveEmail})`
      ).catch((e) => console.warn('[odoo note resend]', e.message));
    }
    return { status: 'sent', folio: existing.folio };
  } catch (err) {
    const msg = isSesSandboxError(err) ? `SES sandbox: ${err.message}` : err.message;
    await updateBadge(emailLower, existing.sk, { status: 'failed', error: msg });
    return { status: 'failed', error: msg };
  }
}

export async function regenerateAttendee(ctx, attendee) {
  const existing = await findBadgeByEventAndReg(ctx.eventId, attendee.id);
  const emailLower = attendee.effectiveEmail.toLowerCase();
  const sk = existing?.sk || badgeSk(ctx.eventId, attendee.id);

  const data = constanciaFromOdoo(ctx.event, { id: attendee.id, name: attendee.effectiveName, email: attendee.effectiveEmail }, {
    insignia: ctx.insigniaSource,
    tipoEvento: ctx.template.tipoEvento,
    formato: ctx.template.formato,
    ...(ctx.template.overrides || {}),
  });
  const { pdfKey, pngKey, pdfBuffer, pngBuffer, folio } = await renderAndStore(ctx.eventId, attendee.id, data);
  const now = new Date().toISOString();
  await putBadge({
    email: emailLower, sk, folio,
    eventId: String(ctx.eventId), registrationId: String(attendee.id),
    nombre: attendee.effectiveName, evento: ctx.event.name,
    tipoEvento: ctx.template.tipoEvento, fecha: ctx.event.date_begin,
    pie: data.pie, insigniaKey: ctx.template.insigniaKey,
    pdfKey, pngKey,
    status: 'generated', isTest: !!ctx.isTest,
    createdAt: existing?.createdAt || now,
    regeneratedAt: now,
  });

  const r = await resendAttendee(ctx, attendee);
  if (!ctx.isTest) {
    postNote('event.event', ctx.eventId,
      `Constancia <b>${folio}</b> regenerada para ${attendee.effectiveName} (${attendee.effectiveEmail})`
    ).catch((e) => console.warn('[odoo note regen]', e.message));
  }
  return r;
}

export async function deleteTestBadgesByEvent(eventId) {
  const items = await listBadgesByEvent(eventId);
  let deleted = 0;
  for (const b of items) {
    if (!b.isTest) continue;
    if (b.pdfKey) { try { await storage.delete(b.pdfKey); } catch {} }
    if (b.pngKey) { try { await storage.delete(b.pngKey); } catch {} }
    await ddb.send(new DeleteCommand({ TableName: T.Badges.name, Key: { email: b.email, sk: b.sk } }));
    deleted++;
  }
  // La plantilla vuelve a "ready" (quita sent/sentAt)
  try {
    await ddb.send(new UpdateCommand({
      TableName: T.EventTemplates.name,
      Key: { eventId: String(eventId) },
      UpdateExpression: 'SET #s = :r REMOVE sentAt, lastTestSendAt',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':r': 'ready' },
    }));
  } catch (e) { /* si no existe la plantilla, ignoramos */ }
  return { deleted };
}

export { closeBrowser, folioFor, badgeSk };
