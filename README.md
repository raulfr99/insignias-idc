# Insignias Digitales IDC

Sistema (React + Vite + Node/Express) para gestionar seminarios de IDC desde Odoo
y entregar insignias/constancias digitales a los asistentes.

## Arquitectura

```
insignias-idc/
├── .env                 # Credenciales Odoo + AWS/DynamoDB/SMTP (NO se expone al navegador)
├── docker-compose.yml   # DynamoDB Local en :8000 (volumen persistente)
├── server/
│   ├── app.js           # Express app exportado (createApp)
│   ├── index.js         # bootstrap local (app.listen)
│   ├── lambda.js        # handler serverless-http (Fase 5)
│   ├── odoo.js          # JSON-RPC a Odoo
│   ├── middleware/
│   │   └── auth.js      # requireAdmin (stub; Fase 3 lo ata a Sessions)
│   ├── db/
│   │   ├── client.js    # DynamoDBDocumentClient
│   │   └── tables.js    # definición única de todas las tablas
│   ├── scripts/
│   │   └── create-tables.js  # idempotente
│   ├── storage/
│   │   └── index.js     # driver local | s3
│   ├── routes/
│   │   ├── templates.js # EventTemplates + preview + copy-from + batch
│   │   └── attendees.js # actualización de correo en Odoo
│   ├── constancias/     # generador PDF (handlebars + puppeteer)
│   │   ├── render.js
│   │   ├── fromOdoo.js
│   │   ├── templates/constancia.hbs
│   │   └── assets/
│   └── .storage/        # storage local (gitignored)
└── client/
    ├── src/pages/       # Landing, Events, EventDetail, MyBadges, Badge
    ├── src/components/  # Header, EventCard, BadgeStar, TemplateSection, AttendeeEmailCell
    └── vite.config.js   # Proxy /api -> http://localhost:4000
```

## Fases
1. **Fase 1 (actual):** datos + plantillas por evento (DynamoDB, storage, preview).
2. Fase 2: envío real de correos (SMTP + attachments de constancias).
3. Fase 3: login real (magic-link vs Odoo) con `AuthTokens` y `Sessions`.
4. Fase 4: consulta pública de insignias por folio.
5. Fase 5: despliegue a AWS (SAM + Lambda + API Gateway).

## Variables de entorno (`.env` en raíz)
No comitear el .env ni imprimir estos valores. En Fase 1 se usan:

```
# Odoo (lectura + sólo notas en chatter de event.event)
REACT_APP_ODOO_URL=...
REACT_APP_ODOO_DB=...
REACT_APP_ODOO_UID=...
REACT_APP_ODOO_PASS=...
ODOO_NOTES_ENABLED=true       # single switch para postNote (chatter)

# App
APP_URL=http://localhost:4000
ADMIN_EMAILS=raul.flores@idconline.mx
SESSION_SECRET=...

# AWS / DynamoDB
AWS_REGION=us-east-1
DYNAMODB_ENDPOINT=http://localhost:8000    # local
TABLE_PREFIX=idc-dev-

# Storage
STORAGE_DRIVER=local                        # local | s3
S3_BUCKET=                                  # Fase 5

# Correo (Fase 2)
SMTP_HOST=...
SMTP_PORT=...
SMTP_USER=...
SMTP_PASS=...
FROM_NAME=...
FROM_EMAIL=...
EMAIL_TEST_TO=...
```

## Setup local (Windows + Docker Desktop corriendo)

```bash
# 1) dependencias
npm run install:all

# 2) base de datos local (DynamoDB)
npm run db:up        # docker compose up -d
npm run db:init      # crea tablas idempotentemente

# 3) levantar server + client
npm run dev
```

- API/proxy → http://localhost:4000
- Cliente → http://localhost:5173 (proxea /api/*)
- DynamoDB Local → http://localhost:8000

## Insignia que debe entregar la diseñadora
- Formato **PNG** con **canal alfa** (fondo transparente).
- **Cuadrada** (1:1, tolerancia ±5%).
- Mínimo 800×800 px, ideal **1000×1000** px, máximo 5 MB.
- Espacio de color **sRGB**.
- **Sin textos**: la constancia ya pone nombre, evento, horas y formato.
- Figura **centrada** con **margen** (≈8–10% del lado); evita que toque los bordes.
- El servidor la normaliza a 1000×1000 PNG automáticamente.

Si no cumple, el endpoint devuelve un mensaje en español que se puede reenviar a diseño,
por ejemplo: "La insignia debe ser cuadrada (±5%). Recibimos 1200x800."

## Endpoints

### Públicos / admin (hoy requireAdmin es stub)
| Método | Ruta | Descripción |
|-------|------|-------------|
| GET | `/api/health` | estado |
| GET | `/api/events` | lista desde Odoo |
| GET | `/api/events/:id` | detalle Odoo |
| GET | `/api/events/:id/attendees` | asistentes + `emailValid` |
| GET | `/api/event-tags` / `/api/event-stages` | catálogos Odoo |
| GET | `/api/files/*` | sirve el storage local |

### Plantillas (requireAdmin)
| Método | Ruta | Descripción |
|-------|------|-------------|
| GET | `/api/events/:id/template` | 404 si no existe |
| PUT | `/api/events/:id/template` | multipart (insignia opcional) |
| POST | `/api/events/:id/template/copy-from/:otherId` | copia desde otro evento |
| GET | `/api/events/:id/template/preview.png?attendeeId=` | PNG de ejemplo |
| DELETE | `/api/events/:id/template` | sólo si status ≠ sent |
| GET | `/api/templates?ids=1,2,3` | batch para pintar badges |

### Asistentes (requireAdmin)
Odoo es sólo lectura. Las correcciones aquí van a `AttendeeOverrides` (DynamoDB) y
el GET de asistentes expone `effectiveEmail` / `effectiveName` / `emailValid`.

| Método | Ruta | Descripción |
|-------|------|-------------|
| PUT | `/api/events/:id/attendees/:attendeeId/email` | override local del correo |
| PUT | `/api/events/:id/attendees/:attendeeId/name` | override local del nombre |

### Envío (Fase 2, requireAdmin)
| Método | Ruta | Descripción |
|-------|------|-------------|
| GET | `/api/events/:id/send/summary` | totales + sin correo + modo prueba |
| POST | `/api/events/:id/send/test` | envía una constancia de ejemplo |
| POST | `/api/events/:id/send` | arranca envío masivo (202) |
| GET | `/api/events/:id/send/status` | progreso del lote |
| POST | `/api/events/:id/attendees/:attendeeId/resend` | reenvía el PDF ya generado |
| POST | `/api/events/:id/attendees/:attendeeId/regenerate` | regenera con datos efectivos y reenvía |
| DELETE | `/api/events/:id/test-badges` | borra badges de prueba (sólo con EMAIL_TEST_MODE) |
| GET | `/api/events/:id/badges` | lista Badges del evento |

Al terminar un envío masivo real, se publica una nota en el chatter del evento
(`event.event.message_post` con subtype `mail.mt_note`). En modo prueba NO se publica
nada en Odoo.

## Pruebas rápidas con curl (ejemplo evento 23)

```bash
# 1) crear plantilla con la insignia por defecto
curl -X PUT http://localhost:4000/api/events/23/template \
  -F "insignia=@server/constancias/assets/insignias/default.png" \
  -F "tipoEvento=seminario" -F "formato=Teórico práctico"

# 2) preview (lo guardas a disco y lo abres)
curl -o preview-23.png "http://localhost:4000/api/events/23/template/preview.png"

# 3) rechazo de un JPG
curl -X PUT http://localhost:4000/api/events/23/template -F "insignia=@foto.jpg"

# 4) rechazo de PNG no cuadrada (generada con sharp)
curl -X PUT http://localhost:4000/api/events/23/template -F "insignia=@tmp/no-cuadrada.png"

# 5) copiar plantilla de otro evento
curl -X POST http://localhost:4000/api/events/999/template/copy-from/23
```

## Notas Fase 1
- `requireAdmin` deja pasar todo todavía; se ata a `Sessions` en Fase 3.
- El botón "Enviar insignias" está disabled con tooltip explicando el motivo y, aunque esté
  habilitado, solo muestra "Disponible en Fase 2".
- El PUT de correo del asistente **sí escribe en Odoo**. Antes de probarlo, confirmar que
  el `.env` apunta a QA (no a producción).
