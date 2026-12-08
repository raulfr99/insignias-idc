// Etiquetas en español para la UI. Los valores internos (en DynamoDB) no cambian.

export const TEMPLATE_STATUS = {
  draft: 'Borrador',
  ready: 'Lista',
  sent: 'Enviada',
};

export const BADGE_STATUS = {
  generated: 'Generada',
  sent: 'Enviada',
  failed: 'Falló',
};

export function templateStatusLabel(s) {
  return TEMPLATE_STATUS[s] || s || '—';
}

export function badgeStatusLabel(s) {
  return BADGE_STATUS[s] || s || '—';
}

export function badgeStateLabel(badge) {
  if (!badge) return { label: 'No enviada', cls: 'tpl-missing' };
  if (badge.isTest) return { label: 'Prueba', cls: 'tpl-draft' };
  if (badge.status === 'sent') {
    const d = badge.sentAt ? badge.sentAt.slice(0, 10) : '';
    return { label: `Enviada ${d}`, cls: 'tpl-sent' };
  }
  if (badge.status === 'failed') return { label: `Falló: ${badge.error || 'error'}`, cls: 'tpl-missing' };
  if (badge.status === 'generated') return { label: 'Generada', cls: 'tpl-draft' };
  return { label: badge.status, cls: 'tpl-draft' };
}
