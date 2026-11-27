// DynamoDB client. En local apunta a DYNAMODB_ENDPOINT con credenciales dummy
// explícitas (sin tocar AWS_ACCESS_KEY_ID del entorno). En nube usa la cadena
// normal de proveedores de AWS (role, credenciales del entorno, etc.).
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const REGION = process.env.AWS_REGION || 'us-east-1';

// Node 17+ prefiere IPv6 al resolver "localhost"; DynamoDB Local sólo escucha
// en IPv4. Forzamos 127.0.0.1 para que la conexión no cuelgue.
const endpoint = (process.env.DYNAMODB_ENDPOINT || '')
  .replace('://localhost:', '://127.0.0.1:');

const raw = endpoint
  ? new DynamoDBClient({
      region: REGION,
      endpoint,
      credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    })
  : new DynamoDBClient({ region: REGION });

export const ddb = DynamoDBDocumentClient.from(raw, {
  marshallOptions: { removeUndefinedValues: true, convertEmptyValues: false },
});

export const ddbRaw = raw;
