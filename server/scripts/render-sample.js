// Genera un PNG de ejemplo con el nuevo diseño para ver cómo quedó.
// Usamos los MISMOS datos que trae el servidor del evento real para reproducir
// el escenario de "PRESENCIAL IDC ASESORES Y CONSULTORES" desbordando.
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { writeFile } from 'fs/promises';
import crypto from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

// Mismo helper que pipeline.js para enseñar cómo lucirá el folio opaco.
const randomFolio = () => 'IDC-' + crypto.randomBytes(6).toString('hex').toUpperCase();

const { generateConstanciaPng, closeBrowser } = await import('../constancias/render.js');
const { constanciaFromOdoo } = await import('../constancias/fromOdoo.js');

// Escenario 1: el caso real del usuario (address_id = IDC ASESORES Y CONSULTORES)
const data1 = constanciaFromOdoo(
  {
    id: 'EJEMPLO-1',
    name: 'PRUEBA RAUL',
    date_begin: '2026-11-25 15:00:00',
    date_end: '2026-11-25 16:00:00',
    date_tz: 'America/Mexico_City',
    address_id: [1, 'IDC ASESORES Y CONSULTORES'],
    in_online: false,
  },
  { id: 'REG-1', name: 'ERNESTO RAMIREZ', email: 'e@test.mx' },
  { tipoEvento: 'seminario', formato: 'Teórico práctico' },
);
console.log('[data1 pie]', data1.pie);
const png1 = await generateConstanciaPng({ ...data1, folio: randomFolio() }, 1);
await writeFile(resolve(__dirname, '../../preview-caso-real.png'), png1);
console.log('→ preview-caso-real.png', png1.length, 'bytes');

// Escenario 2: el diseño objetivo (CP VENUS ANTONIO...)
const data2 = {
  nombre: 'CP VENUS ANTONIO DANTE HERNÁNDEZ GUTIÉRREZ',
  evento: 'REFORMAS FISCALES 2027',
  tipoEvento: 'seminario',
  pie: ['06 Octubre 2026', 'Online', '4 horas', 'Teórico práctico'],
  folio: randomFolio(),
};
const png2 = await generateConstanciaPng(data2, 1);
await writeFile(resolve(__dirname, '../../preview-diseno-objetivo.png'), png2);
console.log('→ preview-diseno-objetivo.png', png2.length, 'bytes');

await closeBrowser();
