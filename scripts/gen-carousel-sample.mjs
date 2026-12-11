// Genera una imagen 2400x1000 de ejemplo para el carrusel.
// IMPORTANTE: el lado derecho (últimos ~30%) se deja despejado porque ahí flota
// la insignia + caption "Recibirás esta insignia" en el runtime.
// Salida: carousel-sample.jpg en la raíz del proyecto.
// Uso: node scripts/gen-carousel-sample.mjs
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(resolve(__dirname, '..', 'server', 'package.json'));
const sharp = require('sharp');
const OUT = resolve(__dirname, '..', 'carousel-sample.jpg');

// 2400 × 1000 (2.4:1) — cubre la mayoría de pantallas desktop sin crop vertical fuerte.
const W = 2400;
const H = 1000;

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="0.6">
      <stop offset="0%"   stop-color="#0d0208"/>
      <stop offset="40%"  stop-color="#4e0817"/>
      <stop offset="80%"  stop-color="#7a0e22"/>
      <stop offset="100%" stop-color="#9a1328"/>
    </linearGradient>
    <radialGradient id="glow" cx="30%" cy="55%" r="55%">
      <stop offset="0%"   stop-color="#ff4a68" stop-opacity="0.35"/>
      <stop offset="60%"  stop-color="#c21532" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%"   stop-color="#f6d26a"/>
      <stop offset="100%" stop-color="#b78a2a"/>
    </linearGradient>
    <!-- Patrón geométrico sutil para el lado derecho -->
    <pattern id="dots" x="0" y="0" width="34" height="34" patternUnits="userSpaceOnUse">
      <circle cx="4" cy="4" r="1.6" fill="#ffffff" fill-opacity="0.08"/>
    </pattern>
  </defs>

  <!-- Fondo + ambiente -->
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>

  <!-- Patrón de puntos en el lado izquierdo (sutil) -->
  <rect x="0" y="0" width="1500" height="${H}" fill="url(#dots)"/>

  <!-- Formas decorativas (manchas de luz, NO en el lado derecho donde va la insignia) -->
  <circle cx="320"  cy="820" r="260" fill="#000000" fill-opacity="0.18"/>
  <circle cx="1180" cy="200" r="220" fill="#ffffff" fill-opacity="0.04"/>

  <!-- Línea acento dorada arriba del título -->
  <rect x="170" y="500" width="110" height="5" fill="url(#gold)"/>

  <!-- Eyebrow -->
  <text x="170" y="478"
        font-family="Inter, Segoe UI, Arial, sans-serif"
        font-size="26" font-weight="700" letter-spacing="7"
        fill="#f6d26a" opacity="0.95">
    SEMINARIO · IDC ASESORES
  </text>

  <!-- Título (2 líneas) -->
  <text x="170" y="615"
        font-family="Georgia, 'Times New Roman', serif"
        font-size="110" font-weight="700" fill="#ffffff">
    Reforma Fiscal
  </text>
  <text x="170" y="735"
        font-family="Georgia, 'Times New Roman', serif"
        font-size="110" font-weight="700" fill="#ffffff">
    2026
  </text>

  <!-- Subtítulo -->
  <text x="170" y="800"
        font-family="Inter, Segoe UI, Arial, sans-serif"
        font-size="34" font-weight="400" fill="#f1e8d8" opacity="0.95">
    Implicaciones prácticas para empresas y personas físicas
  </text>

  <!-- Marca IDC (esquina superior izquierda) -->
  <g>
    <rect x="170" y="130" width="108" height="108" rx="16" fill="#ffffff" fill-opacity="0.95"/>
    <text x="224" y="202"
          text-anchor="middle"
          font-family="Georgia, serif"
          font-size="48" font-weight="700" fill="#c21532">IDC</text>
  </g>
</svg>
`.trim();

const buf = await sharp(Buffer.from(svg))
  .resize(W, H, { fit: 'cover' })
  .jpeg({ quality: 88, mozjpeg: true })
  .toBuffer();

await writeFile(OUT, buf);
const meta = await sharp(buf).metadata();
console.log(`OK  ${OUT}`);
console.log(`     ${meta.width}x${meta.height} ${meta.format}  ${(buf.length/1024).toFixed(1)} KB`);
console.log('     Ratio ' + (meta.width/meta.height).toFixed(2) + ':1');
console.log('     Nota: el lado derecho (últimos ~700px) queda despejado para la insignia overlay.');
