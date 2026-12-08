// Libera un claim mal asignado. Uso:
//   node server/scripts/release-claim.js <folio>
//
// Borra la entrada en BadgeClaims para ese folio y limpia claimedBy en Badges
// para que el dueño real pueda reclamarlo desde /mis-insignias.
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const folio = (process.argv[2] || '').trim();
if (!folio) {
  console.log('Uso: node server/scripts/release-claim.js <folio>');
  process.exit(1);
}

const { DeleteCommand, UpdateCommand, QueryCommand } = await import('@aws-sdk/lib-dynamodb');
const { ddb } = await import('../db/client.js');
const { T } = await import('../db/tables.js');

// Busca la entrada en BadgeClaims via GSI byFolio
const r = await ddb.send(new QueryCommand({
  TableName: T.BadgeClaims.name,
  IndexName: 'byFolio',
  KeyConditionExpression: 'folio = :f',
  ExpressionAttributeValues: { ':f': folio },
}));
const existing = r.Items?.[0];

if (!existing) {
  console.log(`[info] No hay BadgeClaim para ${folio}. Nada que liberar.`);
} else {
  await ddb.send(new DeleteCommand({
    TableName: T.BadgeClaims.name,
    Key: { ownerEmail: existing.ownerEmail, folio },
  }));
  console.log(`[ok] Eliminado BadgeClaim ${folio} (owner=${existing.ownerEmail})`);
}

// Busca el badge y limpia claimedBy si estuviera marcado
const r2 = await ddb.send(new QueryCommand({
  TableName: T.Badges.name,
  IndexName: 'byFolio',
  KeyConditionExpression: 'folio = :f',
  ExpressionAttributeValues: { ':f': folio },
  Limit: 1,
}));
const badge = r2.Items?.[0];
if (badge && badge.claimedBy) {
  await ddb.send(new UpdateCommand({
    TableName: T.Badges.name,
    Key: { email: badge.email, sk: badge.sk },
    UpdateExpression: 'REMOVE claimedBy, claimedAt',
  }));
  console.log(`[ok] Limpiado claimedBy del badge ${folio}`);
}

console.log(`[done] ${folio} está libre. El dueño real (${badge?.email || '?'}) puede reclamarlo desde /mis-insignias.`);
