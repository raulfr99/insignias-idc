// Tokens de un solo uso para activación/reset. En la tabla sólo guardamos el
// hash SHA-256; el token claro viaja por correo y no se registra nunca.
import crypto from 'crypto';
import { GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';

const DURATIONS = { activation: 7 * 24 * 3600, reset: 3600 };

export function sha256(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

export function constantTimeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex')); }
  catch { return false; }
}

export async function createToken({ type, email }) {
  if (!['activation', 'reset'].includes(type)) throw new Error('tipo inválido');
  const raw = crypto.randomBytes(32).toString('hex');
  const hash = sha256(raw);
  const now = Math.floor(Date.now() / 1000);
  await ddb.send(new PutCommand({
    TableName: T.AuthTokens.name,
    Item: {
      token: hash,
      type,
      email: email.toLowerCase(),
      usado: false,
      createdAt: new Date().toISOString(),
      expiresAt: now + DURATIONS[type],
    },
  }));
  return raw;
}

export async function getTokenByRaw(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const r = await ddb.send(new GetCommand({
    TableName: T.AuthTokens.name,
    Key: { token: sha256(raw) },
  }));
  return r.Item || null;
}

export function tokenState(item) {
  if (!item) return 'invalid';
  if (item.usado) return 'used';
  const now = Math.floor(Date.now() / 1000);
  if (item.expiresAt && item.expiresAt < now) return 'expired';
  return 'valid';
}

export async function markTokenUsed(hash) {
  await ddb.send(new UpdateCommand({
    TableName: T.AuthTokens.name,
    Key: { token: hash },
    UpdateExpression: 'SET usado = :t, usedAt = :a',
    ExpressionAttributeValues: { ':t': true, ':a': new Date().toISOString() },
  }));
}
