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
import { getTransport, getFrom, isTestMode, wrapForTestMode, testRecipients, isSesSandboxError, sendMailWithRetry } from '../mail/transport.js';
import { postNote } from '../odoo.js';
import { createToken } from '../auth/tokens.js';
import { registerClaimToken } from '../auth/claims.js';

function badgeSk(eventId, registrationId) {
  return `EVENT#${eventId}#REG#${registrationId}`;
}

// Folios opacos: imposible de adivinar, no filtra eventId ni registrationId.
// 12 hex = 2^48 combinaciones, prácticamente cero colisión.
function newFolio() {
  return 'IDC-' + crypto.randomBytes(6).toString('hex').toUpperCase();
}

// Compat: algunos lugares aún llaman folioFor(). Para badges NUEVOS siempre
// generamos random; esta función solo se usa como fallback cuando el render
// falla antes de decidir el folio (muy raro).
function folioFor(eventId, registrationId) {
  return newFolio();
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

// Link del correo apunta al flujo de "reclamar esta insignia". Si el badge
// ya fue reclamado (por un reenvío posterior), apunta al login para que el
// dueño original la vea en su perfil. Devuelve { url, isActivation, hash }.
async function claimLinkFor({ eventId, folio, claimedBy }) {
  const base = (process.env.APP_URL || '').replace(/\/+$/, '');
  if (claimedBy) {
    return {
      url: `${base}/login?email=${encodeURIComponent(claimedBy)}&next=${encodeURIComponent('/mis-insignias/' + folio)}`,
      isActivation: false,
      hash: null,
    };
  }
  const { raw, hash } = await registerClaimToken({ eventId, folio });
  return {
    url: `${base}/claim?t=${raw}`,
    isActivation: true,
    hash,
  };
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

// Genera PDF+PNG para un asistente. El `folio` ya viene decidido afuera (reusa
// el existente si el badge ya se emitió una vez, o random nuevo si es la primera).
// En Lambda hacemos PDF y PNG en SECUENCIA (no paralelo) para no estresar el
// binario de chromium, que da ETXTBSY cuando compiten dos pages al mismo tiempo.
async function renderAndStore(eventId, folio, data) {
  const payload = { ...data, folio };
  const pdfBuffer = await generateConstanciaPdf(payload);
  const pngBuffer = await generateConstanciaPng(payload, 1);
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
    fondo: ctx.fondoSource,
    tipoEvento: ctx.template.tipoEvento,
    formato: ctx.template.formato,
    ...(ctx.template.overrides || {}),
  });

  // Decidimos el folio ANTES de intentar render: si ya existía uno para este
  // (eventId, registrationId), lo reusamos. Si no, random nuevo opaco.
  const folio = existing?.folio || newFolio();

  let pdfKey, pngKey, pdfBuffer, pngBuffer;
  try {
    ({ pdfKey, pngKey, pdfBuffer, pngBuffer } = await renderAndStore(ctx.eventId, folio, data));
  } catch (err) {
    console.error(`[send] render falló ${attendee.id}:`, err.message);
    const now = new Date().toISOString();
    const badge = {
      email: emailLower, sk,
      folio,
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

  // El badge no lleva al Users del correo de Odoo: el dueño real se registra
  // vía /claim. Dejamos un Users shell para compatibilidad con el flujo viejo,
  // pero sin pass hash y sin asociarlo al claim.
  await ensureUser(emailLower, attendee.effectiveName);

  const urlPublica = `${(process.env.APP_URL || '').replace(/\/+$/, '')}/v/${folio}`;
  const pngUrl = await storage.getUrl(pngKey);

  // Si existe un badge previo y YA FUE RECLAMADO, el link va al login.
  // Si no, generamos un claim token nuevo (invalida el anterior si existía).
  const link = await claimLinkFor({
    eventId: ctx.eventId,
    folio,
    claimedBy: existing?.claimedBy || null,
  });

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
    // Preservamos reclamos previos. Si no, guardamos el hash del token nuevo.
    ...(existing?.claimedBy
      ? { claimedBy: existing.claimedBy, claimedAt: existing.claimedAt }
      : { claimTokenHash: link.hash }),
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
    authLink: link.url,
    isActivation: link.isActivation,
    urlPublica,
    pngUrl,
    pdfBuffer, pngBuffer,
    fromEmail: process.env.FROM_EMAIL,
  });

  const wrapped = wrapForTestMode({ to: attendee.effectiveEmail, subject: mail.subject });

  try {
    await sendMailWithRetry({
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

export async function sendBatch(ctx, attendees, { concurrency, delayMs = 400, onProgress } = {}) {
  // En Lambda forzamos concurrency 1: Chromium sufre con pages concurrentes
  // en entornos con /tmp limitado, y la latencia es la misma.
  if (!concurrency) concurrency = process.env.AWS_LAMBDA_FUNCTION_NAME ? 1 : 2;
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
  await ensureUser(emailLower, attendee.effectiveName);
  const link = await claimLinkFor({
    eventId: ctx.eventId,
    folio: existing.folio,
    claimedBy: existing.claimedBy || null,
  });
  // Si generamos un token nuevo (badge no reclamado), persistimos el hash.
  if (link.hash) {
    try {
      await updateBadge(emailLower, existing.sk, { claimTokenHash: link.hash });
    } catch (e) { console.warn('[resend] no se pudo persistir claim hash:', e.message); }
  }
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
    authLink: link.url,
    isActivation: link.isActivation,
    urlPublica, pngUrl,
    pdfBuffer, pngBuffer,
    fromEmail: process.env.FROM_EMAIL,
  });
  const wrapped = wrapForTestMode({ to: attendee.effectiveEmail, subject: mail.subject });
  try {
    await sendMailWithRetry({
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
    fondo: ctx.fondoSource,
    tipoEvento: ctx.template.tipoEvento,
    formato: ctx.template.formato,
    ...(ctx.template.overrides || {}),
  });
  // Regenerar mantiene el MISMO folio (así los links y shares siguen válidos).
  // Si no hay badge previo, se asigna uno nuevo.
  const folio = existing?.folio || newFolio();
  const { pdfKey, pngKey, pdfBuffer, pngBuffer } = await renderAndStore(ctx.eventId, folio, data);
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

async function resetTemplateToReady(eventId) {
  try {
    await ddb.send(new UpdateCommand({
      TableName: T.EventTemplates.name,
      Key: { eventId: String(eventId) },
      UpdateExpression: 'SET #s = :r REMOVE sentAt, lastTestSendAt',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':r': 'ready' },
    }));
  } catch { /* si no existe la plantilla, ignoramos */ }
}

async function deleteBadges(items, { log } = {}) {
  let deleted = 0;
  for (const b of items) {
    if (b.pdfKey) { try { await storage.delete(b.pdfKey); } catch {} }
    if (b.pngKey) { try { await storage.delete(b.pngKey); } catch {} }
    await ddb.send(new DeleteCommand({ TableName: T.Badges.name, Key: { email: b.email, sk: b.sk } }));
    deleted++;
    if (log) log(b);
  }
  return deleted;
}

export async function deleteTestBadgesByEvent(eventId) {
  const items = await listBadgesByEvent(eventId);
  const deleted = await deleteBadges(items.filter((b) => b.isTest));
  await resetTemplateToReady(eventId);
  return { deleted };
}

// Reset total: borra TODOS los badges (prueba o reales) y devuelve la plantilla a "ready".
// No toca Odoo ni usuarios ni overrides.
export async function resetEvent(eventId, { log } = {}) {
  const items = await listBadgesByEvent(eventId);
  const deleted = await deleteBadges(items, { log });
  await resetTemplateToReady(eventId);
  return { deleted, total: items.length };
}

// Reenvía a TODOS los que ya tienen Badge sent, usando el PDF existente y el mismo folio.
// `getAttendeeSnapshot(registrationId)` debe devolver un objeto compatible con sendOneAttendee
// (al menos effectiveName, effectiveEmail, emailValid, id). Si devuelve null, se omite.
export async function resendAllForEvent(ctx, getAttendeeSnapshot, { onProgress } = {}) {
  const badges = await listBadgesByEvent(ctx.eventId);
  const sent = badges.filter((b) => b.status === 'sent');
  const results = [];
  for (const b of sent) {
    const snap = await getAttendeeSnapshot(b.registrationId);
    if (!snap) { results.push({ status: 'skipped', reason: 'no-attendee', attendeeId: b.registrationId }); continue; }
    try {
      const r = await resendAttendee(ctx, snap);
      results.push({ ...r, attendeeId: snap.id });
      onProgress?.({ ...r, attendeeId: snap.id });
    } catch (err) {
      const r = { status: 'failed', attendeeId: snap.id, error: err.message };
      results.push(r);
      onProgress?.(r);
    }
  }
  return results;
}

export { closeBrowser, folioFor, badgeSk };
