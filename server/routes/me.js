import { Router } from 'express';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';
import { requireAuth } from '../middleware/auth.js';
import { getUser, upsertUser } from '../auth/passwords.js';
import { storage } from '../storage/index.js';
import { buildShareLinks } from '../share/links.js';
import { isTestMode } from '../mail/transport.js';

const router = Router();

function base() { return (process.env.APP_URL || '').replace(/\/+$/, ''); }

function badgeToView(b) {
  const urlPublica = `${base()}/v/${b.folio}`;
  const pngUrl = `${base()}/api/files/${b.pngKey}`;
  const pdfUrl = `${base()}/api/files/${b.pdfKey}`;
  const fechaForYear = b.fecha ? new Date(b.fecha.replace(' ', 'T') + 'Z') : new Date();
  const share = buildShareLinks({
    evento: b.evento,
    folio: b.folio,
    urlPublica,
    pngUrl,
    year: fechaForYear.getFullYear(),
    month: fechaForYear.getMonth() + 1,
  });
  return {
    folio: b.folio,
    evento: b.evento,
    tipoEvento: b.tipoEvento,
    fecha: b.fecha,
    pie: b.pie,
    nombre: b.nombre,
    insigniaUrl: b.insigniaKey ? `${base()}/api/files/${b.insigniaKey}` : null,
    pngUrl, pdfUrl, urlPublica,
    share,
    status: b.status,
    isTest: !!b.isTest,
    sentAt: b.sentAt,
  };
}

// GET /api/me/badges
router.get('/me/badges', requireAuth, async (req, res, next) => {
  try {
    const r = await ddb.send(new QueryCommand({
      TableName: T.Badges.name,
      KeyConditionExpression: 'email = :e',
      ExpressionAttributeValues: { ':e': req.user.email.toLowerCase() },
    }));
    const items = (r.Items || []).filter((b) => (isTestMode() ? true : !b.isTest));
    items.sort((a, b) => (b.sentAt || b.createdAt || '').localeCompare(a.sentAt || a.createdAt || ''));
    res.json(items.map(badgeToView));
  } catch (err) { next(err); }
});

// GET /api/me/badges/:folio
router.get('/me/badges/:folio', requireAuth, async (req, res, next) => {
  try {
    const r = await ddb.send(new QueryCommand({
      TableName: T.Badges.name,
      IndexName: 'byFolio',
      KeyConditionExpression: 'folio = :f',
      ExpressionAttributeValues: { ':f': req.params.folio },
      Limit: 1,
    }));
    const b = r.Items?.[0];
    if (!b || b.email !== req.user.email.toLowerCase()) return res.status(404).json({ error: 'No encontrado' });
    res.json(badgeToView(b));
  } catch (err) { next(err); }
});

// GET /api/me/badges/:folio/pdf  → redirige al archivo (que ya tiene su propio guard)
router.get('/me/badges/:folio/pdf', requireAuth, async (req, res, next) => {
  try {
    const r = await ddb.send(new QueryCommand({
      TableName: T.Badges.name,
      IndexName: 'byFolio',
      KeyConditionExpression: 'folio = :f',
      ExpressionAttributeValues: { ':f': req.params.folio },
      Limit: 1,
    }));
    const b = r.Items?.[0];
    if (!b || b.email !== req.user.email.toLowerCase()) return res.status(404).json({ error: 'No encontrado' });
    if (!b.pdfKey) return res.status(404).json({ error: 'PDF no disponible' });
    const file = await storage.get(b.pdfKey);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="Constancia-${b.folio}.pdf"`);
    res.send(file.body);
  } catch (err) { next(err); }
});

// PUT /api/me/profile { nombre }
router.put('/me/profile', requireAuth, async (req, res, next) => {
  try {
    const nombre = (req.body?.nombre || '').trim();
    if (!nombre || nombre.length < 2) return res.status(400).json({ error: 'Nombre inválido.' });
    const u = await getUser(req.user.email);
    if (!u) return res.status(404).json({ error: 'Usuario no encontrado' });
    const upd = await upsertUser({ ...u, nombre });
    res.json({ email: upd.email, nombre: upd.nombre });
  } catch (err) { next(err); }
});

export default router;
