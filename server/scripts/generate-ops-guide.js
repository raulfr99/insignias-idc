// Genera la guía de operación como PDF y la guarda en el escritorio.
// Uso:  node server/scripts/generate-ops-guide.js
import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { writeFile } from 'fs/promises';
import os from 'os';
import puppeteer from 'puppeteer';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../../.env') });

const DESKTOP = resolve(os.homedir(), 'Desktop');
const OUT = resolve(DESKTOP, 'insignias-idc-guia-operacion.pdf');

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Guía de operación — Insignias IDC</title>
<style>
  @page { size: letter; margin: 22mm 18mm; }
  * { box-sizing: border-box; }
  body {
    font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;
    color: #1d1d1d;
    line-height: 1.5;
    font-size: 11pt;
  }
  h1, h2, h3, h4 { font-weight: 700; color: #1d1d1d; }
  h1 { font-size: 24pt; margin: 0 0 4pt; color: #C21532; letter-spacing: -0.5pt; }
  h2 { font-size: 15pt; margin: 20pt 0 6pt; border-bottom: 2pt solid #C21532; padding-bottom: 4pt; page-break-after: avoid; }
  h3 { font-size: 12pt; margin: 14pt 0 4pt; color: #C21532; page-break-after: avoid; }
  h4 { font-size: 11pt; margin: 10pt 0 2pt; }
  p { margin: 6pt 0; }
  ul, ol { margin: 6pt 0 10pt 18pt; padding: 0; }
  li { margin: 3pt 0; }
  code {
    font-family: 'Consolas', 'Courier New', monospace;
    background: #f3f3f3;
    padding: 1pt 4pt;
    border-radius: 3pt;
    font-size: 10pt;
    color: #0a0a0a;
  }
  pre {
    background: #1d1d1d;
    color: #e9e9e9;
    padding: 10pt 12pt;
    border-radius: 6pt;
    font-family: 'Consolas', 'Courier New', monospace;
    font-size: 9pt;
    overflow-wrap: break-word;
    white-space: pre-wrap;
    margin: 6pt 0 10pt;
    page-break-inside: avoid;
  }
  pre code { background: none; color: inherit; padding: 0; font-size: inherit; }
  table { width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; font-size: 10pt; page-break-inside: avoid; }
  th, td { border: 1pt solid #ddd; padding: 5pt 8pt; text-align: left; vertical-align: top; }
  th { background: #f3f3f3; font-weight: 700; }
  .tag {
    display: inline-block;
    padding: 1pt 7pt;
    border-radius: 999px;
    font-size: 8pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.3pt;
    color: #fff;
    margin-right: 4pt;
    vertical-align: middle;
  }
  .tag-back { background: #0A66C2; }
  .tag-front { background: #C21532; }
  .tag-env { background: #B57A00; }
  .tag-db { background: #0E8A3A; }
  .tag-info { background: #6B6B6B; }
  .box {
    background: #FBE7EB;
    border-left: 3pt solid #C21532;
    padding: 8pt 12pt;
    border-radius: 0 6pt 6pt 0;
    margin: 8pt 0;
    page-break-inside: avoid;
    font-size: 10pt;
  }
  .box strong { color: #8F0F24; }
  .box-info { background: #EFF6FF; border-left-color: #1D4ED8; }
  .box-info strong { color: #1D4ED8; }
  .box-ok { background: #E6F7EC; border-left-color: #0E8A3A; }
  .box-ok strong { color: #0E8A3A; }
  .meta { color: #6b6b6b; font-size: 9pt; margin-bottom: 20pt; }
  .toc { background: #f8f8f8; padding: 14pt 18pt; border-radius: 6pt; font-size: 10pt; }
  .toc ol { margin: 0 0 0 18pt; }
  hr { border: 0; border-top: 1pt solid #ddd; margin: 18pt 0; }
</style>
</head>
<body>

<h1>Guía de operación — Insignias IDC</h1>
<div class="meta">
  Flujo de trabajo para mantener y desplegar cambios en producción (AWS).<br>
  Dominio: <code>https://insignias.idconline.mx</code> · Región: us-west-2 · Generado: ${new Date().toLocaleDateString('es-MX', { dateStyle: 'long' })}
</div>

<div class="toc">
  <strong>Contenido</strong>
  <ol>
    <li>Arquitectura en 1 minuto</li>
    <li><strong>Local vs. AWS (dos entornos separados)</strong></li>
    <li>Flujo de trabajo (Git + deploys)</li>
    <li>Cambiar variables de entorno</li>
    <li>Aplicar cambios al backend</li>
    <li>Aplicar cambios al frontend</li>
    <li>Trabajar con DynamoDB</li>
    <li>Crear o resetear admins</li>
    <li>Ver logs y monitorear</li>
    <li>Troubleshooting común</li>
    <li>Rollback rápido</li>
    <li>Qué sigue (pendientes para prod real)</li>
  </ol>
</div>

<h2>1. Arquitectura en 1 minuto</h2>

<table>
  <tr><th>Pieza</th><th>Qué hace</th><th>Dónde vive</th></tr>
  <tr><td>Frontend</td><td>React + Vite. Contenido estático.</td><td>S3 <code>idc-insignias-web</code> + CloudFront</td></tr>
  <tr><td>Backend</td><td>Node + Express (serverless-http).</td><td>Lambda <code>idc-insignias-api</code> (us-west-2)</td></tr>
  <tr><td>API Gateway</td><td>Expone la Lambda al mundo.</td><td>HTTP API <code>idc-insignias-http-api</code></td></tr>
  <tr><td>CDN + SSL</td><td>Cachea estáticos. Rutea /api/* al API GW.</td><td>CloudFront + ACM (us-east-1)</td></tr>
  <tr><td>DNS</td><td>insignias.idconline.mx → CloudFront.</td><td>Route 53</td></tr>
  <tr><td>Base de datos</td><td>7 tablas (Users, Badges, etc.)</td><td>DynamoDB (us-west-2) con prefijo <code>prod_</code></td></tr>
  <tr><td>Storage</td><td>PDFs, PNGs, insignias de plantillas.</td><td>S3 <code>idc-insignias-data</code></td></tr>
  <tr><td>Correos</td><td>Envío SMTP de constancias y claim-links.</td><td>SES (us-west-2)</td></tr>
  <tr><td>Secretos</td><td>Passwords Odoo, SMTP, session secret.</td><td>Secrets Manager <code>idc-insignias/prod</code></td></tr>
  <tr><td>Logs</td><td>Todo lo que imprime la Lambda.</td><td>CloudWatch Logs <code>/aws/lambda/idc-insignias-api</code></td></tr>
</table>

<h2>2. Local vs. AWS (dos entornos separados)</h2>

<div class="box box-info">
  <strong>Lo más importante</strong>: tu máquina local y AWS son DOS mundos aparte.
  Lo que cambias en local <strong>no se refleja</strong> en AWS hasta que corres los scripts de deploy.
  Esto es a propósito: puedes romper lo que quieras local sin tocar producción.
</div>

<table>
  <tr><th>Concepto</th><th>Local (tu PC)</th><th>AWS (prod)</th></tr>
  <tr><td>Base de datos</td><td>DynamoDB Local en Docker (<code>:8000</code>) con prefijo <code>dev_</code></td><td>DynamoDB managed (us-west-2) con prefijo <code>prod_</code></td></tr>
  <tr><td>Storage</td><td>Carpeta <code>server/.storage/</code></td><td>Bucket S3 <code>idc-insignias-data</code></td></tr>
  <tr><td>Backend</td><td><code>npm run dev:server</code> en puerto 4000</td><td>Lambda <code>idc-insignias-api</code></td></tr>
  <tr><td>Frontend</td><td><code>npm run dev:client</code> en puerto 5173</td><td>S3 + CloudFront</td></tr>
  <tr><td>Env vars</td><td><code>.env</code></td><td><code>.env.aws</code> → Lambda env + Secrets Manager</td></tr>
  <tr><td>URL</td><td><code>http://localhost:5173</code></td><td><code>https://insignias.idconline.mx</code></td></tr>
  <tr><td>Correos</td><td>EMAIL_TEST_MODE=true recomendado</td><td>SES real</td></tr>
</table>

<h3>Arrancar el ambiente local (cada vez que te sientas a trabajar)</h3>

<ol>
  <li><strong>Abre Docker Desktop</strong>. Espera a que diga "Engine running" (icono en la bandeja).</li>
  <li><strong>En Git Bash, arranca DynamoDB Local</strong>:
    <pre><code>cd ~/Desktop/dev/insignias-idc
npm run db:up</code></pre>
    Si es la primera vez del día esto levanta el contenedor en <code>:8000</code>. Es idempotente (correrlo varias veces no hace nada malo).
  </li>
  <li><strong>Si creaste tablas nuevas en el código</strong> (raro):
    <pre><code>npm run db:init</code></pre>
    Esto crea/verifica tablas en la DynamoDB local. No afecta prod.
  </li>
  <li><strong>Levanta server + client</strong>:
    <pre><code>npm run dev</code></pre>
    Server en <code>localhost:4000</code>, cliente en <code>localhost:5173</code>. Vite tiene hot-reload: cambias un archivo, se refresca solo.
  </li>
</ol>

<h3>¿Necesito Docker siempre?</h3>

<ul>
  <li><strong>Sí</strong>, si vas a usar DynamoDB local (lo normal cuando pruebas flujos de datos).</li>
  <li><strong>No</strong>, si solo vas a tocar CSS/componentes que no leen la DB (puedes trabajar sin el server o apuntando el server a otra DB). Pero lo más fácil es dejar Docker corriendo mientras trabajas.</li>
</ul>

<h3>Si prefieres apuntar a la DB de AWS desde local (no recomendado)</h3>

<p>Para pruebas puntuales puedes:</p>
<ol>
  <li>Quitar <code>DYNAMODB_ENDPOINT</code> de <code>.env</code> (vaciarlo).</li>
  <li>Poner <code>TABLE_PREFIX=prod_</code>.</li>
  <li>Reiniciar el server local.</li>
</ol>

<div class="box"><strong>Cuidado</strong>: así cualquier escritura local va directo a prod. Mejor úsalo solo para leer (ej. un script de diagnóstico). Para trabajar normal, deja Docker + DynamoDB Local.</div>

<h3>¿Cuándo se refleja lo que hago local en AWS?</h3>

<p><strong>Nunca automáticamente</strong>. Tú decides cuándo subir cambios:</p>

<table>
  <tr><th>Cambio local</th><th>Para que llegue a AWS, corre</th></tr>
  <tr><td>Código del backend (<code>server/</code>)</td><td><code>./infra/03-lambda.sh</code></td></tr>
  <tr><td>Código del frontend (<code>client/</code>)</td><td><code>./infra/04-frontend.sh</code> + invalidation CloudFront</td></tr>
  <tr><td>Nueva env var en <code>.env.aws</code> (normal)</td><td><code>./infra/03-lambda.sh</code></td></tr>
  <tr><td>Nueva env var SECRET</td><td><code>./infra/02-infra.sh</code> + <code>./infra/03-lambda.sh</code></td></tr>
  <tr><td>Nueva tabla DynamoDB</td><td><code>./infra/02-infra.sh</code> (crea en AWS lo que exista en <code>db/tables.js</code>)</td></tr>
  <tr><td>Nada que afecte a usuarios (solo scripts, docs, tests)</td><td>No deployas, solo commit + push</td></tr>
</table>

<h3>Apagar al terminar el día</h3>

<p>Opcional, pero si quieres liberar RAM:</p>
<pre><code>npm run db:down   # apaga el contenedor de Docker
# Ctrl+C en la terminal de npm run dev (apaga server + Vite)</code></pre>

<p>Los datos de DynamoDB local persisten en un volumen de Docker (no se borran al apagar el contenedor).</p>

<h2>3. Flujo de trabajo (Git + deploys)</h2>

<p>Recomendación: <strong>no toques master directo</strong>. Trabaja en ramas:</p>

<pre><code>git checkout -b feature/nombre-corto    # rama nueva
# ... haces tus cambios, commits ...
git push -u origin feature/nombre-corto

# Cuando esté probado localmente:
git checkout master
git pull origin master
git merge --no-ff feature/nombre-corto -m "feat: lo que hiciste"
git push origin master

# Después deployas desde master</code></pre>

<div class="box box-info">
  <strong>¿Cuándo deployar?</strong> Después del merge a master, no antes. Así el código en AWS es siempre lo que está en <code>origin/master</code>.
</div>

<h2>4. Cambiar variables de entorno</h2>

<h3><span class="tag tag-env">env</span> Variables no sensibles (ej. ADMIN_EMAILS, APP_URL, ALLOW_EVENT_RESET)</h3>

<ol>
  <li>Abre <code>.env.aws</code> en tu editor.</li>
  <li>Cambia el valor que quieras. <strong>No pongas comentarios inline</strong> (ponlos en la línea de arriba).</li>
  <li>Redeploya la Lambda para que tome la nueva variable:
    <pre><code>./infra/03-lambda.sh</code></pre>
  </li>
  <li>Verifica con un curl que el cambio tomó efecto.</li>
</ol>

<h3><span class="tag tag-env">env</span><span class="tag tag-info">SECRET</span> Variables sensibles (passwords, SMTP, SESSION_SECRET)</h3>

<ol>
  <li>Abre <code>.env.aws</code> y cambia el valor sin comentarios inline.</li>
  <li>Sube el nuevo secreto a Secrets Manager:
    <pre><code>./infra/02-infra.sh</code></pre>
  </li>
  <li>Redeploya la Lambda para que vuelva a leer el secreto:
    <pre><code>./infra/03-lambda.sh</code></pre>
  </li>
</ol>

<div class="box">
  <strong>Las variables sensibles</strong> son las 4 marcadas con [SECRET] en <code>.env.aws.example</code>:
  <code>REACT_APP_ODOO_PASS</code>, <code>SESSION_SECRET</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code>.
  Estas NO van como env var de Lambda directamente, van a Secrets Manager (la Lambda las lee al cold start).
</div>

<h3>Agregar o quitar un admin</h3>

<ol>
  <li>Edita <code>ADMIN_EMAILS</code> en <code>.env.aws</code> (lista separada por comas).</li>
  <li><code>./infra/03-lambda.sh</code> para que la Lambda tome el nuevo rol.</li>
  <li>Si el admin es nuevo, también crea su cuenta:
    <pre><code>ENV_FILE=./.env.aws node server/scripts/create-admin.js nuevo@idc.mx "Password2026"</code></pre>
  </li>
</ol>

<h2>5. Aplicar cambios al backend</h2>

<h3><span class="tag tag-back">backend</span> Cambié código en <code>server/</code> ¿cómo lo subo?</h3>

<ol>
  <li>Haz tus cambios en <code>server/</code>.</li>
  <li>Prueba local con <code>npm run dev:server</code>.</li>
  <li>Commitea y pushea a master.</li>
  <li>Redeploy a Lambda (empaqueta + sube):
    <pre><code>./infra/03-lambda.sh</code></pre>
  </li>
  <li>Verifica con un curl:
    <pre><code>curl https://insignias.idconline.mx/api/health</code></pre>
  </li>
</ol>

<p>Tarda ~5 min (el bundle pesa ~96 MB por Chromium).</p>

<div class="box box-info">
  <strong>Hotfix sin rebundle</strong>: si solo cambias env vars, no redeploys código. Usa Consola AWS → Lambda → Configuration → Environment variables → Edit. Ahorras 5 min.
</div>

<h3>Si el cambio incluye instalar deps nuevas</h3>

<ol>
  <li><code>cd server && npm install nueva-dep --save</code></li>
  <li>Prueba local.</li>
  <li><code>./infra/03-lambda.sh</code> (el script hace <code>npm install --omit=dev</code> dentro del bundle).</li>
</ol>

<h2>6. Aplicar cambios al frontend</h2>

<h3><span class="tag tag-front">frontend</span> Cambié código en <code>client/</code></h3>

<ol>
  <li>Haz tus cambios en <code>client/</code>.</li>
  <li>Prueba local con <code>npm run dev:client</code> (abre http://localhost:5173).</li>
  <li>Commitea y pushea a master.</li>
  <li>Sube el nuevo build a S3:
    <pre><code>./infra/04-frontend.sh</code></pre>
  </li>
  <li><strong>Invalida cache de CloudFront</strong> (sin esto, los usuarios ven la versión vieja):
    <ul>
      <li>Consola AWS → CloudFront → tu distribución → tab <strong>Invalidations</strong> → Create</li>
      <li>Object paths: <code>/*</code></li>
      <li>Create. Tarda 1-3 min.</li>
    </ul>
  </li>
  <li>Abre <code>https://insignias.idconline.mx</code> en una ventana de incógnito para verificar.</li>
</ol>

<h3>Automatizar invalidation en el script</h3>

<p>El script <code>04-frontend.sh</code> ya detecta tu distribución de CloudFront por el alias y lanza la invalidation automáticamente. Si por alguna razón no lo hace, córrela manual.</p>

<h2>7. Trabajar con DynamoDB</h2>

<table>
  <tr><th>Tabla</th><th>Para qué</th><th>Toca con cuidado</th></tr>
  <tr><td><code>prod_Users</code></td><td>Cuentas con passwords</td><td>Sí (pierdes logins)</td></tr>
  <tr><td><code>prod_Badges</code></td><td>Constancias emitidas</td><td>Sí (histórico)</td></tr>
  <tr><td><code>prod_BadgeClaims</code></td><td>Quién es dueño de qué insignia</td><td>Sí (histórico)</td></tr>
  <tr><td><code>prod_EventTemplates</code></td><td>Plantillas por evento (insignia + fondo)</td><td>Moderado</td></tr>
  <tr><td><code>prod_AttendeeOverrides</code></td><td>Correcciones a correos/nombres de Odoo</td><td>Moderado</td></tr>
  <tr><td><code>prod_AuthTokens</code></td><td>Tokens de activación / reset / claim</td><td>Expiran solos con TTL</td></tr>
  <tr><td><code>prod_Sessions</code></td><td>Sesiones de login</td><td>Expiran solos con TTL</td></tr>
</table>

<h3>Ver qué hay en una tabla</h3>

<ul>
  <li><strong>Consola web</strong>: AWS Console → DynamoDB → Tables → tu tabla → <strong>Explore table items</strong>. Muy visual para inspeccionar.</li>
  <li><strong>CLI</strong>:
    <pre><code>aws dynamodb scan --table-name prod_Users --region us-west-2</code></pre>
  </li>
</ul>

<h3>Editar un ítem manualmente</h3>

<p>Consola web → Explore items → click en el ítem → <strong>Edit item</strong> → cambias valores → Save.</p>

<div class="box"><strong>Nunca</strong> borres items de <code>prod_Badges</code> o <code>prod_BadgeClaims</code> a mano sin tener backup. PITR está activo, puedes restaurar, pero prefiere no romper.</div>

<h3>Backup / restore</h3>

<p>PITR (Point-in-Time Recovery) está activo. Para restaurar a un momento previo:</p>
<ol>
  <li>Consola DynamoDB → tabla → tab <strong>Backups</strong> → <strong>Restore to point in time</strong>.</li>
  <li>Elige fecha/hora.</li>
  <li>Te crea una tabla nueva con esos datos. De ahí migras lo necesario.</li>
</ol>

<h2>8. Crear o resetear admins</h2>

<p>Script directo en DynamoDB, sin SMTP ni correos:</p>

<pre><code>ENV_FILE=./.env.aws node server/scripts/create-admin.js correo@idc.mx "PasswordSegura123"</code></pre>

<ul>
  <li>Si el usuario no existe → lo crea.</li>
  <li>Si ya existe → le resetea la contraseña.</li>
  <li>Para que tenga rol admin, su email debe estar en <code>ADMIN_EMAILS</code> del <code>.env.aws</code>.</li>
</ul>

<p>Password mínima: 8 chars, 1 letra, 1 número.</p>

<h2>9. Ver logs y monitorear</h2>

<h3>Logs de Lambda en vivo</h3>

<pre><code>MSYS_NO_PATHCONV=1 aws logs tail /aws/lambda/idc-insignias-api --since 5m --region us-west-2</code></pre>

<p>Para seguimiento en vivo (--follow):</p>

<pre><code>MSYS_NO_PATHCONV=1 aws logs tail /aws/lambda/idc-insignias-api --follow --region us-west-2</code></pre>

<p>El <code>MSYS_NO_PATHCONV=1</code> solo es necesario en Git Bash (Windows); en Linux/Mac no lo pongas.</p>

<h3>Consola de CloudWatch</h3>

<p>Más visual: <code>https://us-west-2.console.aws.amazon.com/cloudwatch/home?region=us-west-2#logsV2:log-groups</code></p>

<h3>Métricas básicas</h3>

<ul>
  <li>Lambda → tab Monitor → invocaciones, errores, duración, cold starts</li>
  <li>API Gateway → tab Monitor → requests, latencia, 4xx, 5xx</li>
  <li>CloudFront → tab Reports → traffic, cache hit rate</li>
</ul>

<h2>10. Troubleshooting común</h2>

<table>
  <tr><th>Síntoma</th><th>Causa probable</th><th>Fix</th></tr>
  <tr>
    <td>CloudFront devuelve HTML para /api/*</td>
    <td>Cache vieja o behavior mal configurado</td>
    <td>Invalidation <code>/*</code>; revisa origin del behavior apigw</td>
  </tr>
  <tr>
    <td>API Gateway devuelve 403</td>
    <td>Origin Request Policy manda Host del viewer</td>
    <td>Cambia a <code>AllViewerExceptHostHeader</code></td>
  </tr>
  <tr>
    <td>Lambda da 500 con "Access Denied"</td>
    <td>Password de Odoo o SMTP corrupto en Secret</td>
    <td>Revisa <code>.env.aws</code> (comentarios inline), corre 02-infra.sh</td>
  </tr>
  <tr>
    <td>Lambda timeout &gt; 30s</td>
    <td>Cold start de Chromium o Odoo lento</td>
    <td>Sube memoria a 3008 MB; sube timeout a 90s</td>
  </tr>
  <tr>
    <td>Correo "535 Invalid login"</td>
    <td>SMTP_USER/PASS incorrectos en Secret</td>
    <td>Regenera credentials en SES Console; actualiza .env.aws; 02-infra.sh</td>
  </tr>
  <tr>
    <td>Cambios al frontend no se ven</td>
    <td>Cache de CloudFront o del navegador</td>
    <td>Invalidation <code>/*</code>; Ctrl+F5 en el browser</td>
  </tr>
  <tr>
    <td>"module not found" en logs Lambda</td>
    <td>Archivo faltante en el bundle</td>
    <td>Revisa <code>03-lambda.sh</code>, verifica que copie toda <code>server/</code></td>
  </tr>
  <tr>
    <td>Login dice "contraseña incorrecta" pero sé que es</td>
    <td>El user no existe o está en otra tabla</td>
    <td>Corre create-admin.js para resetear</td>
  </tr>
</table>

<h2>11. Rollback rápido</h2>

<h3>Backend</h3>

<p>Lambda guarda versiones automáticamente. Para volver a una anterior:</p>
<ol>
  <li>Consola AWS → Lambda → <code>idc-insignias-api</code> → tab Versions</li>
  <li>Elige una versión antigua, crea un alias o apunta la Function URL a esa versión.</li>
</ol>

<p>Más simple: deshaz el commit en git, corre <code>./infra/03-lambda.sh</code> de nuevo.</p>

<h3>Frontend</h3>

<p>S3 tiene versioning activo. Puedes restaurar una versión anterior de un objeto desde la consola. Pero más fácil: <code>git revert</code> + <code>./infra/04-frontend.sh</code>.</p>

<h3>DynamoDB</h3>

<p>Usa PITR (ver sección 6).</p>

<h2>12. Qué sigue (pendientes para prod real)</h2>

<ul>
  <li><strong>Visor público /v/&lt;folio&gt;</strong>: el correo lo linkea pero aún no existe la ruta → 404.</li>
  <li><strong>Panel admin "quién reclamó qué"</strong>: por evento, con botón para liberar claims mal dados.</li>
  <li><strong>Rate limit distribuido</strong>: hoy es en memoria del proceso Lambda. Mover a DynamoDB store para multi-instancia.</li>
  <li><strong>Logger estructurado</strong> (pino) con request-id en CloudWatch.</li>
  <li><strong>Sentry</strong> o similar para errores no capturados.</li>
  <li><strong>GitHub Actions</strong>: deploy automático al mergear a master.</li>
  <li><strong>Cambiar a Odoo producción</strong>: hoy apunta a QA (<code>idcqa.opit.mx</code>). Cambiar en <code>.env.aws</code> cuando toque.</li>
  <li><strong>Rotar credenciales</strong>: las SMTP y Odoo que están en Secrets Manager hoy se compartieron por chat durante dev. Regenéralas cuando puedas.</li>
</ul>

<hr>

<div class="meta">
  Insignias Digitales IDC · AWS deploy · Documentación operativa
</div>

</body>
</html>`;

console.log('[info] Lanzando Puppeteer para generar el PDF…');
const browser = await puppeteer.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox'],
});
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({
  path: OUT,
  format: 'letter',
  printBackground: true,
  margin: { top: '22mm', bottom: '22mm', left: '18mm', right: '18mm' },
});
await browser.close();

console.log(`[ok]   PDF generado: ${OUT}`);
