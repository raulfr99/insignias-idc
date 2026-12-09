#!/usr/bin/env bash
# Crea la infra base: buckets S3, tablas DynamoDB, secreto en Secrets Manager.
# Idempotente: si ya existen las cosas, no truena.
source "$(dirname "$0")/config.sh"
require_aws

ENV_FILE="$(dirname "$0")/../.env.aws"
[ -f "$ENV_FILE" ] || die ".env.aws no existe. Copia .env.aws.example y llénalo."

# ---------- 1. S3 buckets ---------------------------------------------------
info "Creando bucket web: $WEB_BUCKET"
if aws s3api head-bucket --bucket "$WEB_BUCKET" 2>/dev/null; then
  ok "$WEB_BUCKET ya existe"
else
  aws s3api create-bucket \
    --bucket "$WEB_BUCKET" \
    --region "$AWS_REGION" \
    --create-bucket-configuration "LocationConstraint=$AWS_REGION" >/dev/null
  # Bloquear acceso público directo; CloudFront entregará el contenido.
  aws s3api put-public-access-block --bucket "$WEB_BUCKET" \
    --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true" >/dev/null
  aws s3api put-bucket-versioning --bucket "$WEB_BUCKET" \
    --versioning-configuration "Status=Enabled" >/dev/null
  ok "$WEB_BUCKET creado"
fi

info "Creando bucket data: $DATA_BUCKET"
if aws s3api head-bucket --bucket "$DATA_BUCKET" 2>/dev/null; then
  ok "$DATA_BUCKET ya existe"
else
  aws s3api create-bucket \
    --bucket "$DATA_BUCKET" \
    --region "$AWS_REGION" \
    --create-bucket-configuration "LocationConstraint=$AWS_REGION" >/dev/null
  aws s3api put-public-access-block --bucket "$DATA_BUCKET" \
    --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true" >/dev/null
  aws s3api put-bucket-versioning --bucket "$DATA_BUCKET" \
    --versioning-configuration "Status=Enabled" >/dev/null
  # CORS para que el frontend pueda hacer GET directo si hace falta
  aws s3api put-bucket-cors --bucket "$DATA_BUCKET" --cors-configuration "{
    \"CORSRules\":[{\"AllowedOrigins\":[\"https://$APP_DOMAIN\"],\"AllowedMethods\":[\"GET\",\"HEAD\"],\"AllowedHeaders\":[\"*\"],\"MaxAgeSeconds\":3600}]
  }" >/dev/null
  ok "$DATA_BUCKET creado"
fi

# ---------- 2. DynamoDB tables ----------------------------------------------
info "Creando tablas DynamoDB (prefijo $TABLE_PREFIX)…"
cd "$(dirname "$0")/.."
# El script create-tables.js es idempotente y lee TABLE_PREFIX del entorno.
# Lo invocamos con las vars de AWS, no el endpoint local.
AWS_REGION="$AWS_REGION" \
  TABLE_PREFIX="$TABLE_PREFIX" \
  DYNAMODB_ENDPOINT="" \
  node server/scripts/create-tables.js
ok "Tablas DynamoDB creadas/verificadas"

# Activar PITR (Point-in-Time Recovery) en las tablas con datos críticos
info "Activando PITR en tablas críticas…"
for t in Users BadgeClaims Badges EventTemplates AttendeeOverrides; do
  TABLE_NAME="${TABLE_PREFIX}${t}"
  aws dynamodb update-continuous-backups \
    --table-name "$TABLE_NAME" \
    --region "$AWS_REGION" \
    --point-in-time-recovery-specification "PointInTimeRecoveryEnabled=true" >/dev/null 2>&1 || true
done
ok "PITR activado (si la tabla lo soporta)"

# ---------- 3. Secrets Manager ----------------------------------------------
info "Preparando secreto en Secrets Manager: $SECRET_NAME"

# Convertimos .env.aws en JSON solo con las vars sensibles.
# Importante: limpiamos comentarios inline (' # ...') para que no se guarden como
# parte del valor en Secrets Manager.
SECRET_JSON=$(node -e "
const fs = require('fs');
const d = {};
function cleanValue(v) {
  // Quita comentario inline tipo 'valor  # comentario'
  v = v.replace(/\s+#.*\$/, '');
  // Quita comillas si las hubiera
  v = v.replace(/^[\"']|[\"']\$/g, '');
  return v.trim();
}
for (const line of fs.readFileSync('$ENV_FILE', 'utf8').split(/\r?\n/)) {
  const s = line.trim();
  if (!s || s.startsWith('#') || !s.includes('=')) continue;
  const idx = s.indexOf('=');
  d[s.slice(0, idx).trim()] = cleanValue(s.slice(idx + 1));
}
const KEYS = ['REACT_APP_ODOO_PASS','SESSION_SECRET','SMTP_USER','SMTP_PASS'];
const out = {};
for (const k of KEYS) out[k] = d[k] || '';
process.stdout.write(JSON.stringify(out));
")

if aws secretsmanager describe-secret --secret-id "$SECRET_NAME" --region "$AWS_REGION" >/dev/null 2>&1; then
  info "Secreto ya existe, actualizando valor…"
  aws secretsmanager put-secret-value \
    --secret-id "$SECRET_NAME" \
    --secret-string "$SECRET_JSON" \
    --region "$AWS_REGION" >/dev/null
  ok "Secreto actualizado"
else
  aws secretsmanager create-secret \
    --name "$SECRET_NAME" \
    --description "Credenciales para la Lambda de insignias IDC" \
    --secret-string "$SECRET_JSON" \
    --region "$AWS_REGION" >/dev/null
  ok "Secreto creado"
fi

echo ""
ok "✓ Infra base lista. Siguiente paso: ./infra/03-lambda.sh"
