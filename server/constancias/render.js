// Generador de constancias IDC: plantilla HTML (Handlebars) -> PDF (Puppeteer).
// Todo se incrusta como data URI (imagenes y fuentes) para que el HTML sea autonomo
// y el PDF salga identico en local, EC2 o Lambda.
import { readFile } from 'fs/promises';
import { dirname, extname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import Handlebars from 'handlebars';
import { storage } from '../storage/index.js';

// En Lambda usamos puppeteer-core + @sparticuz/chromium (layer o bundled).
// En dev local usamos el puppeteer completo (trae su propio Chrome).
const IS_LAMBDA = !!process.env.AWS_LAMBDA_FUNCTION_NAME;
const puppeteer = IS_LAMBDA
  ? (await import('puppeteer-core')).default
  : (await import('puppeteer')).default;
const chromium = IS_LAMBDA
  ? (await import('@sparticuz/chromium')).default
  : null;

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const TEMPLATE_PATH = resolve(__dirname, 'templates/constancia.hbs');
const ASSETS_DIR = resolve(__dirname, 'assets');
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

const cache = new Map();

async function toDataUri(source) {
  if (!source) return null;
  if (Buffer.isBuffer(source)) return `data:image/png;base64,${source.toString('base64')}`;
  if (source.startsWith('data:')) return source;

  // Las keys de storage (insignia por evento) pueden cambiar sin cambiar su nombre,
  // así que NO las cacheamos. Los demás assets (fondo, logo) sí se cachean.
  const cacheable = !source.startsWith('storage:');
  if (cacheable && cache.has(source)) return cache.get(source);

  let buf, mime;
  if (source.startsWith('storage:')) {
    const key = source.slice('storage:'.length);
    const r = await storage.get(key);
    buf = r.body;
    mime = r.contentType || 'image/png';
  } else if (/^https?:\/\//.test(source)) {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`No se pudo descargar ${source}: ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
    mime = res.headers.get('content-type') || 'image/png';
  } else {
    const file = source.startsWith('/') ? source : resolve(ASSETS_DIR, source);
    buf = await readFile(file);
    mime = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  }
  const uri = `data:${mime};base64,${buf.toString('base64')}`;
  if (cacheable) cache.set(source, uri);
  return uri;
}

async function fontFaces() {
  if (cache.has('__fonts')) return cache.get('__fonts');
  const css = [];
  for (const weight of [400, 500, 600, 700]) {
    const file = require.resolve(`@fontsource/outfit/files/outfit-latin-${weight}-normal.woff2`);
    const b64 = (await readFile(file)).toString('base64');
    css.push(`@font-face{font-family:'Outfit';font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${b64}) format('woff2');}`);
  }
  const out = css.join('\n');
  cache.set('__fonts', out);
  return out;
}

let compiled;
async function template() {
  if (!compiled) compiled = Handlebars.compile(await readFile(TEMPLATE_PATH, 'utf8'));
  return compiled;
}

/**
 * Datos esperados:
 * {
 *   nombre: 'CP Venus Antonio Dante Hernández Gutiérrez',
 *   evento: 'Reformas Fiscales 2027',
 *   tipoEvento: 'seminario',                 // "Por su participación en el ___"
 *   pie: ['06 octubre 2026', 'Streaming CDMX', '4 horas', 'Teórico práctico'],
 *   insignia: 'insignias/default.png',       // ruta en assets/, ruta absoluta, URL (S3) o data URI
 *   emisor: 'Asesores y Consultores',        // opcional
 *   folio: 'IDC-72-1534',                    // opcional
 * }
 */
export async function renderConstanciaHtml(data) {
  const tpl = await template();
  return tpl({
    emisor: 'Asesores y Consultores',
    tipoEvento: 'seminario',
    ...data,
    fontFaces: await fontFaces(),
    assets: {
      fondo: await toDataUri(data.fondo || 'fondo.png'),
      logo: await toDataUri(data.logo || 'logo-idc.png'),
      insignia: await toDataUri(data.insignia || 'insignias/default.png'),
    },
  });
}

// Un solo navegador reutilizado: generar 300 constancias no abre 300 Chromes.
// En Lambda el browser se reutiliza entre invocaciones del mismo "warm" container.
//
// IMPORTANTE: asignamos browserPromise antes del primer await para que llamadas
// concurrentes (ej. 2 asistentes en paralelo) no corran la inicialización dos
// veces. Esto evita el `ETXTBSY` que ocurría cuando dos invocaciones extraían
// el binario de chromium en /tmp a la vez.
let browserPromise;
function getBrowser() {
  if (!browserPromise) {
    browserPromise = (async () => {
      try {
        if (IS_LAMBDA) {
          const executablePath = await chromium.executablePath();
          return await puppeteer.launch({
            args: [...chromium.args, '--font-render-hinting=none'],
            defaultViewport: chromium.defaultViewport,
            executablePath,
            headless: chromium.headless,
          });
        }
        return await puppeteer.launch({
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--font-render-hinting=none'],
        });
      } catch (err) {
        // Si falló el launch, limpiamos la promise cacheada para que el siguiente
        // intento vuelva a probar (en vez de quedarse con la promise rechazada).
        browserPromise = null;
        throw err;
      }
    })();
  }
  return browserPromise;
}

export async function closeBrowser() {
  if (browserPromise) {
    const b = await browserPromise;
    browserPromise = null;
    await b.close();
  }
}

async function withPage(html, fn) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 1441, height: 1296, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(async () => { await document.fonts.ready; window.ajustarNombre?.(); });
    return await fn(page);
  } finally {
    await page.close();
  }
}

/** Devuelve un Buffer con el PDF de una constancia. */
export async function generateConstanciaPdf(data) {
  const html = await renderConstanciaHtml(data);
  return withPage(html, async (page) => Buffer.from(await page.pdf({
    width: '1441px',
    height: '1296px',
    printBackground: true,
    pageRanges: '1',
  })));
}

/** Devuelve un Buffer PNG (para vista previa o para compartir en redes / LinkedIn). */
export async function generateConstanciaPng(data, scale = 1) {
  const html = await renderConstanciaHtml(data);
  return withPage(html, async (page) => {
    if (scale !== 1) await page.setViewport({ width: 1441, height: 1296, deviceScaleFactor: scale });
    return Buffer.from(await page.screenshot({ type: 'png' }));
  });
}
