import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { createToken, getTokenByRaw, tokenState, markTokenUsed } from '../auth/tokens.js';
import {
  createSession, deleteSession, deleteAllSessionsForEmail,
  cookieOptions, SESSION_COOKIE,
} from '../auth/sessions.js';
import {
  getUser, upsertUser, hashPassword, verifyPassword,
  validatePasswordPolicy, isAdminEmail, roleFor, adminEmails,
} from '../auth/passwords.js';
import { requireAuth } from '../middleware/auth.js';
import { sendActivationMail, sendResetMail } from '../mail/authMails.js';

const router = Router();

// Rate limit común: 5 intentos / 15 min por IP + body.email.
// TODO Fase 5: mover el store a DynamoDB (hoy es en memoria).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${(req.body?.email || '').toLowerCase()}`,
  message: { error: 'Demasiados intentos. Intenta en 15 minutos.' },
});

const base = () => (process.env.APP_URL || '').replace(/\/+$/, '');

function persistSession(res, { raw, session }) {
  const maxAge = session.expiresAt - Math.floor(Date.now() / 1000);
  res.cookie(SESSION_COOKIE, raw, cookieOptions(maxAge));
}

function userView(u, email) {
  return { email, nombre: u?.nombre || null, role: roleFor(email) };
}

// POST /api/auth/activate/check { token }
router.post('/auth/activate/check', authLimiter, async (req, res, next) => {
  try {
    const t = (req.body?.token || '').trim();
    const item = await getTokenByRaw(t);
    const state = tokenState(item);
    if (state !== 'valid' || item.type !== 'activation') {
      return res.json({ valid: false, reason: state === 'used' ? 'usado' : state === 'expired' ? 'expirado' : 'invalido' });
    }
    const u = await getUser(item.email);
    res.json({ valid: true, email: item.email, nombre: u?.nombre || null });
  } catch (err) { next(err); }
});

// POST /api/auth/activate { token, password, passwordConfirm }
router.post('/auth/activate', authLimiter, async (req, res, next) => {
  try {
    const { token, password, passwordConfirm } = req.body || {};
    if (!password || password !== passwordConfirm) {
      return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
    }
    const err = validatePasswordPolicy(password);
    if (err) return res.status(400).json({ error: err });

    const item = await getTokenByRaw((token || '').trim());
    const state = tokenState(item);
    if (state !== 'valid' || item.type !== 'activation') {
      return res.status(400).json({ error: `Enlace ${state === 'used' ? 'ya usado' : state === 'expired' ? 'expirado' : 'inválido'}.` });
    }
    const email = item.email;
    let u = await getUser(email);
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(password);
    u = await upsertUser({ ...(u || { email, createdAt: now }), passwordHash, activatedAt: now });
    await markTokenUsed(item.token);

    const s = await createSession(email, { remember: false });
    persistSession(res, s);
    res.json({ user: userView(u, email) });
  } catch (err) { next(err); }
});

// POST /api/auth/login { email, password, remember }
router.post('/auth/login', authLimiter, async (req, res, next) => {
  try {
    const email = (req.body?.email || '').trim().toLowerCase();
    const password = req.body?.password || '';
    if (!email || !password) return res.status(400).json({ error: 'Correo y contraseña son requeridos.' });

    const u = await getUser(email);
    if (!u) return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    if (!u.passwordHash) return res.status(401).json({ code: 'NEEDS_ACTIVATION', error: 'Esta cuenta aún no tiene contraseña.' });

    const ok = await verifyPassword(password, u.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });

    const s = await createSession(email, { remember: !!req.body?.remember });
    persistSession(res, s);
    res.json({ user: userView(u, email) });
  } catch (err) { next(err); }
});

// POST /api/auth/request-link { email }
router.post('/auth/request-link', authLimiter, async (req, res, next) => {
  const GENERIC = { ok: true, info: 'Si el correo está registrado, te enviamos un enlace.' };
  try {
    const email = (req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Falta el correo.' });

    let u = await getUser(email);
    const isAdmin = isAdminEmail(email);

    // Admin sin cuenta: crearla para que pueda activarse por primera vez.
    if (!u && isAdmin) {
      u = await upsertUser({ email, createdAt: new Date().toISOString(), nombre: null });
    }
    if (!u) return res.json(GENERIC);

    try {
      if (!u.passwordHash) {
        const raw = await createToken({ type: 'activation', email });
        await sendActivationMail({ to: email, nombre: u.nombre, url: `${base()}/activar?token=${raw}` });
      } else {
        const raw = await createToken({ type: 'reset', email });
        await sendResetMail({ to: email, nombre: u.nombre, url: `${base()}/restablecer?token=${raw}` });
      }
    } catch (mailErr) {
      console.error('[request-link mail]', mailErr.message);
    }
    res.json(GENERIC);
  } catch (err) { next(err); }
});

// POST /api/auth/reset { token, password, passwordConfirm }
router.post('/auth/reset', authLimiter, async (req, res, next) => {
  try {
    const { token, password, passwordConfirm } = req.body || {};
    if (!password || password !== passwordConfirm) {
      return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
    }
    const err = validatePasswordPolicy(password);
    if (err) return res.status(400).json({ error: err });

    const item = await getTokenByRaw((token || '').trim());
    const state = tokenState(item);
    if (state !== 'valid' || item.type !== 'reset') {
      return res.status(400).json({ error: `Enlace ${state === 'used' ? 'ya usado' : state === 'expired' ? 'expirado' : 'inválido'}.` });
    }
    const email = item.email;
    const u = await getUser(email);
    if (!u) return res.status(400).json({ error: 'Cuenta no encontrada.' });

    const passwordHash = await hashPassword(password);
    await upsertUser({ ...u, passwordHash, resetAt: new Date().toISOString() });
    await markTokenUsed(item.token);
    await deleteAllSessionsForEmail(email);

    const s = await createSession(email, { remember: false });
    persistSession(res, s);
    res.json({ user: userView(u, email) });
  } catch (err) { next(err); }
});

// POST /api/auth/logout
router.post('/auth/logout', async (req, res, next) => {
  try {
    if (req.sessionRaw) await deleteSession(req.sessionRaw);
    res.clearCookie(SESSION_COOKIE, cookieOptions(0));
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// GET /api/auth/me
router.get('/auth/me', (req, res) => {
  // No-cache estricto: CloudFront no debe cachear este endpoint ni por un
  // segundo, porque depende del cookie `sid` y sería fuga de sesión.
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  if (!req.user) return res.status(401).json({ error: 'Sin sesión' });
  res.json(req.user);
});

// POST /api/auth/change-password
router.post('/auth/change-password', requireAuth, async (req, res, next) => {
  try {
    const { current, password, passwordConfirm } = req.body || {};
    if (!password || password !== passwordConfirm) return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
    const policy = validatePasswordPolicy(password);
    if (policy) return res.status(400).json({ error: policy });

    const u = await getUser(req.user.email);
    if (!u?.passwordHash) return res.status(400).json({ error: 'Cuenta no activada.' });
    const ok = await verifyPassword(current || '', u.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Contraseña actual incorrecta.' });

    const passwordHash = await hashPassword(password);
    await upsertUser({ ...u, passwordHash, passwordChangedAt: new Date().toISOString() });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

export default router;
