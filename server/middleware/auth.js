import { getSessionByRaw, touchIfNeeded, cookieOptions, SESSION_COOKIE } from '../auth/sessions.js';
import { getUser, roleFor, isAdminEmail } from '../auth/passwords.js';

/**
 * Lee la cookie `sid`, valida la sesión y pone req.user. No corta si no hay sesión.
 */
export async function loadSession(req, res, next) {
  try {
    const raw = req.cookies?.[SESSION_COOKIE];
    if (!raw) return next();
    const s = await getSessionByRaw(raw);
    if (!s) {
      res.clearCookie(SESSION_COOKIE, cookieOptions(0));
      return next();
    }
    const refreshed = await touchIfNeeded(s);
    const u = await getUser(s.email);
    req.user = {
      email: s.email,
      nombre: u?.nombre || null,
      role: roleFor(s.email),
    };
    req.session = refreshed;
    req.sessionRaw = raw;
    if (refreshed !== s) {
      const maxAge = refreshed.expiresAt - Math.floor(Date.now() / 1000);
      res.cookie(SESSION_COOKIE, raw, cookieOptions(maxAge));
    }
    return next();
  } catch (err) { next(err); }
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sesión requerida' });
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sesión requerida' });
  if (!isAdminEmail(req.user.email)) return res.status(403).json({ error: 'Se requiere rol admin' });
  next();
}

// CSRF simple: en operaciones de escritura exigimos el header de axios/fetch.
// Las GET quedan fuera porque no modifican estado.
export function csrfGuard(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  // Permitimos sin header si no hay sesión (ej. /api/auth/login) → ya tienen
  // su propia protección por rate limit + password. El objetivo del header es
  // evitar que un sitio tercero haga un POST con la cookie de un usuario.
  if (!req.cookies?.[SESSION_COOKIE]) return next();
  const hdr = req.headers['x-requested-with'];
  if (hdr === 'XMLHttpRequest') return next();
  return res.status(403).json({ error: 'CSRF: falta cabecera X-Requested-With' });
}
