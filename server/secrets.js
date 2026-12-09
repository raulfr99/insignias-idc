// En Lambda las credenciales sensibles viven en AWS Secrets Manager, no en
// variables de entorno (las env vars se ven en la consola, el secreto NO).
// Al primer uso, cargamos el JSON del secreto y lo mergeamos a process.env.
// En local, este módulo es no-op.
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

let loaded = false;

export async function loadSecretsIfNeeded() {
  if (loaded) return;
  const name = process.env.SECRET_NAME;
  const region = process.env.AWS_REGION;
  if (!name || !region) { loaded = true; return; }

  const client = new SecretsManagerClient({ region });
  try {
    const out = await client.send(new GetSecretValueCommand({ SecretId: name }));
    const data = JSON.parse(out.SecretString || '{}');
    for (const [k, v] of Object.entries(data)) {
      if (!process.env[k] && v) process.env[k] = v;
    }
    loaded = true;
    console.log('[secrets] cargado', Object.keys(data).join(', '));
  } catch (err) {
    console.error('[secrets] no pude cargar', name, err.message);
    throw err;
  }
}
