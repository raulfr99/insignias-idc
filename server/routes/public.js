// Endpoints públicos (sin requireAdmin): el cliente final puede ver los
// eventos próximos y mandar una solicitud de interés que llega por correo
// al equipo comercial. NO expone asistentes, overrides ni badges.
import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';
import { read, searchRead } from '../odoo.js';
import { sendInterestMail } from '../mail/authMails.js';

const router = Router();

const interestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${(req.body?.email || '').toLowerCase()}`,
  message: { error: 'Demasiadas solicitudes. Intenta en 15 minutos.' },
});

// Campos públicos: NO exponemos user_id, organizer_id email, seats_taken, etc.
const EVENT_PUBLIC_FIELDS = [
  'id', 'name', 'date_begin', 'date_end', 'date_tz',
  'address_id', 'in_online', 'event_type_idc',
  'seats_max', 'seats_limited', 'description',
];

function parseOdooDate(v) {
  if (!v) return null;
  const d = new Date(v.replace(' ', 'T') + 'Z');
  return isNaN(d) ? null : d;
}

function toPublicEvent(e) {
  return {
    id: e.id,
    name: e.name,
    date_begin: e.date_begin,
    date_end: e.date_end,
    tipo: e.event_type_idc?.[1] || null,
    isOnline: !!e.in_online,
    ubicacion: e.address_id?.[1] || null,
    description: e.description || null,
    cupo: e.seats_limited ? e.seats_max : null,
  };
}

// GET /api/public/events — eventos a futuro + los últimos 30 días.
router.get('/public/events', async (req, res, next) => {
  try {
    // El JSON puede cambiar cada vez que un admin actualiza un template; no
    // queremos que ni el browser ni CloudFront sirvan versiones viejas.
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const now = new Date();
    const past30 = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
    const iso = past30.toISOString().slice(0, 19).replace('T', ' ');
    const rows = await searchRead('event.event',
      [['date_end', '>=', iso]],
      EVENT_PUBLIC_FIELDS,
      { order: 'date_begin asc', limit: 200 },
    );
    const items = rows.map(toPublicEvent);

    // Enlazar plantilla (sólo insigniaKey y fondoKey) para que el cliente
    // vea "esta es la insignia que recibirás".
    const templateIds = items.map((e) => String(e.id));
    const templates = {};
    const CHUNK = 100;
    const { BatchGetCommand } = await import('@aws-sdk/lib-dynamodb');
    for (let i = 0; i < templateIds.length; i += CHUNK) {
      const chunk = templateIds.slice(i, i + CHUNK);
      const r = await ddb.send(new BatchGetCommand({
        RequestItems: {
          [T.EventTemplates.name]: {
            Keys: chunk.map((eventId) => ({ eventId })),
            ProjectionExpression: 'eventId, insigniaKey, fondoKey, carouselKey, updatedAt',
          },
        },
      }));
      for (const it of r.Responses?.[T.EventTemplates.name] || []) {
        templates[it.eventId] = it;
      }
    }

    res.json(items.map((e) => {
      const t = templates[String(e.id)];
      // Cache-buster: CloudFront a veces ignora el Cache-Control:no-store del
      // origen. Añadiendo ?v=<updatedAt> cada re-upload cambia la URL y se
      // invalida el edge cache sin tener que lanzar una invalidation manual.
      const v = t?.updatedAt ? `?v=${encodeURIComponent(t.updatedAt)}` : '';
      return {
        ...e,
        insigniaUrl: t?.insigniaKey ? `/api/files/${t.insigniaKey}${v}` : null,
        carouselUrl: t?.carouselKey ? `/api/files/${t.carouselKey}${v}` : null,
      };
    }));
  } catch (err) {
    console.error('[GET /public/events]', err.name, err.message, err.stack);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/public/events/:id — detalle público, sin asistentes.
router.get('/public/events/:id', async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const id = parseInt(req.params.id, 10);
    const rows = await read('event.event', [id], EVENT_PUBLIC_FIELDS);
    if (!rows?.length) return res.status(404).json({ error: 'Evento no encontrado' });
    const e = toPublicEvent(rows[0]);

    const tplRes = await ddb.send(new GetCommand({
      TableName: T.EventTemplates.name,
      Key: { eventId: String(id) },
    }));
    const tpl = tplRes.Item;
    // El admin puede sobrescribir la descripción desde el panel. Si no, usamos
    // la de Odoo (puede ser el bloque de marketing de la página).
    const description = tpl?.descripcion || e.description || null;
    const v = tpl?.updatedAt ? `?v=${encodeURIComponent(tpl.updatedAt)}` : '';
    res.json({
      ...e,
      description,
      insigniaUrl: tpl?.insigniaKey ? `/api/files/${tpl.insigniaKey}${v}` : null,
      fondoUrl: tpl?.fondoKey ? `/api/files/${tpl.fondoKey}${v}` : null,
      carouselUrl: tpl?.carouselKey ? `/api/files/${tpl.carouselKey}${v}` : null,
      hasTemplate: !!tpl,
    });
  } catch (err) {
    console.error('[GET /public/events/:id]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/public/badges/:folio
// Verificación pública de una constancia emitida. SIN datos personales extra
// (solo nombre del destinatario, evento, fecha y folio).
router.get('/public/badges/:folio', async (req, res, next) => {
  try {
    const { getBadgeByFolio } = await import('../auth/claims.js');
    const b = await getBadgeByFolio(req.params.folio);
    if (!b) return res.status(404).json({ error: 'Constancia no encontrada' });
    if (b.isTest) return res.status(404).json({ error: 'Constancia no válida' });
    const base = (process.env.APP_URL || '').replace(/\/+$/, '');
    res.json({
      valid: true,
      folio: b.folio,
      nombre: b.nombre,
      evento: b.evento,
      tipoEvento: b.tipoEvento,
      fecha: b.fecha,
      pie: b.pie,
      pngUrl: b.pngKey ? `${base}/api/files/${b.pngKey}` : null,
      emitidoPor: 'IDC Asesor Fiscal, Jurídico y Laboral',
      status: b.status,
    });
  } catch (err) {
    console.error('[GET /public/badges/:folio]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/public/events/:id/interest
// Body: { nombre, email, telefono?, mensaje? }
// Manda un correo al equipo comercial (INTEREST_TO en .env).
router.post('/public/events/:id/interest', interestLimiter, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const nombre = String(req.body?.nombre || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const telefono = String(req.body?.telefono || '').trim();
    const mensaje = String(req.body?.mensaje || '').trim();

    if (!nombre || nombre.length < 2) return res.status(400).json({ error: 'Nombre inválido.' });
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Correo inválido.' });
    }
    if (mensaje.length > 2000) {
      return res.status(400).json({ error: 'El mensaje es demasiado largo (máx. 2000 caracteres).' });
    }

    const rows = await read('event.event', [id], ['id', 'name', 'date_begin', 'date_end', 'event_type_idc']);
    if (!rows?.length) return res.status(404).json({ error: 'Evento no encontrado.' });
    const event = rows[0];

    try {
      await sendInterestMail({
        event: {
          id: event.id,
          name: event.name,
          fecha: event.date_begin,
          tipo: event.event_type_idc?.[1] || null,
        },
        contacto: { nombre, email, telefono, mensaje },
        sessionUser: req.user?.email || null,
      });
    } catch (mailErr) {
      console.error('[interest mail]', mailErr.message);
      return res.status(502).json({ error: 'No pudimos enviar tu solicitud, intenta en un momento.' });
    }

    res.json({ ok: true, info: 'Recibimos tu solicitud. Te contactaremos pronto.' });
  } catch (err) {
    console.error('[POST /public/events/:id/interest]', err.message);
    res.status(500).json({ error: err.message });
  }
});

export default router;
