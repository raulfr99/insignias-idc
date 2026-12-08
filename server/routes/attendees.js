import { Router } from 'express';
import { GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';
import { requireAdmin } from '../middleware/auth.js';
import { isEmailValid } from '../app.js';

const router = Router();

async function getOverride(eventId, registrationId) {
  const r = await ddb.send(new GetCommand({
    TableName: T.AttendeeOverrides.name,
    Key: { eventId: String(eventId), registrationId: String(registrationId) },
  }));
  return r.Item || null;
}

async function upsertOverride(eventId, registrationId, patch, updatedBy) {
  const prev = await getOverride(eventId, registrationId);
  const now = new Date().toISOString();
  const item = {
    eventId: String(eventId),
    registrationId: String(registrationId),
    email: prev?.email,
    nombre: prev?.nombre,
    createdAt: prev?.createdAt || now,
    ...patch,
    updatedAt: now,
    updatedBy,
  };
  await ddb.send(new PutCommand({ TableName: T.AttendeeOverrides.name, Item: item }));
  return item;
}

export async function listOverrides(eventId) {
  const r = await ddb.send(new QueryCommand({
    TableName: T.AttendeeOverrides.name,
    KeyConditionExpression: 'eventId = :e',
    ExpressionAttributeValues: { ':e': String(eventId) },
  }));
  const out = {};
  for (const it of r.Items || []) out[it.registrationId] = it;
  return out;
}

// PUT /api/events/:id/attendees/:attendeeId/email
// NO toca Odoo: guarda la corrección en AttendeeOverrides.
router.put('/events/:id/attendees/:attendeeId/email', requireAdmin, async (req, res, next) => {
  try {
    const email = (req.body?.email || '').trim();
    if (!isEmailValid(email)) {
      return res.status(400).json({ error: 'El correo no tiene un formato válido' });
    }
    const saved = await upsertOverride(req.params.id, req.params.attendeeId, { email }, req.admin?.email || 'unknown');
    res.json({ ok: true, override: saved });
  } catch (err) { next(err); }
});

// PUT /api/events/:id/attendees/:attendeeId/name
// Corrige el nombre que se imprime en la constancia.
router.put('/events/:id/attendees/:attendeeId/name', requireAdmin, async (req, res, next) => {
  try {
    const nombre = (req.body?.nombre || req.body?.name || '').trim();
    if (!nombre || nombre.length < 2) {
      return res.status(400).json({ error: 'El nombre no puede estar vacío' });
    }
    const saved = await upsertOverride(req.params.id, req.params.attendeeId, { nombre }, req.admin?.email || 'unknown');
    res.json({ ok: true, override: saved });
  } catch (err) { next(err); }
});

export default router;
