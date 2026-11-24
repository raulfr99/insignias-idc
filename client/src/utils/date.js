const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

// Odoo entrega fechas en formato "YYYY-MM-DD HH:mm:ss" en UTC (sin TZ info).
export function parseOdooDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const normalized = value.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d;
}

export function formatLong(value) {
  const d = parseOdooDate(value);
  if (!d) return '';
  return `${d.getDate()} de ${MESES[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatShortMonthYear(value) {
  const d = parseOdooDate(value);
  if (!d) return '';
  return `${capitalize(MESES[d.getMonth()])} ${d.getFullYear()}`;
}

export function formatBadgeDate(value) {
  const d = parseOdooDate(value);
  if (!d) return '';
  return `${String(d.getDate()).padStart(2, '0')} ${MESES[d.getMonth()].toUpperCase()} ${d.getFullYear()}`;
}

export function hoursBetween(start, end) {
  const a = parseOdooDate(start);
  const b = parseOdooDate(end);
  if (!a || !b) return null;
  return Math.max(0, Math.round((b - a) / (1000 * 60 * 60)));
}

export function eventStatus(start, end) {
  const now = new Date();
  const a = parseOdooDate(start);
  const b = parseOdooDate(end);
  if (!a || !b) return 'unknown';
  if (now < a) return 'upcoming';
  if (now > b) return 'finished';
  return 'live';
}

export const STATUS_LABEL = {
  live: 'En curso',
  upcoming: 'Proximo',
  finished: 'Terminado',
  unknown: '-',
};

function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
