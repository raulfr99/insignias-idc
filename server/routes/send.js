import { Router } from 'express';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';
import { read, searchRead, postNote } from '../odoo.js';
import { requireAdmin } from '../middleware/auth.js';
import { applyOverride } from '../app.js';
import { listOverrides } from './attendees.js';
import {
  sendOneAttendee, sendBatch, resendAttendee, regenerateAttendee,
  findBadgeByEventAndReg, listBadgesByEvent, markTemplateSent,
  deleteTestBadgesByEvent, resendAllForEvent, resetEvent,
} from '../send/pipeline.js';
import { hasActiveJob, getJob, startJob, onResult, finishJob, clearJob } from '../send/jobs.js';
import { isTestMode, testRecipients, getFrom, getTransport, isSesSandboxError, wrapForTestMode } from '../mail/transport.js';
import { renderCorreoConstancia } from '../mail/renderMail.js';
import { generateConstanciaPdf, generateConstanciaPng } from '../constancias/render.js';
import { constanciaFromOdoo } from '../constancias/fromOdoo.js';

const router = Router();

const EVENT_FIELDS = [
  'id', 'name', 'date_begin', 'date_end', 'date_tz',
  'address_id', 'in_online', 'organizer_id',
];

async function loadContext(eventId) {
  const tplRes = await ddb.send(new GetCommand({
    TableName: T.EventTemplates.name,
    Key: { eventId: String(eventId) },
  }));
  const template = tplRes.Item;
  if (!template) {
    const e = new Error('Este evento aún no tiene plantilla asignada');
    e.status = 404; throw e;
  }
  const rows = await read('event.event', [Number(eventId)], EVENT_FIELDS);
  if (!rows?.length) {
    const e = new Error('Evento no encontrado'); e.status = 404; throw e;
  }
  const event = rows[0];
  return {
    eventId: String(eventId),
    event,
    template,
    insigniaSource: template.insigniaKey ? `storage:${template.insigniaKey}` : undefined,
    fondoSource: template.fondoKey ? `storage:${template.fondoKey}` : undefined,
  };
}

async function loadAttendees(eventId) {
  const [raw, overrides] = await Promise.all([
    searchRead(
      'event.registration',
      [['event_id', '=', Number(eventId)]],
      ['id', 'name', 'email', 'state'],
      { order: 'create_date desc' },
    ),
    listOverrides(eventId),
  ]);
  return raw.map((a) => applyOverride(a, overrides[String(a.id)]));
}

function eventHasEnded(event) {
  if (!event?.date_end) return false;
  const end = new Date(event.date_end.replace(' ', 'T') + 'Z');
  return end < new Date();
}

// GET /api/events/:id/send/summary
router.get('/events/:id/send/summary', requireAdmin, async (req, res, next) => {
  try {
    const eventId = String(req.params.id);
    const ctx = await loadContext(eventId).catch((e) => { if (e.status === 404) return null; throw e; });
    const attendees = await loadAttendees(eventId);
    const badges = await listBadgesByEvent(eventId);
    const bySentReg = new Map(badges.filter((b) => b.status === 'sent').map((b) => [b.registrationId, b]));

    const sinCorreo = attendees.filter((a) => !a.emailValid)
      .map((a) => ({ id: a.id, name: a.effectiveName, email: a.effectiveEmail }));
    const yaEnviados = attendees.filter((a) => bySentReg.has(String(a.id))).length;
    const aEnviar = attendees.filter((a) => a.emailValid && !bySentReg.has(String(a.id))).length;

    const testMode = isTestMode();
    const testBadges = badges.filter((b) => b.isTest).length;
    res.json({
      hasTemplate: !!ctx?.template,
      templateStatus: ctx?.template?.status || null,
      eventEnded: eventHasEnded(ctx?.event || null),
      testMode,
      testRecipients: testMode ? testRecipients() : [],
      total: attendees.length,
      aEnviar,
      yaEnviados,
      sinCorreo,
      enCurso: await hasActiveJob(eventId),
      testBadges,
      totalBadges: badges.length,
      allowReset: process.env.ALLOW_EVENT_RESET === 'true',
    });
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    next(err);
  }
});

// POST /api/events/:id/send/test  { email }
router.post('/events/:id/send/test', requireAdmin, async (req, res, next) => {
  try {
    const eventId = String(req.params.id);
    const to = (req.body?.email || '').trim();
    if (!to) return res.status(400).json({ error: 'Falta el correo destino' });

    const ctx = await loadContext(eventId);
    const attendees = await loadAttendees(eventId);
    const first = attendees.find((a) => a.effectiveName) || attendees[0]
      || { id: 0, effectiveName: 'Nombre de ejemplo', effectiveEmail: to };

    const data = constanciaFromOdoo(ctx.event,
      { id: first.id || 0, name: first.effectiveName, email: first.effectiveEmail || to },
      {
        insignia: ctx.insigniaSource,
        fondo: ctx.fondoSource,
        tipoEvento: ctx.template.tipoEvento,
        formato: ctx.template.formato,
        ...(ctx.template.overrides || {}),
      },
    );
    const folio = `PRUEBA-${eventId}`;
    const payload = { ...data, folio };
    const [pdfBuffer, pngBuffer] = await Promise.all([
      generateConstanciaPdf(payload),
      generateConstanciaPng(payload, 1),
    ]);
    const urlPublica = `${(process.env.APP_URL || '').replace(/\/+$/, '')}/v/${folio}`;
    const pngUrl = urlPublica; // sin storage, es solo preview; el PNG va inline
    const fechaForYear = ctx.event.date_begin ? new Date(ctx.event.date_begin.replace(' ', 'T') + 'Z') : new Date();

    const mail = await renderCorreoConstancia({
      nombre: first.effectiveName,
      evento: ctx.event.name,
      tipoEvento: ctx.template.tipoEvento,
      fechaLarga: data.pie?.[0] || '',
      fecha: { year: fechaForYear.getFullYear(), month: fechaForYear.getMonth() + 1 },
      folio,
      authLink: `${(process.env.APP_URL || '').replace(/\/+$/, '')}/activar?token=example`,
      urlPublica, pngUrl,
      pdfBuffer, pngBuffer,
      fromEmail: process.env.FROM_EMAIL,
    });
    const wrapped = wrapForTestMode({ to, subject: mail.subject });

    try {
      await getTransport().sendMail({
        from: getFrom(),
        to: wrapped.to,
        subject: wrapped.subject,
        html: mail.html,
        text: mail.text,
        attachments: mail.attachments,
      });
      res.json({ ok: true, to: wrapped.to });
    } catch (err) {
      const msg = isSesSandboxError(err) ? `SES sandbox: ${err.message}` : err.message;
      res.status(502).json({ error: msg });
    }
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    next(err);
  }
});

// POST /api/events/:id/send
router.post('/events/:id/send', requireAdmin, async (req, res, next) => {
  try {
    const eventId = String(req.params.id);
    if (await hasActiveJob(eventId)) return res.status(409).json({ error: 'Ya hay un envío en curso para este evento' });

    const ctx = await loadContext(eventId);
    const attendees = await loadAttendees(eventId);
    const badges = await listBadgesByEvent(eventId);
    const sentRegs = new Set(badges.filter((b) => b.status === 'sent').map((b) => b.registrationId));
    const toSend = attendees.filter((a) => a.emailValid && !sentRegs.has(String(a.id)));

    if (!isTestMode() && !eventHasEnded(ctx.event)) {
      return res.status(400).json({ error: 'El evento no ha terminado todavía. Activa EMAIL_TEST_MODE o espera a que termine.' });
    }
    if (!toSend.length) {
      return res.status(200).json({ ok: true, info: 'No hay asistentes por enviar.' });
    }

    const batchCtx = { ...ctx, isTest: isTestMode() };

    // En Lambda con serverless-http, el proceso se congela apenas se escribe el
    // response. Por eso TODO el batch debe correr ANTES de responder. El modal
    // ya no polleaba un background job — pollea DynamoDB que se va actualizando
    // en vivo mientras este handler corre. Response final trae el resumen.
    try { await startJob(eventId, toSend.length); }
    catch (err) {
      console.error('[send] no pude iniciar el job:', err.message);
      return res.status(500).json({
        error: 'No pude iniciar el envío: ' + err.message
          + '. ¿Corriste ./infra/02-infra.sh para crear la tabla SendJobs?',
      });
    }

    let batchError = null;
    try {
      console.log(`[send] arrancando batch de ${toSend.length} asistentes para evento ${eventId}`);
      await sendBatch(batchCtx, toSend, {
        delayMs: 400,
        onProgress: (r) => {
          console.log(`[send] ${r.status} asistente=${r.attendeeId} folio=${r.folio || ''} ${r.error ? '(' + r.error + ')' : ''}`);
          return onResult(eventId, r).catch((e) => console.warn('[onResult]', e.message));
        },
      });
    } catch (err) {
      batchError = err;
      console.error('[send batch] error:', err);
    }

    const finalJob = await getJob(eventId);

    if (!batchCtx.isTest && finalJob) {
      const lines = [
        `<p><b>Constancias enviadas</b>: ${finalJob.sent} enviadas, ${finalJob.failed} fallidas, ${finalJob.skipped} omitidas (sin correo).</p>`,
        `<p>Plantilla: <b>${ctx.template.tipoEvento}</b>. Enviado por ${req.user?.email || 'sistema'} el ${new Date().toISOString()}.</p>`,
      ];
      if (finalJob.failures?.length) {
        lines.push('<p><b>Fallidos:</b></p><ul>' +
          finalJob.failures.map((f) => `<li>asistente ${f.attendeeId}: ${f.error}</li>`).join('') + '</ul>');
      }
      try { await postNote('event.event', eventId, lines.join('')); }
      catch (e) { console.warn('[odoo note batch]', e.message); }
    }
    try { await markTemplateSent(eventId, { isTest: batchCtx.isTest }); } catch (_) {}
    try { await finishJob(eventId); } catch (_) {}

    console.log(`[send] batch completo: sent=${finalJob?.sent} failed=${finalJob?.failed} skipped=${finalJob?.skipped}`);
    res.status(200).json({
      ok: !batchError,
      total: toSend.length,
      sent: finalJob?.sent || 0,
      failed: finalJob?.failed || 0,
      skipped: finalJob?.skipped || 0,
      error: batchError?.message,
    });
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    next(err);
  }
});

// GET /api/events/:id/send/status
router.get('/events/:id/send/status', requireAdmin, async (req, res) => {
  const j = await getJob(req.params.id);
  if (!j) return res.json({ enCurso: false, idle: true });
  res.json(j);
});

// POST /api/events/:id/attendees/:attendeeId/resend
router.post('/events/:id/attendees/:attendeeId/resend', requireAdmin, async (req, res, next) => {
  try {
    const ctx = await loadContext(req.params.id);
    const attendees = await loadAttendees(req.params.id);
    const a = attendees.find((x) => String(x.id) === String(req.params.attendeeId));
    if (!a) return res.status(404).json({ error: 'Asistente no encontrado' });
    if (!a.emailValid) return res.status(400).json({ error: 'Asistente sin correo válido' });
    const r = await resendAttendee({ ...ctx, isTest: isTestMode() }, a);
    res.json(r);
  } catch (err) { next(err); }
});

// POST /api/events/:id/attendees/:attendeeId/regenerate
router.post('/events/:id/attendees/:attendeeId/regenerate', requireAdmin, async (req, res, next) => {
  try {
    const ctx = await loadContext(req.params.id);
    const attendees = await loadAttendees(req.params.id);
    const a = attendees.find((x) => String(x.id) === String(req.params.attendeeId));
    if (!a) return res.status(404).json({ error: 'Asistente no encontrado' });
    if (!a.emailValid) return res.status(400).json({ error: 'Asistente sin correo válido' });
    const r = await regenerateAttendee({ ...ctx, isTest: isTestMode() }, a);
    res.json(r);
  } catch (err) { next(err); }
});

// DELETE /api/events/:id/test-badges  (solo en modo prueba)
router.delete('/events/:id/test-badges', requireAdmin, async (req, res, next) => {
  try {
    if (!isTestMode()) return res.status(400).json({ error: 'Solo disponible en modo prueba' });
    const r = await deleteTestBadgesByEvent(req.params.id);
    await clearJob(req.params.id);
    res.json({ ok: true, ...r });
  } catch (err) { next(err); }
});

// GET /api/events/:id/badges  (lista los Badges del evento para la UI)
router.get('/events/:id/badges', requireAdmin, async (req, res, next) => {
  try {
    const items = await listBadgesByEvent(req.params.id);
    res.json(items);
  } catch (err) { next(err); }
});

// POST /api/events/:id/send/resend-all
// Reenvía (sin regenerar) a todos los asistentes con Badge sent.
router.post('/events/:id/send/resend-all', requireAdmin, async (req, res, next) => {
  try {
    const eventId = String(req.params.id);
    if (hasActiveJob(eventId)) return res.status(409).json({ error: 'Ya hay un envío en curso' });
    const ctx = await loadContext(eventId);
    const attendees = await loadAttendees(eventId);
    const byId = new Map(attendees.map((a) => [String(a.id), a]));

    const badges = await listBadgesByEvent(eventId);
    const sentCount = badges.filter((b) => b.status === 'sent').length;
    if (!sentCount) return res.status(400).json({ error: 'No hay constancias que reenviar' });

    const batchCtx = { ...ctx, isTest: isTestMode() };
    await startJob(eventId, sentCount);

    let batchError = null;
    try {
      await resendAllForEvent(batchCtx, async (regId) => byId.get(String(regId)) || null, {
        onProgress: (r) => onResult(eventId, r).catch(() => {}),
      });
    } catch (err) {
      batchError = err;
      console.error('[resend-all] error:', err);
    }

    const finalJob = await getJob(eventId);
    if (!batchCtx.isTest && finalJob) {
      const line = `<p><b>Reenvío a todos</b>: ${finalJob.sent} enviadas, ${finalJob.failed} fallidas. Hecho por ${req.user?.email || 'sistema'} el ${new Date().toISOString()}.</p>`;
      try { await postNote('event.event', eventId, line); } catch (e) { console.warn('[odoo note resend-all]', e.message); }
    }
    try { await finishJob(eventId); } catch (_) {}

    res.status(200).json({
      ok: !batchError,
      total: sentCount,
      sent: finalJob?.sent || 0,
      failed: finalJob?.failed || 0,
      error: batchError?.message,
    });
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    next(err);
  }
});

// POST /api/events/:id/send/reset  (solo si ALLOW_EVENT_RESET=true)
router.post('/events/:id/send/reset', requireAdmin, async (req, res, next) => {
  try {
    if (process.env.ALLOW_EVENT_RESET !== 'true') {
      return res.status(403).json({ error: 'Reinicio de envío deshabilitado (ALLOW_EVENT_RESET != true)' });
    }
    const eventId = String(req.params.id);
    const r = await resetEvent(eventId);
    clearJob(eventId);
    res.json({ ok: true, ...r });
  } catch (err) { next(err); }
});

export default router;
