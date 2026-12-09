// Crea o resetea la contraseña de un admin directamente en DynamoDB.
// No necesita SMTP. Uso:
//   node server/scripts/create-admin.js <email> <password>
// Si el email ya existe, le resetea la contraseña. Si no, crea el usuario.
// IMPORTANTE: el email debe estar en ADMIN_EMAILS de .env.aws para que tenga rol admin.
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Permite apuntar a .env (local) o a .env.aws (prod) pasando ENV_FILE=./.env.aws
const envFile = process.env.ENV_FILE
  ? resolve(process.cwd(), process.env.ENV_FILE)
  : resolve(__dirname, '../../.env');
config({ path: envFile });

const [, , emailArg, passwordArg] = process.argv;
const email = (emailArg || '').trim().toLowerCase();
const password = passwordArg || '';

if (!email || !password) {
  console.log('');
  console.log('Uso:  node server/scripts/create-admin.js <email> <password>');
  console.log('');
  console.log('Para apuntar a AWS (prod):');
  console.log('  ENV_FILE=./.env.aws node server/scripts/create-admin.js <email> <pass>');
  console.log('');
  console.log('El email debe estar en ADMIN_EMAILS de tu .env (sino quedará como usuario normal).');
  process.exit(1);
}

if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
  console.error('[err] La contraseña debe tener min 8 caracteres, al menos una letra y un número.');
  process.exit(1);
}

const { hashPassword, upsertUser, getUser, adminEmails, roleFor } = await import('../auth/passwords.js');

const isAdmin = adminEmails().includes(email);
if (!isAdmin) {
  console.warn('');
  console.warn(`[warn] El email ${email} NO está en ADMIN_EMAILS.`);
  console.warn('[warn] Se creará como usuario normal. Agrégalo a ADMIN_EMAILS si debe ser admin,');
  console.warn('[warn] y redeploya la Lambda con ./infra/03-lambda.sh');
  console.warn('');
}

const existing = await getUser(email);
const now = new Date().toISOString();
const passwordHash = await hashPassword(password);

const user = {
  ...(existing || { email, createdAt: now, nombre: null }),
  passwordHash,
  activatedAt: existing?.activatedAt || now,
  passwordResetAt: now,
};

await upsertUser(user);

console.log('');
console.log(`[ok] Usuario ${email} ${existing ? 'actualizado' : 'creado'}`);
console.log(`     Rol: ${roleFor(email)}`);
console.log(`     TABLE_PREFIX: ${process.env.TABLE_PREFIX || '(default)'}`);
console.log(`     Region:       ${process.env.AWS_REGION || '(default)'}`);
console.log('');
console.log('Ya puedes entrar a /login con ese email y contraseña.');
console.log('');
