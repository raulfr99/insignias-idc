// Dev: crea un usuario (sin contraseña) para probar NEEDS_ACTIVATION.
// Uso: node server/scripts/dev-create-user.js sinpwd@example.com "Sin Pwd"
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const email = process.argv[2];
const nombre = process.argv[3] || null;
if (!email) { console.error('email requerido'); process.exit(1); }

const { upsertUser } = await import('../auth/passwords.js');
const u = await upsertUser({ email: email.toLowerCase(), nombre, createdAt: new Date().toISOString() });
console.log('creado', u.email);
process.exit(0);
