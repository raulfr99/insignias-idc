// Diagnóstico completo
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const { ScanCommand } = await import('@aws-sdk/lib-dynamodb');
const { ddb } = await import('../db/client.js');
const { T } = await import('../db/tables.js');

async function scanAll(name) {
  const items = [];
  let last;
  do {
    const r = await ddb.send(new ScanCommand({ TableName: name, ExclusiveStartKey: last }));
    items.push(...(r.Items || []));
    last = r.LastEvaluatedKey;
  } while (last);
  return items;
}

const badges = await scanAll(T.Badges.name);
const claims = await scanAll(T.BadgeClaims.name);

console.log('=== Badges (todos los campos) ===');
badges.forEach((b) => console.log(JSON.stringify(b, null, 2)));

console.log('\n=== BadgeClaims (todos los campos) ===');
claims.forEach((c) => console.log(JSON.stringify(c, null, 2)));
