// Registro en memoria de envíos en curso por evento (TODO Fase 5: mover a SQS/EventBridge).
const jobs = new Map();

export function hasActiveJob(eventId) {
  const j = jobs.get(String(eventId));
  return j && j.status === 'running';
}

export function getJob(eventId) {
  return jobs.get(String(eventId)) || null;
}

export function startJob(eventId, total) {
  const now = new Date().toISOString();
  const job = {
    eventId: String(eventId),
    total,
    sent: 0, failed: 0, skipped: 0, pending: total,
    enCurso: true,
    status: 'running',
    startedAt: now,
    finishedAt: null,
    failures: [],
  };
  jobs.set(String(eventId), job);
  return job;
}

export function onResult(eventId, result) {
  const j = jobs.get(String(eventId));
  if (!j) return;
  if (result.status === 'sent') j.sent++;
  else if (result.status === 'skipped') j.skipped++;
  else if (result.status === 'failed') {
    j.failed++;
    j.failures.push({ attendeeId: result.attendeeId, error: result.error });
  }
  j.pending = Math.max(0, j.total - (j.sent + j.failed + j.skipped));
}

export function finishJob(eventId) {
  const j = jobs.get(String(eventId));
  if (!j) return;
  j.enCurso = false;
  j.status = 'done';
  j.finishedAt = new Date().toISOString();
}

export function clearJob(eventId) {
  jobs.delete(String(eventId));
}
