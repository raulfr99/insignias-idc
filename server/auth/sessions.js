// Sesiones en DynamoDB (tabla Sessions). TTL = expiresAt (segundos epoch).
// En la tabla solo guardamos el hash SHA-256 del id; la cookie `sid` lleva el claro.
import crypto from 'crypto';
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';
import { sha256 } from './tokens.js';

const DAY = 24 * 3600;
const DEFAULT_DAYS = 7;
const REMEMBER_DAYS = 30;
const SLIDE_WHEN_LT = 2 * DAY;

export function sidFromRaw(raw) {
  return sha256(raw);
}

export async function createSession(email, { remember = false } = {}) {
  const raw = crypto.randomBytes(32).toString('hex');
  const sessionId = sidFromRaw(raw);
  const days = remember ? REMEMBER_DAYS : DEFAULT_DAYS;
  const now = Math.floor(Date.now() / 1000);
  const item = {
    sessionId,
    email: email.toLowerCase(),
    remember: !!remember,
    createdAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
    expiresAt: now + days * DAY,
  };
  await ddb.send(new PutCommand({ TableName: T.Sessions.name, Item: item }));
  return { raw, session: item, maxAgeDays: days };
}

export async function getSessionByRaw(raw) {
  if (!raw) return null;
  const r = await ddb.send(new GetCommand({
    TableName: T.Sessions.name,
    Key: { sessionId: sidFromRaw(raw) },
  }));
  const s = r.Item;
  if (!s) return null;
  const now = Math.floor(Date.now() / 1000);
  if (s.expiresAt && s.expiresAt < now) return null;
  return s;
}

export async function touchIfNeeded(session) {
  const now = Math.floor(Date.now() / 1000);
  const remaining = (session.expiresAt || 0) - now;
  const windowS = (session.remember ? REMEMBER_DAYS : DEFAULT_DAYS) * DAY;
  if (remaining <= 0) return session;
  if (remaining < SLIDE_WHEN_LT) {
    const next = { ...session, lastSeenAt: new Date().toISOString(), expiresAt: now + windowS };
    await ddb.send(new PutCommand({ TableName: T.Sessions.name, Item: next }));
    return next;
  }
  return session;
}

export async function deleteSession(raw) {
  if (!raw) return;
  await ddb.send(new DeleteCommand({
    TableName: T.Sessions.name,
    Key: { sessionId: sidFromRaw(raw) },
  }));
}

export async function deleteAllSessionsForEmail(email) {
  // Sin GSI por email en Sessions (TTL evita crecer indefinidamente). Usamos Scan
  // acotado, suficiente para esta escala. Si crece, agregamos un GSI byEmail.
  let last; const toDelete = [];
  do {
    const r = await ddb.send(new ScanCommand({
      TableName: T.Sessions.name,
      FilterExpression: '#e = :e',
      ExpressionAttributeNames: { '#e': 'email' },
      ExpressionAttributeValues: { ':e': email.toLowerCase() },
      ExclusiveStartKey: last,
    }));
    toDelete.push(...(r.Items || []));
    last = r.LastEvaluatedKey;
  } while (last);
  for (const s of toDelete) {
    await ddb.send(new DeleteCommand({ TableName: T.Sessions.name, Key: { sessionId: s.sessionId } }));
  }
  return toDelete.length;
}

export function cookieOptions(maxAgeSeconds) {
  const isHttps = /^https:/i.test(process.env.APP_URL || '');
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isHttps,
    maxAge: maxAgeSeconds * 1000,
  };
}

export const SESSION_COOKIE = 'sid';
