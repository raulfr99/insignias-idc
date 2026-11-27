// Reinicia el envío de UN evento: borra todas sus constancias (Badges + PDF/PNG)
// y regresa la plantilla a "ready", para poder volver a enviar desde el botón.
// No toca Odoo, ni usuarios, ni correcciones de asistentes.
//
// Uso:  npm run db:reset-event -- 72
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const eventId = process.argv[2];
const force = process.argv.includes('--force');
if (!eventId || !/^\d+$/.test(eventId)) {
  console.error('Uso: npm run db:reset-event -- <eventId>');
  process.exit(1);
}
const prefix = process.env.TABLE_PREFIX || '';
if (prefix.startsWith('prod') && !force) {
  console.error(`TABLE_PREFIX="${prefix}" parece producción. Agrega --force si de verdad quieres hacerlo.`);
  process.exit(1);
}

const { DeleteCommand, UpdateCommand } = await import('@aws-sdk/lib-dynamodb');
const { ddb } = await import('../db/client.js');
const { T } = await import('../db/tables.js');
const { storage } = await import('../storage/index.js');
const { listBadgesByEvent } = await import('../send/pipeline.js');

const items = await listBadgesByEvent(eventId);
let deleted = 0;
for (const b of items) {
  if (b.pdfKey) { try { await storage.delete(b.pdfKey); } catch {} }
  if (b.pngKey) { try { await storage.delete(b.pngKey); } catch {} }
  await ddb.send(new DeleteCommand({ TableName: T.Badges.name, Key: { email: b.email, sk: b.sk } }));
  deleted++;
  console.log(`  borrada ${b.folio || b.sk} (${b.status}${b.isTest ? ', prueba' : ''})`);
}

try {
  await ddb.send(new UpdateCommand({
    TableName: T.EventTemplates.name,
    Key: { eventId: String(eventId) },
    UpdateExpression: 'SET #s = :r REMOVE sentAt, lastTestSendAt',
    ExpressionAttributeNames: { '#s': 'status' },
    ExpressionAttributeValues: { ':r': 'ready' },
  }));
} catch { /* sin plantilla: nada que actualizar */ }

console.log(`Evento ${eventId}: ${deleted} constancias borradas. Plantilla en "ready".`);
console.log('Reinicia el server (npm run dev) para limpiar el estado del envío en memoria.');
process.exit(0);
