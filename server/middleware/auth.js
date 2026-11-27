// TODO Fase 3: validar sesión real contra Sessions (DynamoDB) y comparar email
// contra ADMIN_EMAILS. Por ahora deja pasar todo para no bloquear Fase 1/2.
export function requireAdmin(req, _res, next) {
  req.admin = { email: 'admin@local', demo: true };
  next();
}
