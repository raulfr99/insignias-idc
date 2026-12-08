import bcrypt from 'bcryptjs';
import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../db/client.js';
import { T } from '../db/tables.js';

const COST = 12;

export function validatePasswordPolicy(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (!/[A-Za-z]/.test(password)) return 'La contraseña debe tener al menos una letra.';
  if (!/\d/.test(password)) return 'La contraseña debe tener al menos un número.';
  return null;
}

export function hashPassword(password) {
  return bcrypt.hash(password, COST);
}

export function verifyPassword(password, hash) {
  if (!hash) return Promise.resolve(false);
  return bcrypt.compare(password, hash);
}

export async function getUser(email) {
  if (!email) return null;
  const r = await ddb.send(new GetCommand({
    TableName: T.Users.name,
    Key: { email: email.toLowerCase() },
  }));
  return r.Item || null;
}

export async function upsertUser(user) {
  await ddb.send(new PutCommand({ TableName: T.Users.name, Item: user }));
  return user;
}

export function adminEmails() {
  return (process.env.ADMIN_EMAILS || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export function isAdminEmail(email) {
  if (!email) return false;
  return adminEmails().includes(email.toLowerCase());
}

export function roleFor(email) {
  return isAdminEmail(email) ? 'admin' : 'user';
}
