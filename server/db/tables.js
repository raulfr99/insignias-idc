// Fuente única de verdad para las tablas del proyecto.
// En Fase 5 este mismo módulo se consume para generar la plantilla SAM.
// Nombres con TABLE_PREFIX (ej: "idc-dev-" -> "idc-dev-Users").

const PREFIX = () => process.env.TABLE_PREFIX || 'idc-dev-';
export const tableName = (name) => `${PREFIX()}${name}`;

export const TABLES = [
  {
    logicalName: 'Users',
    schema: {
      AttributeDefinitions: [{ AttributeName: 'email', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'email', KeyType: 'HASH' }],
      BillingMode: 'PAY_PER_REQUEST',
    },
  },
  {
    logicalName: 'EventTemplates',
    schema: {
      AttributeDefinitions: [{ AttributeName: 'eventId', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'eventId', KeyType: 'HASH' }],
      BillingMode: 'PAY_PER_REQUEST',
    },
  },
  {
    logicalName: 'Badges',
    schema: {
      AttributeDefinitions: [
        { AttributeName: 'email', AttributeType: 'S' },
        { AttributeName: 'sk', AttributeType: 'S' },
        { AttributeName: 'folio', AttributeType: 'S' },
        { AttributeName: 'eventId', AttributeType: 'S' },
        { AttributeName: 'registrationId', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'email', KeyType: 'HASH' },
        { AttributeName: 'sk', KeyType: 'RANGE' },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: 'byFolio',
          KeySchema: [{ AttributeName: 'folio', KeyType: 'HASH' }],
          Projection: { ProjectionType: 'ALL' },
        },
        {
          IndexName: 'byEvent',
          KeySchema: [
            { AttributeName: 'eventId', KeyType: 'HASH' },
            { AttributeName: 'registrationId', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
      BillingMode: 'PAY_PER_REQUEST',
    },
  },
  {
    logicalName: 'AttendeeOverrides',
    schema: {
      AttributeDefinitions: [
        { AttributeName: 'eventId', AttributeType: 'S' },
        { AttributeName: 'registrationId', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'eventId', KeyType: 'HASH' },
        { AttributeName: 'registrationId', KeyType: 'RANGE' },
      ],
      BillingMode: 'PAY_PER_REQUEST',
    },
  },
  {
    // Vincula una insignia (folio) a un usuario reclamante. Sirve como fuente
    // de verdad de "qué insignias son de quién" independiente del email del
    // registro en Odoo. Un usuario puede tener N folios; cada (ownerEmail, folio)
    // es único.
    logicalName: 'BadgeClaims',
    schema: {
      AttributeDefinitions: [
        { AttributeName: 'ownerEmail', AttributeType: 'S' },
        { AttributeName: 'folio', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'ownerEmail', KeyType: 'HASH' },
        { AttributeName: 'folio', KeyType: 'RANGE' },
      ],
      GlobalSecondaryIndexes: [
        {
          // Para prevenir doble reclamo del mismo folio y para admin-tooling.
          IndexName: 'byFolio',
          KeySchema: [{ AttributeName: 'folio', KeyType: 'HASH' }],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
      BillingMode: 'PAY_PER_REQUEST',
    },
  },
  {
    // Jobs de envío masivo en curso. Persistir aquí evita que el estado se
    // pierda si Lambda cambia de container entre el POST /send y los GET /status.
    // TTL de 1 hora: pasados 60min se borra solo aunque no se haya cerrado bien.
    logicalName: 'SendJobs',
    schema: {
      AttributeDefinitions: [{ AttributeName: 'eventId', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'eventId', KeyType: 'HASH' }],
      BillingMode: 'PAY_PER_REQUEST',
    },
    ttl: { AttributeName: 'expiresAt', Enabled: true },
  },
  {
    logicalName: 'AuthTokens',
    schema: {
      AttributeDefinitions: [{ AttributeName: 'token', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'token', KeyType: 'HASH' }],
      BillingMode: 'PAY_PER_REQUEST',
    },
    ttl: { AttributeName: 'expiresAt', Enabled: true },
  },
  {
    logicalName: 'Sessions',
    schema: {
      AttributeDefinitions: [{ AttributeName: 'sessionId', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'sessionId', KeyType: 'HASH' }],
      BillingMode: 'PAY_PER_REQUEST',
    },
    ttl: { AttributeName: 'expiresAt', Enabled: true },
  },
];

export const T = Object.fromEntries(
  TABLES.map((t) => [t.logicalName, { get name() { return tableName(t.logicalName); } }]),
);
