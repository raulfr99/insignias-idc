// Convierte un event.event + event.registration de Odoo en los datos de la plantilla.
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// En Odoo, event.address_id suele traer el nombre del partner organizador
// ("IDC ASESORES Y CONSULTORES"), que es basura como "ciudad". Detectamos esos
// nombres corporativos para no inflar la modalidad con el nombre completo.
const COMPANY_RX = /asesor|consultor|idc|\bs\.?a\.?\b|\bs\.?c\.?\b|\bsapi\b|\bsrl\b/i;
function looksLikeCompany(s) {
  if (!s) return false;
  return COMPANY_RX.test(s) || s.length > 30;
}
function cleanCiudad(addr) {
  if (!addr || looksLikeCompany(addr)) return '';
  return addr;
}

// Odoo entrega "YYYY-MM-DD HH:mm:ss" en UTC.
function parseOdooDate(v) {
  if (!v) return null;
  const d = new Date(v.replace(' ', 'T') + 'Z');
  return isNaN(d) ? null : d;
}

function fechaLarga(value, tz = 'America/Mexico_City') {
  const d = parseOdooDate(value);
  if (!d) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('es-MX', { timeZone: tz, day: '2-digit', month: 'numeric', year: 'numeric' })
      .formatToParts(d).map((p) => [p.type, p.value]),
  );
  return `${parts.day} ${MESES[Number(parts.month) - 1]} ${parts.year}`;
}

function horas(begin, end) {
  const a = parseOdooDate(begin);
  const b = parseOdooDate(end);
  if (!a || !b) return null;
  return Math.max(1, Math.round((b - a) / 36e5));
}

/**
 * @param event        registro de event.event (como lo devuelve /api/events/:id)
 * @param registration registro de event.registration
 * @param overrides    lo que quieras forzar por evento: { insignia, tipoEvento, horas, modalidad, formato, pie }
 */
export function constanciaFromOdoo(event, registration, overrides = {}) {
  const h = overrides.horas ?? horas(event.date_begin, event.date_end);
  const ciudad = overrides.ciudad ?? cleanCiudad(event.address_id?.[1]);
  const modalidad = overrides.modalidad ?? (
    event.in_online
      ? (ciudad ? `Streaming ${ciudad}` : 'En línea')
      : (ciudad ? `Presencial ${ciudad}` : 'Presencial')
  );

  const pie = overrides.pie ?? [
    fechaLarga(event.date_begin, event.date_tz || undefined),
    modalidad,
    h ? `${h} ${h === 1 ? 'hora' : 'horas'}` : null,
    overrides.formato ?? 'Teórico práctico',
  ].filter(Boolean);

  return {
    nombre: (registration.name || '').trim(),
    evento: event.name,
    tipoEvento: overrides.tipoEvento ?? 'seminario',
    pie,
    insignia: overrides.insignia,                 // undefined => insignias/default.png
    fondo: overrides.fondo,                       // undefined => assets/fondo.png
    folio: overrides.folio ?? `IDC-${event.id}-${registration.id}`,
  };
}
