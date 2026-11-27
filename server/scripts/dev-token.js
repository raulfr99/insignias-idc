// Herramienta SOLO para desarrollo: genera un token raw de activación/reset para
// probar las pantallas sin esperar el correo.
// Uso: node server/scripts/dev-token.js activation raulfloresr99@gmail.com
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const type = process.argv[2] || 'activation';
const email = process.argv[3];
if (!email) { console.error('Uso: dev-token.js <activation|reset> <email>'); process.exit(1); }

const { createToken } = await import('../auth/tokens.js');
const raw = await createToken({ type, email });
console.log(raw);
process.exit(0);
