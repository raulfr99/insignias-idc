// Repara campos de texto con U+FFFD en EventTemplates, AttendeeOverrides y Badges.
// Idempotente: si no hay nada que arreglar, no escribe.
//
// Uso:  npm run db:fix-encoding
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const { ScanCommand, PutCommand } = await import('@aws-sdk/lib-dynamodb');
const { ddb } = await import('../db/client.js');
const { T } = await import('../db/tables.js');

const REPLACEMENT = '�';

// Mapa de reparaciones conocidas (patrón → cadena correcta).
// Lo mantenemos corto; son los textos que generamos nosotros y sabemos cómo deberían verse.
const KNOWN = [
  [/Te.?rico\s+pr.?ctico/i, 'Teórico práctico'],
  [/Te.?rico/i, 'Teórico'],
  [/pr.?ctico/i, 'práctico'],
  [/direcci.?n/i, 'dirección'],
  [/participaci.?n/i, 'participación'],
  [/transmisi.?n/i, 'transmisión'],
  [/Streaming\s+CDMX/i, 'Streaming CDMX'],
];

const FALLBACK = {
  // campo → valor por defecto si no podemos recuperarlo
  formato: 'Teórico práctico',
  tipoEvento: 'seminario',
};

function tryRepair(value, fieldName) {
  if (!value || typeof value !== 'string' || !value.includes(REPLACEMENT)) return { changed: false };
  for (const [pat, rep] of KNOWN) {
    if (pat.test(value)) {
      const fixed = value.replace(pat, rep);
      if (!fixed.includes(REPLACEMENT)) return { changed: true, value: fixed, how: 'known' };
    }
  }
  if (Object.prototype.hasOwnProperty.call(FALLBACK, fieldName)) {
    return { changed: true, value: FALLBACK[fieldName], how: 'fallback' };
  }
  return { changed: false };
}

async function scanTable(name) {
  let last;
  const items = [];
  do {
    const r = await ddb.send(new ScanCommand({ TableName: name, ExclusiveStartKey: last }));
    items.push(...(r.Items || []));
    last = r.LastEvaluatedKey;
  } while (last);
  return items;
}

async function fixTable(logicalName, textFields) {
  const name = T[logicalName].name;
  const items = await scanTable(name);
  let fixed = 0;
  for (const item of items) {
    let dirty = false;
    for (const f of textFields) {
      if (f === 'pie' && Array.isArray(item.pie)) {
        const newPie = item.pie.map((v) => {
          const r = tryRepair(v, 'formato');
          if (r.changed) { dirty = true; return r.value; }
          return v;
        });
        if (dirty) item.pie = newPie;
        continue;
      }
      const r = tryRepair(item[f], f);
      if (r.changed) {
        console.log(`  ${logicalName}: ${f} = "${item[f]}" → "${r.value}" (${r.how})`);
        item[f] = r.value;
        dirty = true;
      }
    }
    if (dirty) {
      await ddb.send(new PutCommand({ TableName: name, Item: item }));
      fixed++;
    }
  }
  console.log(`[fix-encoding] ${logicalName}: ${fixed}/${items.length} arreglados.`);
  return fixed;
}

async function main() {
  console.log('[fix-encoding] empezando…');
  await fixTable('EventTemplates', ['tipoEvento', 'formato']);
  await fixTable('AttendeeOverrides', ['nombre', 'email']);
  await fixTable('Badges', ['nombre', 'evento', 'tipoEvento', 'pie']);
  console.log('[fix-encoding] listo.');
}

main().catch((e) => { console.error('[fix-encoding]', e); process.exit(1); });
