import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { GetCommand, PutCommand, DeleteCommand, BatchGetCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';
import { storage } from '../storage/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { read, searchRead } from '../odoo.js';
import { generateConstanciaPng } from '../constancias/render.js';
import { constanciaFromOdoo } from '../constancias/fromOdoo.js';
import { listOverrides } from './attendees.js';
import { applyOverride } from '../app.js';

const router = Router();
// Nota sobre límites: AWS Lambda Function URL acepta hasta 6 MB por request.
// Dejamos multer casi al tope (5.5 MB) para dar margen a los otros campos
// del multipart. Las validaciones por tipo abajo dan mensajes más claros al admin.
// Si el deploy migra a API Gateway + S3 presigned, estos caps pueden subir.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5.5 * 1024 * 1024 },
  // Garantiza que los campos de texto del multipart se decodifiquen como UTF-8
  // (evita que acentos se guarden como U+FFFD en Windows / curl).
  defParamCharset: 'utf8',
});

function hasReplacement(v) {
  return typeof v === 'string' && v.includes('�');
}

const TIPOS_EVENTO = ['seminario', 'curso', 'taller', 'diplomado', 'conferencia'];
const STATUS = ['draft', 'ready', 'sent'];
const DESCRIPCION_MAX = 20000;

// Sanitiza HTML del admin: solo removemos scripts, estilos y atributos on*/javascript:.
// El admin es un usuario interno de confianza, pero defendemos contra pegado accidental.
function sanitizeDescripcion(raw) {
  if (!raw) return '';
  let s = String(raw).slice(0, DESCRIPCION_MAX);
  s = s.replace(/<script[\s\S]*?<\/script>/gi, '');
  s = s.replace(/<style[\s\S]*?<\/style>/gi, '');
  s = s.replace(/<iframe[\s\S]*?<\/iframe>/gi, '');
  s = s.replace(/\son\w+\s*=\s*"[^"]*"/gi, '');
  s = s.replace(/\son\w+\s*=\s*'[^']*'/gi, '');
  s = s.replace(/\son\w+\s*=\s*[^\s>]+/gi, '');
  s = s.replace(/javascript\s*:/gi, '');
  return s.trim();
}

const EVENT_FIELDS = [
  'id', 'name', 'date_begin', 'date_end', 'date_tz',
  'address_id', 'in_online', 'organizer_id',
];

async function getTemplate(eventId) {
  const r = await ddb.send(new GetCommand({
    TableName: T.EventTemplates.name,
    Key: { eventId: String(eventId) },
  }));
  return r.Item || null;
}

async function putTemplate(tpl) {
  await ddb.send(new PutCommand({ TableName: T.EventTemplates.name, Item: tpl }));
}

// Valida la imagen de carrusel del landing (banner alusivo al evento).
// El carrusel es ancho (width 100% × min-height 540px → ~2.4:1 en desktop).
// Usamos 2400x1000 (2.4:1) para cubrir sin recortar en la mayoría de pantallas.
// PNG o JPG, max 5 MB. Normaliza a 2400x1000 JPEG.
async function validateAndNormalizeCarousel(file) {
  if (!file) return null;
  if (file.size > 5 * 1024 * 1024) {
    throw badRequest('La imagen de carrusel pesa más de 5 MB. Expórtala comprimida (JPG quality 85 suele bajar a 300-800 KB).');
  }
  if (!['image/png', 'image/jpeg'].includes(file.mimetype)) {
    throw badRequest('La imagen de carrusel debe ser PNG o JPG. Recibimos "' + file.mimetype + '".');
  }
  let meta;
  try { meta = await sharp(file.buffer).metadata(); }
  catch (_) { throw badRequest('No pudimos leer la imagen. Verifica que no esté dañada.'); }

  if (!meta.width || !meta.height) {
    throw badRequest('No pudimos obtener las dimensiones de la imagen.');
  }
  if (meta.width < 1800 || meta.height < 750) {
    throw badRequest(`La imagen es muy chica (${meta.width}x${meta.height}). Mínimo 1800x750, ideal 2400x1000.`);
  }
  const target = 2.4; // 2400 / 1000
  const ratio = meta.width / meta.height;
  const diff = Math.abs(ratio - target) / target;
  if (diff > 0.12) {
    throw badRequest(
      `La imagen de carrusel debe ser proporción 2.4:1 (±12%). Recibimos ${meta.width}x${meta.height}. `
      + 'Pide a diseño que la recorte a 2400x1000.',
    );
  }

  return await sharp(file.buffer)
    .resize(2400, 1000, { fit: 'cover', position: 'center' })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
}

// Valida el fondo de la constancia (marco dorado etc.) y lo normaliza al tamaño
// de impresión (1441x1296, mismo canvas que el .hbs). Acepta PNG o JPG.
async function validateAndNormalizeFondo(file) {
  if (!file) return null;
  if (file.size > 5 * 1024 * 1024) {
    throw badRequest('El fondo pesa más de 5 MB. Expórtalo como JPG quality 85 o PNG optimizado.');
  }
  if (!['image/png', 'image/jpeg'].includes(file.mimetype)) {
    throw badRequest('El fondo debe ser PNG o JPG. Recibimos "' + file.mimetype + '".');
  }
  let meta;
  try { meta = await sharp(file.buffer).metadata(); }
  catch (_) { throw badRequest('No pudimos leer el fondo. Verifica que el archivo no esté dañado.'); }

  if (!meta.width || !meta.height) {
    throw badRequest('No pudimos obtener las dimensiones del fondo.');
  }
  if (meta.width < 1200) {
    throw badRequest(`El fondo es muy chico (${meta.width}x${meta.height}). Mínimo 1200 de ancho, ideal 1441x1296.`);
  }
  // Aspect ratio objetivo = 1441/1296 ≈ 1.1119. Toleramos ±10%.
  const target = 1441 / 1296;
  const ratio = meta.width / meta.height;
  const diff = Math.abs(ratio - target) / target;
  if (diff > 0.10) {
    throw badRequest(
      `El fondo debe tener proporción ~1441x1296 (±10%). Recibimos ${meta.width}x${meta.height}. `
      + 'Pide a diseño que lo recorte en esa proporción.',
    );
  }

  // Normaliza a 1441x1296 JPEG calidad 90.
  const normalized = await sharp(file.buffer)
    .resize(1441, 1296, { fit: 'cover', position: 'center' })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
  return normalized;
}

// Valida la insignia en el server antes de guardarla.
// Devuelve el Buffer normalizado (1000x1000 PNG) o lanza con mensaje en español.
async function validateAndNormalizeInsignia(file) {
  if (!file) throw badRequest('Falta el archivo de insignia (campo "insignia").');
  if (file.size > 5 * 1024 * 1024) {
    throw badRequest('La insignia pesa más de 5 MB. Expórtala como PNG optimizado (tinypng.com la baja a ~200-500 KB).');
  }
  if (file.mimetype !== 'image/png') {
    throw badRequest('La insignia debe ser PNG. Recibimos "' + file.mimetype + '". Pide un PNG con fondo transparente.');
  }

  let meta;
  try {
    meta = await sharp(file.buffer).metadata();
  } catch (_) {
    throw badRequest('No pudimos leer la imagen. Verifica que el archivo no esté dañado.');
  }

  if (meta.format !== 'png') {
    throw badRequest('La insignia debe ser PNG. El contenido real del archivo no es PNG.');
  }
  if (!meta.hasAlpha) {
    throw badRequest('La insignia debe tener canal alfa (fondo transparente). El archivo recibido es opaco.');
  }
  if (!meta.width || !meta.height) {
    throw badRequest('No pudimos obtener las dimensiones de la imagen.');
  }
  if (meta.width < 800 || meta.height < 800) {
    throw badRequest(`La insignia es muy chica (${meta.width}x${meta.height}). Mínimo 800x800, ideal 1000x1000.`);
  }
  const ratio = meta.width / meta.height;
  if (Math.abs(ratio - 1) > 0.05) {
    throw badRequest(`La insignia debe ser cuadrada (±5%). Recibimos ${meta.width}x${meta.height}. Pide a diseño que la recorte en formato 1:1.`);
  }

  const normalized = await sharp(file.buffer)
    .resize(1000, 1000, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();

  return normalized;
}

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

async function loadEventFromOdoo(eventId) {
  const rows = await read('event.event', [Number(eventId)], EVENT_FIELDS);
  if (!rows?.length) throw Object.assign(new Error('Evento no encontrado'), { status: 404 });
  return rows[0];
}

// GET /api/events/:id/template
router.get('/events/:id/template', requireAdmin, async (req, res, next) => {
  try {
    const tpl = await getTemplate(req.params.id);
    if (!tpl) return res.status(404).json({ error: 'Este evento aún no tiene plantilla asignada' });
    res.json(tpl);
  } catch (err) { next(err); }
});

// PUT /api/events/:id/template  (multipart; insignia y fondo opcionales)
router.put(
  '/events/:id/template',
  requireAdmin,
  upload.fields([
    { name: 'insignia', maxCount: 1 },
    { name: 'fondo', maxCount: 1 },
    { name: 'carousel', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const eventId = String(req.params.id);
      const existing = await getTemplate(eventId);

      // Rechaza campos con U+FFFD (encoding roto) antes de guardar nada.
      for (const [k, v] of Object.entries(req.body || {})) {
        if (hasReplacement(v)) {
          return res.status(400).json({
            error: `El campo "${k}" tiene caracteres inválidos (codificación rota). Envíalo como UTF-8; desde curl usa --data-binary @archivo o -F campo=<archivo.utf8>.`,
          });
        }
      }

      const tipoEvento = (req.body.tipoEvento || existing?.tipoEvento || 'seminario').toLowerCase();
      if (!TIPOS_EVENTO.includes(tipoEvento)) {
        return res.status(400).json({ error: `tipoEvento inválido. Opciones: ${TIPOS_EVENTO.join(', ')}` });
      }

      const formato = req.body.formato || existing?.formato || 'Teórico práctico';

      const overrides = { ...(existing?.overrides || {}) };
      for (const k of ['horas', 'modalidad', 'ciudad']) {
        if (Object.prototype.hasOwnProperty.call(req.body, k)) {
          const v = req.body[k];
          if (v === '' || v == null) delete overrides[k];
          else overrides[k] = k === 'horas' ? Number(v) : String(v);
        }
      }

      // Descripción pública editable. El admin puede escribir HTML limitado que se
      // mostrará en la vista pública del evento. Si viene vacío, se borra el
      // override y se usa la descripción de Odoo como fallback.
      let descripcion = existing?.descripcion ?? null;
      if (Object.prototype.hasOwnProperty.call(req.body, 'descripcion')) {
        const d = sanitizeDescripcion(req.body.descripcion);
        descripcion = d || null;
      }

      let insigniaKey = existing?.insigniaKey || null;
      let fondoKey = existing?.fondoKey || null;
      let carouselKey = existing?.carouselKey || null;

      const insigniaFile = req.files?.insignia?.[0];
      const fondoFile = req.files?.fondo?.[0];
      const carouselFile = req.files?.carousel?.[0];

      if ((insigniaFile || fondoFile) && existing?.status === 'sent') {
        return res.status(409).json({
          error: 'Esta plantilla ya fue enviada. No se puede cambiar insignia ni fondo; usa "regenerar" para reenviar.',
        });
      }

      if (insigniaFile) {
        const normalized = await validateAndNormalizeInsignia(insigniaFile);
        const key = `templates/${eventId}/insignia.png`;
        await storage.put(key, normalized, { contentType: 'image/png' });
        insigniaKey = key;
      }

      if (fondoFile) {
        const normalized = await validateAndNormalizeFondo(fondoFile);
        const key = `templates/${eventId}/fondo.jpg`;
        await storage.put(key, normalized, { contentType: 'image/jpeg' });
        fondoKey = key;
      }

      if (carouselFile) {
        const normalized = await validateAndNormalizeCarousel(carouselFile);
        const key = `templates/${eventId}/carousel.jpg`;
        await storage.put(key, normalized, { contentType: 'image/jpeg' });
        carouselKey = key;
      }

      // "borrar fondo" explícito: body.resetFondo = 'true' vuelve al default del asset.
      if (String(req.body.resetFondo || '').toLowerCase() === 'true' && fondoKey) {
        try { await storage.delete(fondoKey); } catch (_) { /* ok */ }
        fondoKey = null;
      }
      if (String(req.body.resetCarousel || '').toLowerCase() === 'true' && carouselKey) {
        try { await storage.delete(carouselKey); } catch (_) { /* ok */ }
        carouselKey = null;
      }

      const now = new Date().toISOString();
      const tpl = {
        eventId,
        insigniaKey,
        fondoKey,
        carouselKey,
        tipoEvento,
        formato,
        overrides,
        descripcion,
        status: existing?.status || (insigniaKey ? 'ready' : 'draft'),
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        updatedBy: req.user?.email || 'unknown',
      };
      await putTemplate(tpl);
      res.json(tpl);
    } catch (err) {
      if (err.status === 400) return res.status(400).json({ error: err.message });
      next(err);
    }
  },
);

// POST /api/events/:id/template/copy-from/:otherId
router.post('/events/:id/template/copy-from/:otherId', requireAdmin, async (req, res, next) => {
  try {
    const target = String(req.params.id);
    const source = String(req.params.otherId);
    if (target === source) return res.status(400).json({ error: 'El evento origen y destino son el mismo' });
    const src = await getTemplate(source);
    if (!src) return res.status(404).json({ error: 'El evento origen no tiene plantilla para copiar' });

    const existing = await getTemplate(target);
    if (existing?.status === 'sent') {
      return res.status(409).json({ error: 'La plantilla destino ya fue enviada; no se puede sobrescribir en Fase 1' });
    }

    let insigniaKey = src.insigniaKey;
    if (src.insigniaKey) {
      const { body } = await storage.get(src.insigniaKey);
      insigniaKey = `templates/${target}/insignia.png`;
      await storage.put(insigniaKey, body, { contentType: 'image/png' });
    }

    let fondoKey = src.fondoKey || null;
    if (src.fondoKey) {
      const { body, contentType } = await storage.get(src.fondoKey);
      fondoKey = `templates/${target}/fondo.jpg`;
      await storage.put(fondoKey, body, { contentType: contentType || 'image/jpeg' });
    }

    const now = new Date().toISOString();
    const tpl = {
      eventId: target,
      insigniaKey,
      fondoKey,
      tipoEvento: src.tipoEvento,
      formato: src.formato,
      overrides: { ...(src.overrides || {}) },
      descripcion: null, // no copiamos descripción: cada evento tiene su texto
      status: 'ready',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      updatedBy: req.user?.email || 'unknown',
      copiedFrom: source,
    };
    await putTemplate(tpl);
    res.json(tpl);
  } catch (err) { next(err); }
});

// GET /api/events/:id/template/preview.png?attendeeId=
router.get('/events/:id/template/preview.png', requireAdmin, async (req, res, next) => {
  try {
    const eventId = String(req.params.id);
    const tpl = await getTemplate(eventId);
    if (!tpl) return res.status(404).json({ error: 'Este evento aún no tiene plantilla asignada' });

    const event = await loadEventFromOdoo(eventId);

    let registration;
    if (req.query.attendeeId) {
      const rows = await read('event.registration', [Number(req.query.attendeeId)], ['id', 'name', 'email']);
      if (rows?.length) registration = rows[0];
    }
    if (!registration) {
      const list = await searchRead('event.registration', [['event_id', '=', Number(eventId)]],
        ['id', 'name', 'email'], { limit: 1, order: 'create_date desc' });
      registration = list?.[0];
    }
    if (!registration) {
      registration = { id: 0, name: 'Nombre de ejemplo', email: 'ejemplo@idconline.mx' };
    } else {
      // Aplica override (nombre/correo corregidos) para que la preview coincida con el envío.
      const overrides = await listOverrides(eventId);
      const merged = applyOverride(registration, overrides[String(registration.id)]);
      registration = { ...registration, name: merged.effectiveName, email: merged.effectiveEmail };
    }

    const overrides = {
      ...(tpl.overrides || {}),
      tipoEvento: tpl.tipoEvento,
      formato: tpl.formato,
      insignia: tpl.insigniaKey ? `storage:${tpl.insigniaKey}` : undefined,
      fondo: tpl.fondoKey ? `storage:${tpl.fondoKey}` : undefined,
    };
    const data = constanciaFromOdoo(event, registration, overrides);
    const png = await generateConstanciaPng(data, 1);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(png);
  } catch (err) { next(err); }
});

// DELETE /api/events/:id/template
router.delete('/events/:id/template', requireAdmin, async (req, res, next) => {
  try {
    const eventId = String(req.params.id);
    const tpl = await getTemplate(eventId);
    if (!tpl) return res.status(404).json({ error: 'No existe plantilla para este evento' });
    if (tpl.status === 'sent') {
      return res.status(409).json({ error: 'La plantilla ya fue enviada; no se puede eliminar' });
    }
    if (tpl.insigniaKey) {
      try { await storage.delete(tpl.insigniaKey); } catch (_) { /* ok */ }
    }
    if (tpl.fondoKey) {
      try { await storage.delete(tpl.fondoKey); } catch (_) { /* ok */ }
    }
    if (tpl.carouselKey) {
      try { await storage.delete(tpl.carouselKey); } catch (_) { /* ok */ }
    }
    await ddb.send(new DeleteCommand({ TableName: T.EventTemplates.name, Key: { eventId } }));
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// GET /api/templates?ids=1,2,3  (batch, público para que la lista de eventos pinte badges)
router.get('/templates', async (req, res, next) => {
  try {
    const ids = String(req.query.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!ids.length) return res.json({});

    const out = {};
    const CHUNK = 100;
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK);
      const r = await ddb.send(new BatchGetCommand({
        RequestItems: {
          [T.EventTemplates.name]: {
            Keys: chunk.map((eventId) => ({ eventId })),
            ProjectionExpression: 'eventId, #s, insigniaKey, fondoKey, carouselKey, tipoEvento, updatedAt, descripcion',
            ExpressionAttributeNames: { '#s': 'status' },
          },
        },
      }));
      for (const item of r.Responses?.[T.EventTemplates.name] || []) {
        out[item.eventId] = item;
      }
    }
    res.json(out);
  } catch (err) { next(err); }
});

export default router;
