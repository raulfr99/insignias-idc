# Deploy a AWS — Insignias IDC

Guía end-to-end para dejar `insignias.idconline.mx` corriendo en AWS.

## Arquitectura

```
Usuario
  ↓
Route 53 (insignias.idconline.mx)
  ↓
CloudFront
  ├─ /api/*  →  API Gateway HTTP  →  Lambda (Node 20 + Chromium)
  │                                      ├─ DynamoDB (prefijo prod_)
  │                                      ├─ S3 (idc-insignias-data)
  │                                      ├─ SES SMTP (us-west-2)
  │                                      └─ Secrets Manager
  └─ /*      →  S3 (idc-insignias-web, contenido estático de Vite)
```

Todo en **us-west-2** (donde ya está SES). El certificado SSL de CloudFront
tiene que estar en us-east-1 (regla de AWS), pero son 3 minutos.

---

## Antes de empezar

Necesitas:

1. **AWS CLI** instalado — https://aws.amazon.com/cli/
2. Credenciales IAM con permisos de administrador (al menos para el primer deploy).
   Ejecuta `aws configure`:
   ```
   AWS Access Key ID: ...
   AWS Secret Access Key: ...
   Default region name: us-west-2
   Default output format: json
   ```
3. **Node 20+** y **npm**.
4. En Windows: usa **Git Bash** o **WSL** para correr los scripts `.sh`.

---

## Paso 0 — llena el `.env.aws`

```bash
cp .env.aws.example .env.aws
```

Abre `.env.aws` y llena los valores marcados `[SECRET]`:

- `REACT_APP_ODOO_PASS` — password de Odoo (usa la del `.env` local por ahora)
- `SESSION_SECRET` — genera uno nuevo con `openssl rand -hex 32`
- `SMTP_USER` y `SMTP_PASS` — los de SES us-west-2 (ya los tienes en `.env`)

> ⚠️ NO commitees `.env.aws` — ya está en `.gitignore`.

---

## Paso 1 — verifica prerrequisitos

```bash
chmod +x infra/*.sh
./infra/01-prerequisites.sh
```

Chequea que tengas `aws`, `node`, `zip`, credenciales OK y SES verificado.
Si algo falta, te dice qué.

---

## Paso 2 — crea la infra base (S3 + DynamoDB + Secret)

```bash
./infra/02-infra.sh
```

Crea:
- 2 buckets S3 (`idc-insignias-web`, `idc-insignias-data`) con versioning.
- 7 tablas DynamoDB con prefijo `prod_`.
- PITR activado en las tablas con datos críticos.
- Secreto en Secrets Manager con las 4 vars sensibles.

**Tiempo**: ~1 minuto.

---

## Paso 3 — deploya la Lambda

```bash
./infra/03-lambda.sh
```

Hace:
- Empaqueta `server/` en un ZIP (incluye `puppeteer-core` + `@sparticuz/chromium`).
- Crea un rol IAM mínimo (`idc-insignias-lambda-role`) con permisos a DynamoDB, S3 (solo data bucket), Secrets Manager, CloudWatch Logs.
- Crea (o actualiza) la función Lambda con 2 GB RAM, timeout 60s, Node 20.
- Expone una **Function URL** temporal para probar sin API Gateway.

**Tiempo**: ~3-5 minutos (el ZIP pesa ~80 MB por Chromium).

Al final verás una URL tipo:

```
https://abc123xyz.lambda-url.us-west-2.on.aws/
```

Pruébala:

```bash
curl https://abc123xyz.lambda-url.us-west-2.on.aws/api/health
# → {"ok":true,"odoo_url":"https://idcqa.opit.mx",...}
```

Si eso responde OK, la Lambda ya funciona.

---

## Paso 4 — API Gateway HTTP (manual, 5 min en consola)

La Function URL es para pruebas rápidas. Para producción queremos API Gateway
con un dominio custom y CloudFront al frente.

### Consola web → API Gateway → Create API → HTTP API

1. Name: `idc-insignias-http-api`
2. **Integrations**: Add integration → **Lambda** → selecciona `idc-insignias-api`
3. **Routes**: `ANY /{proxy+}` → Lambda integration
4. **Stages**: default stage, auto-deploy ON
5. **CORS**:
   - Allow origins: `https://insignias.idconline.mx`
   - Allow methods: `GET,POST,PUT,DELETE,OPTIONS`
   - Allow headers: `Content-Type,X-Requested-With,Authorization`
   - Expose headers: `Set-Cookie`
   - Allow credentials: **ON**

Copia la URL del endpoint (algo como `https://xyz.execute-api.us-west-2.amazonaws.com`).
La usarás en el paso 6.

---

## Paso 5 — Certificado SSL (ACM en us-east-1)

**Importante**: CloudFront solo acepta certs de **us-east-1**, aunque todo lo
demás esté en us-west-2.

### Consola web → AWS Certificate Manager → **cambia región a us-east-1** → Request certificate

1. Public certificate
2. Domain name: `insignias.idconline.mx`
3. Validation: **DNS validation**
4. Request → verás un CNAME que debes poner en tu DNS (Route 53 si está ahí, o el DNS de idconline.mx).

Cuando el cert pase a estado **Issued** (5-30 min dependiendo del DNS), continuamos.

---

## Paso 6 — CloudFront (manual, 10 min en consola)

### Consola web → CloudFront → Create distribution

1. **Origins** (agregar 2):
   - Origin 1: `idc-insignias-web.s3.us-west-2.amazonaws.com`
     - Type: S3
     - Origin access: **Origin Access Control (OAC)** → Create new OAC → Sign requests
     - Después de crear la distribución, CloudFront te pide copiar un bucket policy al bucket S3. Hazlo.
   - Origin 2: la URL de API Gateway sin `https://` (ej: `xyz.execute-api.us-west-2.amazonaws.com`)
     - Protocol: HTTPS only
     - Origin path: dejar vacío

2. **Behaviors**:
   - Default (`/*`) → origen S3, Viewer protocol `Redirect HTTP to HTTPS`, cache policy `CachingOptimized`
   - Add behavior: `/api/*` → origen API Gateway, `AllViewerExceptHostHeader`, cache policy `CachingDisabled`, origin request policy `AllViewer`, response headers policy `SimpleCORS`

3. **Settings**:
   - Alternate domain name (CNAME): `insignias.idconline.mx`
   - SSL certificate: elige el que creaste en el paso 5
   - Default root object: `index.html`

4. **Custom error responses**: agrega
   - 403 → `/index.html`, HTTP 200 (para que React Router funcione)
   - 404 → `/index.html`, HTTP 200

Create. Guarda el **Distribution domain name** (algo como `d123abc.cloudfront.net`).
Tarda 10-15 min en propagarse mundialmente.

---

## Paso 7 — DNS (Route 53)

### Consola web → Route 53 → Hosted zones → `idconline.mx`

Crea un registro:
- Record name: `insignias`
- Record type: `A`
- **Alias**: ON
- Route traffic to: **Alias to CloudFront distribution** → selecciona la que creaste

Si `idconline.mx` no está en Route 53, haz un CNAME `insignias.idconline.mx` →
`d123abc.cloudfront.net` en donde tengan el DNS.

Propagación: 1-30 min.

---

## Paso 8 — subir el frontend

```bash
./infra/04-frontend.sh
```

Compila Vite con `vite build`, sincroniza `client/dist/` al bucket web, y si
CloudFront ya está, invalida su cache.

**Tiempo**: ~1 minuto.

---

## Paso 9 — verifica

```bash
curl https://insignias.idconline.mx/api/health
# → {"ok":true,...}
```

Abre `https://insignias.idconline.mx` en el navegador. Deberías ver el landing.

Prueba el flujo completo: login, admin, un envío en modo prueba.

---

## Si algo sale mal

| Síntoma | Qué revisar |
|---|---|
| 502 Bad Gateway en `/api/*` | CloudWatch Logs → `/aws/lambda/idc-insignias-api` |
| CORS error en el browser | Settings de CORS en API Gateway (paso 4) |
| 403 en `/*` (frontend) | Bucket policy del `idc-insignias-web` (OAC paso 6) |
| Correos no llegan | SES us-west-2 en sandbox → pedir production access |
| PDFs no se generan | Memoria de Lambda (subir a 3008 MB) y timeout (60→90s) |
| `secrets` no cargan | Rol IAM, tag `SECRET_NAME` env var, policy de Secrets Manager |

Para ver logs de Lambda en vivo:

```bash
aws logs tail /aws/lambda/idc-insignias-api --follow --region us-west-2
```

---

## Para deploys posteriores

Después del setup inicial, solo necesitas 2 scripts:

```bash
./infra/03-lambda.sh      # redeploya el backend
./infra/04-frontend.sh    # redeploya el cliente
```

Los dos son idempotentes. Cada uno toma 1-3 minutos.

---

## Costo mensual estimado (volumen chico IDC)

| Servicio | Config | Costo |
|---|---|---|
| Lambda | 2 GB, ~1000 invokes/mes | ~$2 |
| API Gateway HTTP | ~1000 reqs | ~$1 |
| CloudFront | 10 GB egress | ~$1 |
| S3 | 10 GB storage + requests | ~$2 |
| DynamoDB (on-demand) | <100k reads/mes | ~$1 |
| SES | 1-2k correos | <$0.50 |
| Secrets Manager | 1 secreto | $0.40 |
| Route 53 | 1 zona | $0.50 |
| **Total** | | **~$10 USD/mes** |

---

## Qué NO está automatizado (pendientes conscientes)

- API Gateway (paso 4): consola web. Automatizable con otro script si quieres.
- ACM cert (paso 5): consola web (requiere confirmación DNS, es interactivo).
- CloudFront (paso 6): consola web. Automatizable pero el JSON es largo.
- Route 53 (paso 7): consola web, 2 clicks.

Si te interesa que lo mueva todo a Terraform o CDK después del primer deploy
funcionando, dime y lo hacemos.
