// Claim tokens por insignia. Cada Badge trae un `claimTokenHash` (SHA-256 del
// token claro). El raw viaja por correo en /claim?t=<raw>. Al reclamar, se
// marca el badge como reclamado y se crea una entrada en BadgeClaims.
//
// Separa el concepto "destinatario del correo" (email de Odoo) del concepto
// "dueño de la cuenta". Un correo compartido entre 5 asistentes de empresa
// genera 5 insignias con 5 tokens distintos; cada persona reclama la suya.
import crypto from 'crypto';
import {
  GetCommand, PutCommand, QueryCommand, UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';
import { sha256 } from './tokens.js';

export function newClaimToken() {
  const raw = crypto.randomBytes(32).toString('hex');
  return { raw, hash: sha256(raw) };
}

// Busca el badge cuyo claimTokenHash matchee. Como claimTokenHash NO es key
// primaria del índice byFolio (los únicos dos índices son PK email+sk y
// byFolio/byEvent), la forma segura y rápida es guardar el hash en una PK
// dedicada en Badges y hacer un Query por byFolio o emails. Para no agregar
// GSIs costosos, usamos un lookup guardando una fila adicional en AuthTokens
// con type='claim' (mismo mecanismo que activation/reset) que apunta al folio.
export async function registerClaimToken({ eventId, folio }) {
  const raw = crypto.randomBytes(32).toString('hex');
  const hash = sha256(raw);
  const now = Math.floor(Date.now() / 1000);
  // Expira en 2 años: el dueño puede reclamar su constancia aunque se tarde.
  const expiresAt = now + 2 * 365 * 24 * 3600;
  await ddb.send(new PutCommand({
    TableName: T.AuthTokens.name,
    Item: {
      token: hash,
      type: 'claim',
      eventId: String(eventId),
      folio,
      usado: false,
      createdAt: new Date().toISOString(),
      expiresAt,
    },
  }));
  return { raw, hash };
}

export async function getClaimTokenByRaw(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const r = await ddb.send(new GetCommand({
    TableName: T.AuthTokens.name,
    Key: { token: sha256(raw) },
  }));
  const item = r.Item;
  if (!item || item.type !== 'claim') return null;
  return item;
}

export function claimTokenState(item) {
  if (!item) return 'invalid';
  if (item.usado) return 'used';
  const now = Math.floor(Date.now() / 1000);
  if (item.expiresAt && item.expiresAt < now) return 'expired';
  return 'valid';
}

export async function getBadgeByFolio(folio) {
  const r = await ddb.send(new QueryCommand({
    TableName: T.Badges.name,
    IndexName: 'byFolio',
    KeyConditionExpression: 'folio = :f',
    ExpressionAttributeValues: { ':f': folio },
    Limit: 1,
  }));
  return r.Items?.[0] || null;
}

export async function getClaimByOwnerAndFolio(ownerEmail, folio) {
  const r = await ddb.send(new GetCommand({
    TableName: T.BadgeClaims.name,
    Key: { ownerEmail: ownerEmail.toLowerCase(), folio },
  }));
  return r.Item || null;
}

export async function listClaimsByOwner(ownerEmail) {
  const r = await ddb.send(new QueryCommand({
    TableName: T.BadgeClaims.name,
    KeyConditionExpression: 'ownerEmail = :o',
    ExpressionAttributeValues: { ':o': ownerEmail.toLowerCase() },
  }));
  return r.Items || [];
}

export async function getClaimByFolio(folio) {
  const r = await ddb.send(new QueryCommand({
    TableName: T.BadgeClaims.name,
    IndexName: 'byFolio',
    KeyConditionExpression: 'folio = :f',
    ExpressionAttributeValues: { ':f': folio },
    Limit: 1,
  }));
  return r.Items?.[0] || null;
}

/**
 * Marca una insignia como reclamada por un usuario. Idempotente: si ya existe
 * la misma dupla (ownerEmail, folio) no falla.
 */
export async function recordClaim({ ownerEmail, folio, eventId, source, tokenHash }) {
  const owner = ownerEmail.toLowerCase();
  const now = new Date().toISOString();

  // Guardamos la relación en BadgeClaims (query rápido por usuario)...
  await ddb.send(new PutCommand({
    TableName: T.BadgeClaims.name,
    Item: {
      ownerEmail: owner,
      folio,
      eventId: String(eventId),
      source: source || 'claim',
      claimedAt: now,
    },
  }));

  // ...y marcamos en el Badge el reclamo para auditoría y bloqueo.
  const badge = await getBadgeByFolio(folio);
  if (badge) {
    try {
      await ddb.send(new UpdateCommand({
        TableName: T.Badges.name,
        Key: { email: badge.email, sk: badge.sk },
        UpdateExpression: 'SET claimedBy = :o, claimedAt = :t',
        ExpressionAttributeValues: { ':o': owner, ':t': now },
      }));
    } catch (err) {
      console.warn('[claims] no se pudo marcar badge reclamado:', err.message);
    }
  }

  // Marca el token como usado (si venía por correo).
  if (tokenHash) {
    try {
      await ddb.send(new UpdateCommand({
        TableName: T.AuthTokens.name,
        Key: { token: tokenHash },
        UpdateExpression: 'SET usado = :t, usedAt = :a',
        ExpressionAttributeValues: { ':t': true, ':a': now },
      }));
    } catch (err) {
      console.warn('[claims] no se pudo marcar claim token usado:', err.message);
    }
  }
}
