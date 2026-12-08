// Simula lo que hace /api/me/badges para cada usuario registrado.
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const { ScanCommand } = await import('@aws-sdk/lib-dynamodb');
const { ddb } = await import('../db/client.js');
const { T } = await import('../db/tables.js');
const { listClaimsByOwner, getBadgeByFolio } = await import('../auth/claims.js');
const { isTestMode } = await import('../mail/transport.js');

const r = await ddb.send(new ScanCommand({ TableName: T.Users.name }));
const users = r.Items || [];

console.log(`[info] TEST_MODE=${isTestMode()}`);
console.log(`[info] ${users.length} users\n`);

for (const u of users) {
  console.log(`--- ${u.email} ---`);
  const claims = await listClaimsByOwner(u.email);
  console.log(`  listClaimsByOwner: ${claims.length} claims → [${claims.map((c) => c.folio).join(', ')}]`);

  const badges = [];
  for (const c of claims) {
    const b = await getBadgeByFolio(c.folio);
    if (!b) { console.log(`  ⚠ folio ${c.folio} no encontrado en Badges`); continue; }
    if (!isTestMode() && b.isTest) { console.log(`  ⚠ folio ${c.folio} es TEST, filtrado`); continue; }
    badges.push(b);
  }
  console.log(`  /me/badges devuelve: ${badges.length} insignia(s)`);
  badges.forEach((b) => console.log(`    · ${b.folio} — ${b.evento} — ${b.nombre}`));
  console.log('');
}
