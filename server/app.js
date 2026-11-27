import express from 'express';
import cors from 'cors';
import { searchRead, read, fieldsGet } from './odoo.js';
import { requireAdmin } from './middleware/auth.js';
import templatesRouter from './routes/templates.js';
import attendeesRouter, { listOverrides } from './routes/attendees.js';
import sendRouter from './routes/send.js';
import { storage } from './storage/index.js';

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

// Combina un registro de Odoo con su override local (si existe).
// Expone effectiveEmail / effectiveName / emailValid y marca qué fue corregido.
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
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      odoo_url: process.env.REACT_APP_ODOO_URL,
      db: process.env.REACT_APP_ODOO_DB,
      uid: process.env.REACT_APP_ODOO_UID,
      storage: process.env.STORAGE_DRIVER || 'local',
    });
  });

  app.get('/api/events', async (req, res) => {
    try {
      const limit = parseInt(req.query.limit, 10) || 200;
      const events = await searchRead('event.event', [], EVENT_FIELDS, {
        order: 'date_begin desc',
        limit,
      });
      res.json(events);
    } catch (err) {
      console.error('[GET /api/events]', err.message);
      res.status(500).json({ error: err.message, odoo: err.odoo || null });
    }
  });

  app.get('/api/events/:id', async (req, res) => {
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

  app.get('/api/events/:id/attendees', async (req, res) => {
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

  app.get('/api/event-tags', async (_req, res) => {
    try {
      const tags = await searchRead('event.tag', [], ['id', 'name', 'category_id', 'color']);
      res.json(tags);
    } catch (err) {
      console.error('[GET /api/event-tags]', err.message);
      res.status(500).json({ error: err.message, odoo: err.odoo || null });
    }
  });

  app.get('/api/event-stages', async (_req, res) => {
    try {
      const stages = await searchRead('event.stage', [], ['id', 'name', 'pipe_end', 'sequence'], {
        order: 'sequence',
      });
      res.json(stages);
    } catch (err) {
      console.error('[GET /api/event-stages]', err.message);
      res.status(500).json({ error: err.message, odoo: err.odoo || null });
    }
  });

  app.post('/api/events/:id/finish', requireAdmin, async (_req, res) => {
    // Fase 2: aquí se disparará el envío real por correo.
    res.json({ ok: true, demo: true, phase: 'Fase 1' });
  });

  app.get('/api/meta/event-fields', async (_req, res) => {
    try {
      const result = await fieldsGet('event.event');
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message, odoo: err.odoo || null });
    }
  });

  app.get('/api/meta/registration-fields', async (_req, res) => {
    try {
      const result = await fieldsGet('event.registration');
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message, odoo: err.odoo || null });
    }
  });

  // Archivos del storage local servidos a través de /api/files/*.
  app.get('/api/files/*', async (req, res) => {
    try {
      const key = req.params[0];
      const { body, contentType } = await storage.get(key);
      res.setHeader('Content-Type', contentType || 'application/octet-stream');
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.send(body);
    } catch (err) {
      if (err.code === 'NotFound') return res.status(404).json({ error: 'Archivo no encontrado' });
      console.error('[GET /api/files]', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.use('/api', templatesRouter);
  app.use('/api', attendeesRouter);
  app.use('/api', sendRouter);

  app.use((err, _req, res, _next) => {
    console.error('[unhandled]', err);
    res.status(500).json({ error: err.message || 'Error interno' });
  });

  return app;
}

export default createApp;
