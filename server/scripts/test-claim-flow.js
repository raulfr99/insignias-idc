// Smoke E2E del flujo de claim. Siembra un badge + token, luego ejecuta
// GET /claim/check, POST /claim, GET /me/badges. No se usa en producción.
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const { PutCommand, DeleteCommand, QueryCommand } = await import('@aws-sdk/lib-dynamodb');
const { ddb } = await import('../db/client.js');
const { T } = await import('../db/tables.js');
const { sha256 } = await import('../auth/tokens.js');

const API = process.env.API_URL || 'http://localhost:4000';
const SUFFIX = Date.now();
const EVENT_ID = `TEST-${SUFFIX}`;
const REG_ID = `REG-${SUFFIX}`;
const FOLIO = `IDC-${EVENT_ID}-${REG_ID}`;
const EMAIL_ODOO = `destinatario+${SUFFIX}@test.mx`;
const EMAIL_OWNER = `dueno+${SUFFIX}@test.mx`;
const RAW = crypto.randomBytes(32).toString('hex');
const HASH = sha256(RAW);

async function seed() {
  const now = Math.floor(Date.now() / 1000);
  await ddb.send(new PutCommand({
    TableName: T.AuthTokens.name,
    Item: {
      token: HASH, type: 'claim', eventId: EVENT_ID, folio: FOLIO,
      usado: false, createdAt: new Date().toISOString(),
      expiresAt: now + 3600,
    },
  }));
  await ddb.send(new PutCommand({
    TableName: T.Badges.name,
    Item: {
      email: EMAIL_ODOO.toLowerCase(),
      sk: `EVENT#${EVENT_ID}#REG#${REG_ID}`,
      folio: FOLIO,
      eventId: EVENT_ID, registrationId: REG_ID,
      nombre: 'Usuario De Prueba',
      evento: 'Seminario Test Claim Flow',
      tipoEvento: 'seminario',
      fecha: '2026-01-01 15:00:00',
      pie: ['1 de enero 2026', 'Streaming CDMX', '4 horas', 'Teórico práctico'],
      status: 'sent',
      sentAt: new Date().toISOString(),
      isTest: false,
      createdAt: new Date().toISOString(),
      claimTokenHash: HASH,
    },
  }));
}

async function cleanup() {
  // Borra badge
  try {
    await ddb.send(new DeleteCommand({
      TableName: T.Badges.name,
      Key: { email: EMAIL_ODOO.toLowerCase(), sk: `EVENT#${EVENT_ID}#REG#${REG_ID}` },
    }));
  } catch (e) { console.warn('cleanup badge:', e.message); }
  // Borra token
  try {
    await ddb.send(new DeleteCommand({
      TableName: T.AuthTokens.name,
      Key: { token: HASH },
    }));
  } catch (e) { console.warn('cleanup token:', e.message); }
  // Borra user
  try {
    await ddb.send(new DeleteCommand({
      TableName: T.Users.name,
      Key: { email: EMAIL_OWNER.toLowerCase() },
    }));
  } catch (e) { console.warn('cleanup user:', e.message); }
  // Borra claim
  try {
    const r = await ddb.send(new QueryCommand({
      TableName: T.BadgeClaims.name,
      KeyConditionExpression: 'ownerEmail = :o',
      ExpressionAttributeValues: { ':o': EMAIL_OWNER.toLowerCase() },
    }));
    for (const c of r.Items || []) {
      await ddb.send(new DeleteCommand({
        TableName: T.BadgeClaims.name,
        Key: { ownerEmail: c.ownerEmail, folio: c.folio },
      }));
    }
  } catch (e) { console.warn('cleanup claims:', e.message); }
  // Borra sesiones
  try {
    const { ScanCommand } = await import('@aws-sdk/lib-dynamodb');
    const r = await ddb.send(new ScanCommand({
      TableName: T.Sessions.name,
      FilterExpression: '#e = :e',
      ExpressionAttributeNames: { '#e': 'email' },
      ExpressionAttributeValues: { ':e': EMAIL_OWNER.toLowerCase() },
    }));
    for (const s of r.Items || []) {
      await ddb.send(new DeleteCommand({ TableName: T.Sessions.name, Key: { sessionId: s.sessionId } }));
    }
  } catch (e) { console.warn('cleanup sessions:', e.message); }
}

function expect(cond, msg) {
  if (cond) { console.log('  ✓', msg); return; }
  console.log('  ✗', msg);
  throw new Error('assertion failed: ' + msg);
}

async function main() {
  console.log(`[test] API=${API} folio=${FOLIO}`);
  await seed();
  console.log('[1] seed OK');

  // Step 1: /claim/check sin sesión
  let r = await fetch(`${API}/api/claim/check?t=${RAW}`);
  let j = await r.json();
  expect(r.ok && j.valid === true, 'check devuelve valid=true');
  expect(j.folio === FOLIO, 'check devuelve el folio correcto');
  expect(j.destinatarioNombre === 'Usuario De Prueba', 'check trae el nombre del destinatario');
  console.log('[2] check OK');

  // Step 2: POST /claim con signup (sin cookie)
  r = await fetch(`${API}/api/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({
      token: RAW,
      ownerEmail: EMAIL_OWNER,
      nombre: 'Mi Nombre Real',
      password: 'MiPass2026',
      passwordConfirm: 'MiPass2026',
    }),
  });
  j = await r.json();
  expect(r.ok, 'POST /claim devuelve 2xx');
  expect(j.ok === true, 'claim ok=true');
  expect(j.createdAccount === true, 'creó cuenta');
  expect(j.folio === FOLIO, 'devuelve el folio reclamado');
  const sid = r.headers.get('set-cookie')?.match(/sid=([^;]+)/)?.[1];
  expect(!!sid, 'response trae cookie sid');
  console.log('[3] claim+signup OK');

  // Step 3: /auth/me con la sesión
  r = await fetch(`${API}/api/auth/me`, { headers: { Cookie: `sid=${sid}` } });
  j = await r.json();
  expect(r.ok, '/auth/me devuelve 200');
  expect(j.email === EMAIL_OWNER.toLowerCase(), 'sesión del user correcto');
  console.log('[4] session OK');

  // Step 4: /me/badges debe traer el folio
  r = await fetch(`${API}/api/me/badges`, { headers: { Cookie: `sid=${sid}` } });
  j = await r.json();
  expect(r.ok, '/me/badges 200');
  expect(Array.isArray(j), '/me/badges devuelve lista');
  expect(j.length === 1, '/me/badges devuelve 1 insignia');
  expect(j[0].folio === FOLIO, '/me/badges trae el folio reclamado');
  console.log('[5] me/badges OK');

  // Step 5: segundo claim del mismo token → debe fallar
  r = await fetch(`${API}/api/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({
      token: RAW, ownerEmail: 'otro@test.mx', nombre: 'Otro', password: 'MiPass2026', passwordConfirm: 'MiPass2026',
    }),
  });
  j = await r.json();
  expect(r.status === 400 || r.status === 409, 'doble claim del mismo token falla');
  console.log('[6] double-claim bloqueado OK');

  // Step 6: /claim/check del mismo token ahora debe decir "usado" o "ya_reclamada"
  r = await fetch(`${API}/api/claim/check?t=${RAW}`);
  j = await r.json();
  expect(j.valid === false, 'check post-reclamo devuelve valid=false');
  console.log(`[7] check post-reclamo OK (reason=${j.reason})`);

  await cleanup();
  console.log('[OK] cleanup OK — todo verde');
}

main().catch(async (err) => {
  console.error('[FAIL]', err.message);
  await cleanup();
  process.exit(1);
});
