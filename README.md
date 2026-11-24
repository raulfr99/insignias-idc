# Insignias Digitales IDC

Sistema demo (React + Vite + Node/Express) para gestionar seminarios de IDC desde Odoo
y entregar insignias digitales a los asistentes.

## Arquitectura

```
insignias-idc/
├── .env                # Credenciales Odoo (NO se expone al navegador)
├── server/             # Proxy JSON-RPC a Odoo (Express)
│   ├── index.js
│   └── odoo.js
└── client/             # App React (Vite)
    ├── src/
    │   ├── pages/      # Landing, Events, EventDetail, MyBadges, Badge
    │   ├── components/ # Header, EventCard, BadgeStar
    │   ├── utils/      # category, date
    │   ├── api.js      # Llamadas al proxy
    │   └── styles.css
    └── vite.config.js  # Proxy /api -> http://localhost:4000
```

El navegador **nunca** habla con Odoo directo (CORS + credenciales). Todo pasa por el server
Node que lee `.env` y firma los JSON-RPC con el `uid` + `pass` configurados.

## Requisitos
- Node.js 18+ (necesario para `node --watch`)
- npm 9+

## Variables de entorno (`.env` en raiz)

```
REACT_APP_ODOO_URL=https://idc.opit.mx
REACT_APP_ODOO_DB=idc_v17_prod
REACT_APP_ODOO_UID=80
REACT_APP_ODOO_PASS=***
```

Se mantuvieron los nombres `REACT_APP_*` que ya habias puesto. El prefijo es irrelevante
en Node; solo importa que las llaves existan.

## Instalar

```bash
npm run install:all
```

Esto corre `npm install` en raiz, `server/` y `client/`.

## Correr en desarrollo

```bash
npm run dev
```

Levanta en paralelo:
- API/proxy -> http://localhost:4000
- Cliente Vite -> http://localhost:5173

Vite proxeea automaticamente `/api/*` hacia el servidor Node.

Si prefieres levantarlos por separado:
```bash
npm run dev:server
npm run dev:client
```

## Probar la conexion a Odoo

```bash
curl http://localhost:4000/api/health
curl http://localhost:4000/api/events | head
curl http://localhost:4000/api/events/72
curl http://localhost:4000/api/events/72/attendees
```

Los IDs 72 son los que usaste de ejemplo:
- https://idc.opit.mx/web?debug=1#id=72&model=event.event&view_type=form
- https://idc.opit.mx/web?debug=1#action=517&active_id=72&model=event.registration&view_type=list

## Endpoints del proxy

| Metodo | Ruta | Modelo Odoo |
|--------|------|-------------|
| GET | `/api/events` | `event.event` (search_read) |
| GET | `/api/events/:id` | `event.event` (read) |
| GET | `/api/events/:id/attendees` | `event.registration` (domain `event_id=:id`) |
| GET | `/api/event-tags` | `event.tag` |
| GET | `/api/event-stages` | `event.stage` |
| POST | `/api/events/:id/finish` | (demo no-op, pendiente) |
| GET | `/api/meta/event-fields` | `fields_get` para inspeccionar |
| GET | `/api/meta/registration-fields` | `fields_get` para inspeccionar |

## Vistas (rutas en el cliente)

| Ruta | Descripcion | Mockup |
|------|-------------|--------|
| `/` | Landing con 6 categorias y CTA | Pagina 1 |
| `/eventos` | Dashboard admin (filtros + buscador) | - |
| `/eventos/:id` | Detalle + asistentes + accion de insignias | - |
| `/mis-insignias` | Lista pseudo-publica (demo) | Pagina 2 |
| `/mis-insignias/:eventId` | Lista de insignias de un evento especifico | Pagina 2 |
| `/insignia/:eventId/:attendeeId` | Insignia individual + descarga PDF/PNG | Pagina 3 |

## Pendientes / TODO cuando confirmes

1. **Envio por correo** real: encadenar `mail.mail.create()` + `send()` en Odoo con el PDF
   de la insignia como attachment, iterando sobre `event.registration`.
2. **Mover stage del evento** al finalizar: escribir `event.event.stage_id` al stage con
   `pipe_end=true` (ya esta escrito el endpoint, solo falta descomentar la logica).
3. **Edicion de evento y alta de asistente** desde el panel lateral (hoy esta deshabilitado).
4. **Login** real (SSO con Odoo o auth propia), hoy el boton es cosmetico.
5. **Mapeo de categorias**: hoy es heuristico por nombre; si en Odoo manejan `event.tag`
   con categorias estrictas (fiscal / seguridad social / etc.), ajustamos el detector para
   leerlas directo.

## Notas

- El boton "Finalizar y enviar insignias" en el detalle del evento **no** toca Odoo todavia.
  Simplemente te manda a `/mis-insignias/:id` que es donde se pre-visualizan. Cuando tengas
  claro si quieres mover la etapa del evento y disparar correos, lo cableamos.
- El PDF se genera client-side con `html2canvas` + `jspdf`. Es suficiente para demo; para
  volumen mejor mover la generacion al server.
