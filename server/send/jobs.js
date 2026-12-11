// Estado de envíos en curso por evento, persistido en DynamoDB.
// Antes vivía en un Map en memoria; eso se perdía si Lambda cambiaba de
// container entre el POST /send y los GET /status (modal se quedaba pegado).
import { GetCommand, PutCommand, UpdateCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';

const TTL_SECONDS = 3600; // los jobs se autolimpian a 1 hora

function nowIso() { return new Date().toISOString(); }
function nowEpoch() { return Math.floor(Date.now() / 1000); }

export async function hasActiveJob(eventId) {
  const j = await getJob(eventId);
  return !!(j && j.status === 'running');
}

export async function getJob(eventId) {
  try {
    const r = await ddb.send(new GetCommand({
      TableName: T.SendJobs.name,
      Key: { eventId: String(eventId) },
    }));
    return r.Item || null;
  } catch (err) {
    console.warn('[jobs.getJob]', err.message);
    return null;
  }
}

export async function startJob(eventId, total) {
  const job = {
    eventId: String(eventId),
    total,
    sent: 0, failed: 0, skipped: 0, pending: total,
    enCurso: true,
    status: 'running',
    startedAt: nowIso(),
    finishedAt: null,
    failures: [],
    expiresAt: nowEpoch() + TTL_SECONDS,
  };
  await ddb.send(new PutCommand({
    TableName: T.SendJobs.name,
    Item: job,
  }));
  return job;
}

export async function onResult(eventId, result) {
  try {
    const j = await getJob(eventId);
    if (!j) return;

    if (result.status === 'sent') j.sent++;
    else if (result.status === 'skipped') j.skipped++;
    else if (result.status === 'failed') {
      j.failed++;
      // Guardamos solo los últimos 50 fallos (DynamoDB tiene límite de 400KB por item)
      if (j.failures.length < 50) {
        j.failures.push({ attendeeId: result.attendeeId, error: (result.error || '').slice(0, 300) });
      }
    }
    j.pending = Math.max(0, j.total - (j.sent + j.failed + j.skipped));

    await ddb.send(new PutCommand({ TableName: T.SendJobs.name, Item: j }));
  } catch (err) {
    console.warn('[jobs.onResult]', err.message);
  }
}

export async function finishJob(eventId) {
  const j = await getJob(eventId);
  if (!j) return;
  j.enCurso = false;
  j.status = 'done';
  j.finishedAt = nowIso();
  // Al terminar, el TTL se reduce a 15 min — el modal tiene tiempo de verlo
  // y después se autolimpia.
  j.expiresAt = nowEpoch() + 900;
  await ddb.send(new PutCommand({ TableName: T.SendJobs.name, Item: j }));
}

export async function clearJob(eventId) {
  try {
    await ddb.send(new DeleteCommand({
      TableName: T.SendJobs.name,
      Key: { eventId: String(eventId) },
    }));
  } catch (err) {
    console.warn('[jobs.clearJob]', err.message);
  }
}
