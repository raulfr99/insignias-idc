// Abstracción de storage: local (server/.storage/) o S3.
// Interfaz: put(key, body, {contentType}), get(key), getUrl(key), delete(key).
// render.js acepta como insignia una key del storage (prefijo "storage:") además
// de assets locales, URLs http(s) y data URIs.
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { mkdir, readFile, writeFile, stat, unlink } from 'fs/promises';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOCAL_ROOT = resolve(__dirname, '..', '.storage');

const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
};
function mimeFromKey(key) {
  const ext = key.split('.').pop()?.toLowerCase();
  return MIME[ext] || 'application/octet-stream';
}

function sanitize(key) {
  const clean = String(key || '').replace(/^\/+/, '').replace(/\\/g, '/');
  if (clean.includes('..')) throw new Error('key inválida');
  if (!clean) throw new Error('key vacía');
  return clean;
}

class LocalStorage {
  constructor() {
    this.root = LOCAL_ROOT;
    this.driver = 'local';
  }
  _path(key) { return resolve(this.root, sanitize(key)); }

  async put(key, body, { contentType } = {}) {
    const safe = sanitize(key);
    const full = this._path(safe);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, body);
    return { key: safe, contentType: contentType || mimeFromKey(safe), size: body.length };
  }

  async get(key) {
    const safe = sanitize(key);
    try {
      const body = await readFile(this._path(safe));
      return { body, contentType: mimeFromKey(safe) };
    } catch (err) {
      if (err.code === 'ENOENT') {
        const e = new Error('Archivo no encontrado');
        e.code = 'NotFound';
        throw e;
      }
      throw err;
    }
  }

  async getUrl(key) {
    const safe = sanitize(key);
    const base = (process.env.APP_URL || '').replace(/\/+$/, '');
    return `${base}/api/files/${safe}`;
  }

  async delete(key) {
    try { await unlink(this._path(sanitize(key))); } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }

  async exists(key) {
    try { await stat(this._path(sanitize(key))); return true; } catch { return false; }
  }
}

class S3Storage {
  constructor() {
    this.bucket = process.env.S3_BUCKET;
    this.region = process.env.AWS_REGION || 'us-east-1';
    this.client = new S3Client({ region: this.region });
    this.driver = 's3';
    if (!this.bucket) {
      console.warn('[storage] STORAGE_DRIVER=s3 pero S3_BUCKET no está definido.');
    }
  }

  async put(key, body, { contentType } = {}) {
    const safe = sanitize(key);
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket,
      Key: safe,
      Body: body,
      ContentType: contentType || mimeFromKey(safe),
    }));
    return { key: safe, contentType: contentType || mimeFromKey(safe), size: body.length };
  }

  async get(key) {
    const safe = sanitize(key);
    try {
      const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: safe }));
      const body = Buffer.from(await r.Body.transformToByteArray());
      return { body, contentType: r.ContentType || mimeFromKey(safe) };
    } catch (err) {
      if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) {
        const e = new Error('Archivo no encontrado');
        e.code = 'NotFound';
        throw e;
      }
      throw err;
    }
  }

  async getUrl(key) {
    const safe = sanitize(key);
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: safe }), {
      expiresIn: 3600,
    });
  }

  async delete(key) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: sanitize(key) }));
  }

  async exists(key) {
    try { await this.get(key); return true; } catch (e) { if (e.code === 'NotFound') return false; throw e; }
  }
}

export const storage = (process.env.STORAGE_DRIVER || 'local') === 's3'
  ? new S3Storage()
  : new LocalStorage();
