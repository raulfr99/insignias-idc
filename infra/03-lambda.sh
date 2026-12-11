#!/usr/bin/env bash
# Empaqueta y deploya la Lambda. Si no existe la crea con un rol IAM mínimo,
# si ya existe solo sube el código y refresca las env vars.
source "$(dirname "$0")/config.sh"
require_aws

ENV_FILE="$(dirname "$0")/../.env.aws"
[ -f "$ENV_FILE" ] || die ".env.aws no existe."

cd "$(dirname "$0")/.."
BUILD_DIR="infra/.build/lambda"
ZIP_FILE="infra/.build/lambda.zip"

info "Preparando bundle de Lambda en $BUILD_DIR…"
rm -rf "$BUILD_DIR" "$ZIP_FILE"
mkdir -p "$BUILD_DIR"

# Copiamos TODO server/ al bundle y después excluimos lo que no corre en Lambda.
# Así cualquier archivo nuevo (ej. secrets.js) se incluye automáticamente.
cp -r server/* "$BUILD_DIR/" 2>/dev/null
cp -r server/.* "$BUILD_DIR/" 2>/dev/null || true  # dot files si los hubiera (no .git/.storage)
rm -rf "$BUILD_DIR/scripts" "$BUILD_DIR/node_modules" "$BUILD_DIR/.storage" 2>/dev/null
rm -f "$BUILD_DIR/package-lock.json" 2>/dev/null

info "Instalando deps de producción (incluye puppeteer-core + chromium)…"
(cd "$BUILD_DIR" && npm install --omit=dev --production --silent)

# sharp es un binario nativo. npm en Windows instala el binario win-x64 por default,
# que no funciona en Lambda (linux-x64). Lo reinstalamos forzando linux.
info "Forzando binario de sharp para linux-x64 (Lambda runtime)…"
(cd "$BUILD_DIR" && rm -rf node_modules/sharp node_modules/@img 2>/dev/null \
  && npm install --omit=dev --os=linux --cpu=x64 --libc=glibc --include=optional --silent sharp)
ok "sharp para linux-x64 instalado"

info "Zippeando…"
make_zip "$BUILD_DIR" "$ZIP_FILE"
ZIP_SIZE=$(du -h "$ZIP_FILE" | cut -f1)
ok "Bundle listo ($ZIP_SIZE)"

# ---------- Subir ZIP a S3 (necesario cuando pesa > 50 MB) -------------------
LAMBDA_S3_KEY="_lambda-artifacts/lambda-$(date +%Y%m%d-%H%M%S).zip"
info "Subiendo ZIP a s3://$DATA_BUCKET/$LAMBDA_S3_KEY …"
aws s3 cp "$ZIP_FILE" "s3://$DATA_BUCKET/$LAMBDA_S3_KEY" --region "$AWS_REGION" >/dev/null
ok "ZIP en S3"

# ---------- Rol IAM para Lambda ---------------------------------------------
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
ROLE_ARN="arn:aws:iam::${ACCOUNT_ID}:role/${LAMBDA_ROLE}"

ROLE_WAS_CREATED=0
if aws iam get-role --role-name "$LAMBDA_ROLE" >/dev/null 2>&1; then
  ok "Rol IAM $LAMBDA_ROLE ya existe"
else
  info "Creando rol IAM $LAMBDA_ROLE…"
  aws iam create-role \
    --role-name "$LAMBDA_ROLE" \
    --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  ok "Rol IAM $LAMBDA_ROLE creado"
  ROLE_WAS_CREATED=1
fi

# Managed policy para logs (idempotente)
aws iam attach-role-policy --role-name "$LAMBDA_ROLE" \
  --policy-arn "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole" >/dev/null 2>&1 || true

# Política inline (permisos mínimos a DynamoDB, S3 data bucket y Secrets Manager).
# Se pasa JSON inline (sin archivo temporal, portable en Git Bash/Windows).
INLINE_POLICY=$(cat <<EOF
{"Version":"2012-10-17","Statement":[
  {"Effect":"Allow","Action":["dynamodb:Query","dynamodb:GetItem","dynamodb:PutItem","dynamodb:UpdateItem","dynamodb:DeleteItem","dynamodb:Scan","dynamodb:BatchGetItem","dynamodb:BatchWriteItem"],"Resource":"arn:aws:dynamodb:${AWS_REGION}:${ACCOUNT_ID}:table/${TABLE_PREFIX}*"},
  {"Effect":"Allow","Action":["dynamodb:Query"],"Resource":"arn:aws:dynamodb:${AWS_REGION}:${ACCOUNT_ID}:table/${TABLE_PREFIX}*/index/*"},
  {"Effect":"Allow","Action":["s3:PutObject","s3:GetObject","s3:DeleteObject","s3:HeadObject","s3:GetObjectAcl","s3:PutObjectAcl"],"Resource":"arn:aws:s3:::${DATA_BUCKET}/*"},
  {"Effect":"Allow","Action":["s3:ListBucket","s3:GetBucketLocation"],"Resource":"arn:aws:s3:::${DATA_BUCKET}"},
  {"Effect":"Allow","Action":["secretsmanager:GetSecretValue"],"Resource":"arn:aws:secretsmanager:${AWS_REGION}:${ACCOUNT_ID}:secret:${SECRET_NAME}-*"}
]}
EOF
)

info "Aplicando política inline al rol…"
aws iam put-role-policy \
  --role-name "$LAMBDA_ROLE" \
  --policy-name "${PROJECT}-inline" \
  --policy-document "$INLINE_POLICY" >/dev/null
ok "Política inline aplicada"

if [ "$ROLE_WAS_CREATED" = "1" ]; then
  info "Esperando 10s a que IAM propague el rol recién creado…"
  sleep 10
fi

# ---------- Construir el objeto JSON de env vars desde .env.aws -------------
# Excluimos:
#  - las [SECRET] (van en Secrets Manager)
#  - las reservadas de AWS Lambda (las inyecta el runtime automáticamente)
info "Preparando env vars de la Lambda…"
ENV_JSON=$(node -e "
const fs = require('fs');
const d = {};
function cleanValue(v) {
  v = v.replace(/\s+#.*\$/, '');
  v = v.replace(/^[\"']|[\"']\$/g, '');
  return v.trim();
}
for (const line of fs.readFileSync('$ENV_FILE', 'utf8').split(/\r?\n/)) {
  const s = line.trim();
  if (!s || s.startsWith('#') || !s.includes('=')) continue;
  const idx = s.indexOf('=');
  const k = s.slice(0, idx).trim();
  d[k] = cleanValue(s.slice(idx + 1));
}
const SECRETS = ['REACT_APP_ODOO_PASS','SESSION_SECRET','SMTP_USER','SMTP_PASS'];
const RESERVED = [
  'AWS_REGION','AWS_DEFAULT_REGION','AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN','AWS_LAMBDA_FUNCTION_NAME','AWS_LAMBDA_FUNCTION_VERSION',
  'AWS_LAMBDA_FUNCTION_MEMORY_SIZE','AWS_LAMBDA_LOG_GROUP_NAME','AWS_LAMBDA_LOG_STREAM_NAME',
  'AWS_LAMBDA_RUNTIME_API','AWS_EXECUTION_ENV','AWS_XRAY_DAEMON_ADDRESS',
  'LAMBDA_RUNTIME_DIR','LAMBDA_TASK_ROOT','_HANDLER','_X_AMZN_TRACE_ID','TZ',
];
for (const k of [...SECRETS, ...RESERVED]) delete d[k];
d['SECRET_NAME'] = '$SECRET_NAME';
process.stdout.write(JSON.stringify({ Variables: d }));
")

# ---------- Crear o actualizar la Lambda ------------------------------------
if aws lambda get-function --function-name "$LAMBDA_FN" --region "$AWS_REGION" >/dev/null 2>&1; then
  info "Lambda $LAMBDA_FN existe, actualizando código desde S3…"
  aws lambda update-function-code \
    --function-name "$LAMBDA_FN" \
    --s3-bucket "$DATA_BUCKET" \
    --s3-key "$LAMBDA_S3_KEY" \
    --region "$AWS_REGION" >/dev/null
  aws lambda wait function-updated \
    --function-name "$LAMBDA_FN" \
    --region "$AWS_REGION"
  aws lambda update-function-configuration \
    --function-name "$LAMBDA_FN" \
    --timeout 300 \
    --memory-size 2048 \
    --environment "$ENV_JSON" \
    --region "$AWS_REGION" >/dev/null
  ok "Lambda actualizada"
else
  info "Creando Lambda $LAMBDA_FN desde S3…"
  aws lambda create-function \
    --function-name "$LAMBDA_FN" \
    --runtime nodejs20.x \
    --role "$ROLE_ARN" \
    --handler "lambda.handler" \
    --code "S3Bucket=$DATA_BUCKET,S3Key=$LAMBDA_S3_KEY" \
    --timeout 300 \
    --memory-size 2048 \
    --environment "$ENV_JSON" \
    --region "$AWS_REGION" >/dev/null
  ok "Lambda creada"
fi

# ---------- URL directa para pruebas rápidas --------------------------------
if ! aws lambda get-function-url-config --function-name "$LAMBDA_FN" --region "$AWS_REGION" >/dev/null 2>&1; then
  info "Creando Function URL (para pruebas; en prod se usa API Gateway)…"
  aws lambda create-function-url-config \
    --function-name "$LAMBDA_FN" \
    --auth-type NONE \
    --cors "AllowOrigins=https://${APP_DOMAIN},AllowMethods=GET,POST,PUT,DELETE,OPTIONS,AllowCredentials=true,AllowHeaders=Content-Type,X-Requested-With,Authorization" \
    --region "$AWS_REGION" >/dev/null
fi

# El permiso SIEMPRE se re-aplica (es idempotente: si ya existe, catch y seguimos)
info "Asegurando permiso público de invocación en Function URL…"
aws lambda add-permission \
  --function-name "$LAMBDA_FN" \
  --statement-id "FunctionURLAllowPublicAccess" \
  --action lambda:InvokeFunctionUrl \
  --principal "*" \
  --function-url-auth-type NONE \
  --region "$AWS_REGION" >/dev/null 2>&1 \
  && ok "Permiso aplicado" \
  || ok "Permiso ya existía"

LAMBDA_URL=$(aws lambda get-function-url-config \
  --function-name "$LAMBDA_FN" \
  --region "$AWS_REGION" \
  --query 'FunctionUrl' --output text)

echo ""
ok "✓ Lambda deployada"
info "Function URL (prueba): $LAMBDA_URL"
info "Prueba: curl ${LAMBDA_URL}api/health"
echo ""
info "Siguiente paso: ./infra/04-frontend.sh (subir el cliente Vite a S3)"
