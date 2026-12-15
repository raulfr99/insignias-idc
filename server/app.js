import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { searchRead, read, fieldsGet } from './odoo.js';
import { requireAdmin, requireAuth, loadSession, csrfGuard } from './middleware/auth.js';
import templatesRouter from './routes/templates.js';
import attendeesRouter, { listOverrides } from './routes/attendees.js';
import sendRouter from './routes/send.js';
import authRouter from './routes/auth.js';
import meRouter from './routes/me.js';
import claimsRouter from './routes/claims.js';
import publicRouter from './routes/public.js';
import { storage } from './storage/index.js';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from './db/client.js';
import { T } from './db/tables.js';

const EVENT_FIELDS = [
  'id', 'name', 'date_begin', 'date_end', 'date_tz',
  'stage_id', 'event_type_id', 'event_type_idc', 'organizer_id', 'user_id',
  'address_id', 'in_online', 'tag_ids',
  'seats_limited', 'seats_max', 'seats_available',
  'seats_reserved', 'seats_taken', 'seats_used',
  'description', 'note',
];

const REGISTRATION_FIELDS = [
  'id', 'name', 'email', 'phone', 'company_name',
  'create_date', 'date_closed', 'state',
  'event_ticket_id', 'sale_status', 'partner_id',
  'event_begin_date', 'event_end_date',
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isEmailValid(email) {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed !== email) return false;
  if (/\s/.test(trimmed)) return false;
  return EMAIL_RE.test(trimmed);
}

export function applyOverride(attendee, override) {
  const effectiveEmail = override?.email ?? attendee.email ?? null;
  const effectiveName = override?.nombre ?? attendee.name ?? '';
  return {
    ...attendee,
    override: override || null,
    emailCorrected: Boolean(override?.email && override.email !== attendee.email),
    nameCorrected: Boolean(override?.nombre && override.nombre !== attendee.name),
    effectiveEmail,
    effectiveName,
    emailValid: isEmailValid(effectiveEmail),
  };
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());
  app.use(loadSession);
  app.use(csrfGuard);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      odoo_url: process.env.REACT_APP_ODOO_URL,
      db: process.env.REACT_APP_ODOO_DB,
      uid: process.env.REACT_APP_ODOO_UID,
      storage: process.env.STORAGE_DRIVER || 'local',
    });
  });

  // --- Admin: lectura de Odoo y catálogos -------------------------------
  app.get('/api/events', requireAdmin, async (req, res) => {
    try {
      const limit = parseInt(req.query.limit, 10) || 200;
      const events = await searchRead('event.event', [], EVENT_FIELDS, { order: 'date_begin desc', limit });
      res.json(events);
    } catch (err) {
      console.error('[GET /api/events]', err.message);
      res.status(500).json({ error: err.message, odoo: err.odoo || null });
    }
  });

  app.get('/api/events/:id', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const result = await read('event.event', [id], EVENT_FIELDS);
      if (!result || !result.length) return res.status(404).json({ error: 'Evento no encontrado' });
      res.json(result[0]);
    } catch (err) {
      console.error('[GET /api/events/:id]', err.message);
      res.status(500).json({ error: err.message, odoo: err.odoo || null });
    }
  });

  app.get('/api/events/:id/attendees', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const [attendees, overrides] = await Promise.all([
        searchRead('event.registration', [['event_id', '=', id]], REGISTRATION_FIELDS, { order: 'create_date desc' }),
        listOverrides(req.params.id),
      ]);
      const merged = attendees.map((a) => applyOverride(a, overrides[String(a.id)]));
      res.json(merged);
    } catch (err) {
      console.error('[GET /api/events/:id/attendees]', err.message);
      res.status(500).json({ error: err.message, odoo: err.odoo || null });
    }
  });

  app.get('/api/event-tags', requireAdmin, async (_req, res) => {
    try {
      const tags = await searchRead('event.tag', [], ['id', 'name', 'category_id', 'color']);
      res.json(tags);
    } catch (err) { res.status(500).json({ error: err.message, odoo: err.odoo || null }); }
  });

  app.get('/api/event-stages', requireAdmin, async (_req, res) => {
    try {
      const stages = await searchRead('event.stage', [], ['id', 'name', 'pipe_end', 'sequence'], { order: 'sequence' });
      res.json(stages);
    } catch (err) { res.status(500).json({ error: err.message, odoo: err.odoo || null }); }
  });

  app.post('/api/events/:id/finish', requireAdmin, async (_req, res) => {
    res.json({ ok: true, demo: true, phase: 'Fase 1' });
  });

  app.get('/api/meta/event-fields', requireAdmin, async (_req, res) => {
    try { res.json(await fieldsGet('event.event')); } catch (err) { res.status(500).json({ error: err.message, odoo: err.odoo || null }); }
  });
  app.get('/api/meta/registration-fields', requireAdmin, async (_req, res) => {
    try { res.json(await fieldsGet('event.registration')); } catch (err) { res.status(500).json({ error: err.message, odoo: err.odoo || null }); }
  });

  // --- Archivos del storage con control de acceso ------------------------
  // png de constancias: público (se comparten).
  // pdf de constancias: sólo dueño o admin.
  // insignias/* y lo demás: sólo admin.
  app.get('/api/files/*', async (req, res, next) => {
    try {
      const key = req.params[0];
      const guardError = await guardStorageKey(key, req.user);
      if (guardError) return res.status(guardError.status).json({ error: guardError.message });
      const { body, contentType } = await storage.get(key);
      res.setHeader('Content-Type', contentType || 'application/octet-stream');
      const isPublicConstancia = /^constancias\/\d+\/[^/]+\.png$/.test(key);
      const isTemplateInsignia = /^templates\/\d+\//.test(key);
      let cache;
      if (isPublicConstancia) cache = 'public, max-age=300';
      else if (isTemplateInsignia) cache = 'no-store';   // cambia al subir nueva
      else cache = 'private, max-age=60';
      res.setHeader('Cache-Control', cache);
      res.send(body);
    } catch (err) {
      if (err.code === 'NotFound') return res.status(404).json({ error: 'Archivo no encontrado' });
      next(err);
    }
  });

  app.use('/api', authRouter);
  app.use('/api', meRouter);
  app.use('/api', claimsRouter);
  app.use('/api', publicRouter);
  app.use('/api', templatesRouter);
  app.use('/api', attendeesRouter);
  app.use('/api', sendRouter);

  app.use((err, _req, res, _next) => {
    console.error('[unhandled]', err);
    res.status(500).json({ error: err.message || 'Error interno' });
  });

  return app;
}

// Devuelve {status, message} si se debe denegar, o null si está ok.
async function guardStorageKey(key, user) {
  // Rutas para constancias
  const pdfMatch = key.match(/^constancias\/(\d+)\/([^/]+)\.pdf$/);
  const pngMatch = key.match(/^constancias\/(\d+)\/([^/]+)\.png$/);
  if (pngMatch) return null; // público
  if (pdfMatch) {
    const [, eventId, folio] = pdfMatch;
    if (!user) return { status: 401, message: 'Inicia sesión para descargar el PDF.' };
    if (user.role === 'admin') return null;
    // Debe ser dueño del badge con ese folio en ese evento
    const r = await ddb.send(new QueryCommand({
      TableName: T.Badges.name,
      IndexName: 'byFolio',
      KeyConditionExpression: 'folio = :f',
      ExpressionAttributeValues: { ':f': folio },
      Limit: 1,
    }));
    const b = r.Items?.[0];
    if (!b
      || String(b.eventId) !== String(eventId)
      || (b.claimedBy || '').toLowerCase() !== user.email.toLowerCase()) {
      return { status: 403, message: 'No tienes permiso para este PDF.' };
    }
    return null;
  }
  // Insignias, fondos y carrousel de plantillas: públicos (assets de marketing).
  if (/^templates\/\d+\/(insignia\.png|fondo\.(jpg|png)|carousel\.(jpg|png))$/.test(key)) return null;
  // Logo IDC y otros assets estáticos: públicos.
  if (/^assets\/logo-idc\.png$/.test(key)) return null;
  // Resto: admin only
  if (!user) return { status: 401, message: 'Inicia sesión para ver este archivo.' };
  if (user.role !== 'admin') return { status: 403, message: 'Se requiere rol admin.' };
  return null;
}

export default createApp;
