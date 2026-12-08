import { Router } from 'express';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';
import { requireAuth } from '../middleware/auth.js';
import { getUser, upsertUser } from '../auth/passwords.js';
import { storage } from '../storage/index.js';
import { buildShareLinks } from '../share/links.js';
import { isTestMode } from '../mail/transport.js';
import { listClaimsByOwner, getBadgeByFolio, getClaimByFolio, recordClaim } from '../auth/claims.js';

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
// Devuelve dos bloques en un solo array, con bandera `pending`:
//   - claimed: BadgeClaims del usuario (ya son suyas).
//   - pending: badges emitidos a su correo pero sin reclamar por nadie.
// Esto resuelve el caso típico: el usuario tiene constancia en su buzón y
// no activó el link `/claim?t=...` — igual la ve, con botón "Reclamar".
router.get('/me/badges', requireAuth, async (req, res, next) => {
  try {
    const email = req.user.email.toLowerCase();

    // 1) Ya reclamadas por mí
    const myClaims = await listClaimsByOwner(email);
    const claimed = [];
    for (const c of myClaims) {
      const b = await getBadgeByFolio(c.folio);
      if (!b) continue;
      if (!isTestMode() && b.isTest) continue;
      claimed.push({ ...b, claimedAt: c.claimedAt });
    }

    // 2) Pendientes: emitidas a mi correo, status=sent, sin ningún BadgeClaim.
    const r = await ddb.send(new QueryCommand({
      TableName: T.Badges.name,
      KeyConditionExpression: 'email = :e',
      ExpressionAttributeValues: { ':e': email },
    }));
    const byEmail = r.Items || [];
    const alreadyClaimedFolios = new Set(claimed.map((b) => b.folio));

    const pending = [];
    for (const b of byEmail) {
      if (alreadyClaimedFolios.has(b.folio)) continue;
      if (b.status !== 'sent') continue;
      if (!isTestMode() && b.isTest) continue;
      // ¿Hay algún claim para este folio (de otro user)?
      const otherClaim = await getClaimByFolio(b.folio);
      if (otherClaim) continue; // atrapado por otro — admin lo libera
      pending.push(b);
    }

    claimed.sort((a, b) => (b.sentAt || b.claimedAt || b.createdAt || '')
      .localeCompare(a.sentAt || a.claimedAt || a.createdAt || ''));
    pending.sort((a, b) => (b.sentAt || b.createdAt || '')
      .localeCompare(a.sentAt || a.createdAt || ''));

    const out = [
      ...claimed.map((b) => ({ ...badgeToView(b), pending: false })),
      ...pending.map((b) => ({ ...badgeToView(b), pending: true })),
    ];
    res.json(out);
  } catch (err) { next(err); }
});

// POST /api/me/badges/claim  { folio }
// Permite al usuario reclamar una constancia emitida a su correo (sin pasar
// por el link `/claim?t=...` del email). Requisitos:
//   - badge.email === req.user.email
//   - no existe BadgeClaim previo para ese folio (ni mío ni de otros)
router.post('/me/badges/claim', requireAuth, async (req, res, next) => {
  try {
    const folio = String(req.body?.folio || '').trim();
    if (!folio) return res.status(400).json({ error: 'Falta folio.' });
    const email = req.user.email.toLowerCase();

    const badge = await getBadgeByFolio(folio);
    if (!badge) return res.status(404).json({ error: 'Constancia no encontrada.' });
    if ((badge.email || '').toLowerCase() !== email) {
      return res.status(403).json({ error: 'Esta constancia no fue emitida a tu correo.' });
    }

    const existing = await getClaimByFolio(folio);
    if (existing) {
      if (existing.ownerEmail?.toLowerCase() === email) {
        return res.json({ ok: true, info: 'Ya estaba en tu cuenta.' });
      }
      return res.status(409).json({
        error: 'Esta constancia ya fue reclamada por otra cuenta. Si es un error, contacta a soporte.',
      });
    }

    await recordClaim({
      ownerEmail: email,
      folio,
      eventId: badge.eventId,
      source: 'self-claim',
    });
    res.json({ ok: true, folio });
  } catch (err) { next(err); }
});

// GET /api/me/badges/:folio
// Autoriza si:
//   - existe un BadgeClaim para (user, folio), O
//   - el badge fue emitido al correo del user y aún no lo ha reclamado nadie.
// El segundo caso evita que el usuario no pueda entrar al detalle para reclamar.
router.get('/me/badges/:folio', requireAuth, async (req, res, next) => {
  try {
    const email = req.user.email.toLowerCase();
    const b = await getBadgeByFolio(req.params.folio);
    if (!b) return res.status(404).json({ error: 'No encontrado' });

    const claim = await getClaimByFolio(b.folio);
    const isMyClaim = claim?.ownerEmail?.toLowerCase() === email;
    const isMyPending = !claim && (b.email || '').toLowerCase() === email;

    if (!isMyClaim && !isMyPending) {
      return res.status(404).json({ error: 'No encontrado' });
    }
    res.json({ ...badgeToView(b), pending: !isMyClaim });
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
