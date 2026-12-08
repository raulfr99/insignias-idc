import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import {
  getClaimTokenByRaw, claimTokenState, getBadgeByFolio,
  recordClaim, getClaimByFolio, listClaimsByOwner, registerClaimToken,
} from '../auth/claims.js';
import {
  createSession, cookieOptions, SESSION_COOKIE,
} from '../auth/sessions.js';
import {
  getUser, upsertUser, hashPassword, validatePasswordPolicy, roleFor,
} from '../auth/passwords.js';
import { sendClaimsPendingMail } from '../mail/authMails.js';

const router = Router();

const claimLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${(req.body?.email || '').toLowerCase()}`,
  message: { error: 'Demasiados intentos. Intenta en 15 minutos.' },
});

function persistSession(res, { raw, session }) {
  const maxAge = session.expiresAt - Math.floor(Date.now() / 1000);
  res.cookie(SESSION_COOKIE, raw, cookieOptions(maxAge));
}

function userView(u, email) {
  return { email, nombre: u?.nombre || null, role: roleFor(email) };
}

function tokenReasonText(state) {
  switch (state) {
    case 'used': return 'usado';
    case 'expired': return 'expirado';
    default: return 'invalido';
  }
}

// GET /api/claim/check?t=<raw>
// Valida sin consumir. Devuelve datos mínimos para pintar la pantalla.
router.get('/claim/check', claimLimiter, async (req, res, next) => {
  try {
    const raw = String(req.query.t || '').trim();
    const token = await getClaimTokenByRaw(raw);
    const state = claimTokenState(token);
    if (state !== 'valid') {
      return res.json({ valid: false, reason: tokenReasonText(state) });
    }
    const badge = await getBadgeByFolio(token.folio);
    if (!badge) return res.json({ valid: false, reason: 'invalido' });

    // Si ya fue reclamado por alguien más, bloqueamos reclamos adicionales.
    if (badge.claimedBy) {
      return res.json({
        valid: false,
        reason: 'ya_reclamada',
        claimedBy: badge.claimedBy,
      });
    }

    const session = req.user ? userView(await getUser(req.user.email), req.user.email) : null;
    res.json({
      valid: true,
      folio: badge.folio,
      evento: badge.evento,
      tipoEvento: badge.tipoEvento,
      destinatarioEmail: badge.email,
      destinatarioNombre: badge.nombre,
      fecha: badge.fecha,
      session,
    });
  } catch (err) { next(err); }
});

// POST /api/claim
// Body: { token, ownerEmail?, nombre?, password?, passwordConfirm? }
// - Si hay sesión activa: ignora credenciales y asocia el badge al usuario actual.
// - Si no hay sesión: obliga ownerEmail + password + passwordConfirm.
router.post('/claim', claimLimiter, async (req, res, next) => {
  try {
    const { token, ownerEmail, nombre, password, passwordConfirm } = req.body || {};
    const tok = await getClaimTokenByRaw(String(token || '').trim());
    const state = claimTokenState(tok);
    if (state !== 'valid') {
      return res.status(400).json({ error: `Enlace ${tokenReasonText(state)}.` });
    }
    const badge = await getBadgeByFolio(tok.folio);
    if (!badge) return res.status(400).json({ error: 'Insignia no encontrada.' });
    if (badge.claimedBy) {
      return res.status(409).json({ error: 'Esta insignia ya fue reclamada.' });
    }

    let owner, createdAccount = false;

    if (req.user) {
      owner = req.user.email.toLowerCase();
      await recordClaim({
        ownerEmail: owner, folio: badge.folio, eventId: badge.eventId,
        source: 'claim-authed', tokenHash: tok.token,
      });
      const u = await getUser(owner);
      return res.json({ ok: true, user: userView(u, owner), folio: badge.folio, createdAccount });
    }

    // Flujo sin sesión → crear cuenta y reclamar en el mismo paso.
    const email = (ownerEmail || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Correo inválido.' });
    }
    if (!password || password !== passwordConfirm) {
      return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
    }
    const policyErr = validatePasswordPolicy(password);
    if (policyErr) return res.status(400).json({ error: policyErr });

    let u = await getUser(email);
    const now = new Date().toISOString();
    if (u?.passwordHash) {
      // Cuenta ya existe: NO le sobreescribimos password; le decimos que entre.
      return res.status(409).json({
        code: 'ACCOUNT_EXISTS',
        error: 'Ya existe una cuenta con ese correo. Inicia sesión primero y vuelve a abrir este enlace.',
      });
    }
    const passwordHash = await hashPassword(password);
    u = await upsertUser({
      email,
      nombre: (nombre || badge.nombre || '').trim() || null,
      passwordHash,
      createdAt: u?.createdAt || now,
      activatedAt: now,
    });
    createdAccount = true;
    owner = email;

    await recordClaim({
      ownerEmail: owner, folio: badge.folio, eventId: badge.eventId,
      source: 'claim-signup', tokenHash: tok.token,
    });

    const s = await createSession(owner, { remember: false });
    persistSession(res, s);
    res.json({ ok: true, user: userView(u, owner), folio: badge.folio, createdAccount });
  } catch (err) { next(err); }
});

// POST /api/claim/request-pending  { email }
// Para asistentes históricos: busca badges emitidos a ese correo sin reclamar
// y manda un correo con los links de activación. Respuesta genérica.
router.post('/claim/request-pending', claimLimiter, async (req, res, next) => {
  const GENERIC = { ok: true, info: 'Si hay constancias asociadas a ese correo, te mandamos el detalle.' };
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Correo inválido.' });
    }

    // Buscamos badges emitidos a ese email (PK = email) sin claimedBy.
    const { QueryCommand } = await import('@aws-sdk/lib-dynamodb');
    const { ddb } = await import('../db/client.js');
    const { T } = await import('../db/tables.js');
    const r = await ddb.send(new QueryCommand({
      TableName: T.Badges.name,
      KeyConditionExpression: 'email = :e',
      ExpressionAttributeValues: { ':e': email },
    }));
    const pendientes = (r.Items || [])
      .filter((b) => !b.claimedBy && b.status === 'sent' && !b.isTest);

    if (!pendientes.length) return res.json(GENERIC);

    // Para cada una, generamos un nuevo claim token (los anteriores pueden haber
    // sido perdidos por el usuario; esto los invalida sin romper nada).
    const lines = [];
    for (const b of pendientes) {
      const { raw, hash } = await registerClaimToken({ eventId: b.eventId, folio: b.folio });
      try {
        const { UpdateCommand } = await import('@aws-sdk/lib-dynamodb');
        await ddb.send(new UpdateCommand({
          TableName: T.Badges.name,
          Key: { email: b.email, sk: b.sk },
          UpdateExpression: 'SET claimTokenHash = :h',
          ExpressionAttributeValues: { ':h': hash },
        }));
      } catch (_) { /* no-op */ }
      lines.push({ evento: b.evento, nombre: b.nombre, folio: b.folio, url: `${(process.env.APP_URL || '').replace(/\/+$/, '')}/claim?t=${raw}` });
    }

    try { await sendClaimsPendingMail({ to: email, items: lines }); }
    catch (e) { console.error('[request-pending mail]', e.message); }

    res.json(GENERIC);
  } catch (err) { next(err); }
});

// GET /api/claim/mine → lista reclamos del usuario autenticado (debug / soporte)
router.get('/claim/mine', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Sesión requerida' });
  const items = await listClaimsByOwner(req.user.email);
  res.json(items);
});

export default router;
