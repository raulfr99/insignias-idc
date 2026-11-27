// Handler para AWS Lambda (Fase 5). Aún no se despliega, pero la app ya está lista.
// Las variables de entorno se inyectan por la configuración de la función.
import serverless from 'serverless-http';
import { createApp } from './app.js';

const app = createApp();

export const handler = serverless(app, {
  binary: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'],
});
