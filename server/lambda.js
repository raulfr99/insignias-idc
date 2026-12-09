// Handler para AWS Lambda. En el primer invoke (cold start) cargamos los
// secretos desde Secrets Manager y creamos la app. Los invokes warm reusan todo.
import serverless from 'serverless-http';
import { loadSecretsIfNeeded } from './secrets.js';

let serverlessHandler;

async function init() {
  if (!serverlessHandler) {
    await loadSecretsIfNeeded();
    const { createApp } = await import('./app.js');
    const app = createApp();
    serverlessHandler = serverless(app, {
      binary: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'],
    });
  }
  return serverlessHandler;
}

export const handler = async (event, context) => {
  const h = await init();
  return h(event, context);
};
