// Script idempotente: crea tablas que falten y activa TTL donde aplique.
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const {
  CreateTableCommand,
  DescribeTableCommand,
  ListTablesCommand,
  UpdateTimeToLiveCommand,
  DescribeTimeToLiveCommand,
} = await import('@aws-sdk/client-dynamodb');
const { ddbRaw } = await import('../db/client.js');
const { TABLES, tableName } = await import('../db/tables.js');

async function tableExists(name) {
  try {
    await ddbRaw.send(new DescribeTableCommand({ TableName: name }));
    return true;
  } catch (err) {
    if (err.name === 'ResourceNotFoundException') return false;
    throw err;
  }
}

async function waitUntilActive(name) {
  for (let i = 0; i < 20; i++) {
    const r = await ddbRaw.send(new DescribeTableCommand({ TableName: name }));
    if (r.Table?.TableStatus === 'ACTIVE') return;
    await new Promise((res) => setTimeout(res, 500));
  }
}

async function ensureTtl(name, ttl) {
  if (!ttl) return;
  try {
    const r = await ddbRaw.send(new DescribeTimeToLiveCommand({ TableName: name }));
    const desc = r.TimeToLiveDescription;
    if (desc?.TimeToLiveStatus === 'ENABLED' && desc?.AttributeName === ttl.AttributeName) return;
  } catch (_) { /* seguimos */ }
  try {
    await ddbRaw.send(new UpdateTimeToLiveCommand({
      TableName: name,
      TimeToLiveSpecification: { Enabled: true, AttributeName: ttl.AttributeName },
    }));
    console.log(`  · TTL habilitado en ${ttl.AttributeName}`);
  } catch (err) {
    // DynamoDB Local acepta TTL pero no lo ejecuta; ignoramos "ValidationException" ya habilitado.
    if (!/already enabled/i.test(err.message)) {
      console.warn(`  · No se pudo habilitar TTL: ${err.message}`);
    }
  }
}

async function main() {
  const existing = await ddbRaw.send(new ListTablesCommand({}));
  console.log(`[create-tables] endpoint=${process.env.DYNAMODB_ENDPOINT || '(AWS)'} prefix=${process.env.TABLE_PREFIX || 'idc-dev-'}`);
  console.log(`[create-tables] tablas existentes: ${(existing.TableNames || []).join(', ') || '(ninguna)'}`);

  for (const t of TABLES) {
    const name = tableName(t.logicalName);
    const exists = await tableExists(name);
    if (exists) {
      console.log(`✓ ${name} (ya existía)`);
    } else {
      await ddbRaw.send(new CreateTableCommand({ TableName: name, ...t.schema }));
      await waitUntilActive(name);
      console.log(`✓ ${name} creada`);
    }
    await ensureTtl(name, t.ttl);
  }

  console.log('[create-tables] listo.');
}

main().catch((err) => {
  console.error('[create-tables] error:', err.message);
  process.exit(1);
});
