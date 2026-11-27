// Dev: genera 2 previews de constancia (nombre corto y largo) para revisar el PDF.
// Uso: node server/scripts/dev-preview.js
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { writeFileSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const { generateConstanciaPng, closeBrowser } = await import('../constancias/render.js');

const base = {
  evento: 'REFORMAS FISCALES 2027',
  tipoEvento: 'seminario',
  pie: ['25 noviembre 2026', 'Streaming CDMX', '4 horas', 'Teórico práctico'],
  insignia: 'insignias/default.png',
  folio: 'IDC-72-1534',
};

const casos = [
  { suffix: 'corto', nombre: 'Raul Flores' },
  { suffix: 'medio', nombre: 'CP Ana María Rodríguez Pérez' },
  { suffix: 'largo', nombre: 'CP Venus Antonio Dante Hernández Gutiérrez' },
];

for (const c of casos) {
  const png = await generateConstanciaPng({ ...base, nombre: c.nombre }, 1);
  const out = resolve(__dirname, `../../preview-${c.suffix}.png`);
  writeFileSync(out, png);
  console.log('ok ->', out);
}
await closeBrowser();
process.exit(0);
