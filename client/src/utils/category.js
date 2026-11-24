// Mapeo de categoria IDC -> color + etiqueta visual.
// Se intenta deducir desde el nombre del evento y sus tags.

export const CATEGORIES = {
  fiscal:        { key: 'fiscal',        label: 'FISCAL',               color: '#F58220' },
  seguridad:     { key: 'seguridad',     label: 'SEGURIDAD SOCIAL',     color: '#8E4A9E' },
  comercio:      { key: 'comercio',      label: 'COMERCIO EXTERIOR',    color: '#1E4E8C' },
  juridico:      { key: 'juridico',      label: 'JURIDICO EMPRESARIAL', color: '#7CB342' },
  finanzas:      { key: 'finanzas',      label: 'FINANZAS',             color: '#C2185B' },
  laboral:       { key: 'laboral',       label: 'LABORAL',              color: '#29B6D5' },
  general:       { key: 'general',       label: 'IDC',                  color: '#CF1A20' },
};

const RULES = [
  { key: 'fiscal',    rx: /fiscal|isr|iva|sat|impuest|cfdi|fac(tur|a)|retenci/i },
  { key: 'seguridad', rx: /seguridad\s+social|imss|infonavit|ssocial|prestaci/i },
  { key: 'comercio',  rx: /comercio\s+exterior|aduan|import|export|incoterms|arancel/i },
  { key: 'juridico',  rx: /jur[ií]dic|mercantil|contrat|civil|penal|corpor|societ/i },
  { key: 'finanzas',  rx: /finan|contab|tesorer|presupuest|flujo|npe|niff|ifrs/i },
  { key: 'laboral',   rx: /labor(al)?|n[oó]mina|outsourc|reparto|utilidad(es)?|rh\b/i },
];

export function detectCategory(event) {
  const haystack = [
    event?.name,
    Array.isArray(event?.tag_ids_names) ? event.tag_ids_names.join(' ') : '',
    event?.event_type_id?.[1],
    event?.event_type_idc?.[1],
  ].filter(Boolean).join(' ');

  for (const { key, rx } of RULES) {
    if (rx.test(haystack)) return CATEGORIES[key];
  }
  return CATEGORIES.general;
}
