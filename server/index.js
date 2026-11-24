import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../.env') });

const { searchRead, read, write, fieldsGet } = await import('./odoo.js');

const app = express();
app.use(cors());
app.use(express.json());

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

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    odoo_url: process.env.REACT_APP_ODOO_URL,
    db: process.env.REACT_APP_ODOO_DB,
    uid: process.env.REACT_APP_ODOO_UID,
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
    const attendees = await searchRead(
      'event.registration',
      [['event_id', '=', id]],
      REGISTRATION_FIELDS,
      { order: 'create_date desc' },
    );
    res.json(attendees);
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

app.post('/api/events/:id/finish', async (_req, res) => {
  // Demo: no toca Odoo todavia. Cuando confirmes, aqui movemos stage_id al
  // event.stage con pipe_end=true y/o disparamos envio real por mail.mail.
  res.json({ ok: true, demo: true });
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

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`[insignias-idc] server listo en http://localhost:${PORT}`);
  console.log(`[odoo] ${process.env.REACT_APP_ODOO_URL} db=${process.env.REACT_APP_ODOO_DB} uid=${process.env.REACT_APP_ODOO_UID}`);
});
