#!/usr/bin/env bash
# Verifica que tengas todo lo necesario para deployar.
# No crea nada en AWS; solo chequea.
source "$(dirname "$0")/config.sh"

info "Verificando herramientas locales…"
require_cmd aws
require_cmd node
require_cmd npm
require_cmd curl

# zip opcional: hay fallbacks a powershell y tar
if command -v zip >/dev/null 2>&1; then
  ok "zip disponible"
elif command -v powershell.exe >/dev/null 2>&1; then
  ok "zip no instalado, usaré PowerShell Compress-Archive"
elif command -v tar >/dev/null 2>&1; then
  ok "zip no instalado, usaré tar"
else
  die "No encontré zip, powershell ni tar. Instala alguno."
fi

info "Verificando credenciales AWS…"
require_aws

info "Verificando .env.aws…"
ENV_FILE="$(dirname "$0")/../.env.aws"
if [ ! -f "$ENV_FILE" ]; then
  warn ".env.aws NO existe en la raíz del proyecto."
  warn "Cópialo desde el template:  cp .env.aws.example .env.aws"
  warn "y llena los valores marcados [SECRET]."
  exit 1
fi
ok ".env.aws encontrado"

info "Verificando versión de Node…"
NODE_MAJOR=$(node --version | sed 's/v\([0-9]*\).*/\1/')
if [ "$NODE_MAJOR" -lt 18 ]; then
  die "Necesitas Node 18+ (tienes $(node --version)). Recomendado: Node 20."
fi
ok "Node $(node --version)"

info "Verificando SES (que soporteidc@idconline.mx esté verificado)…"
SES_STATUS=$(aws ses get-identity-verification-attributes \
  --identities "soporteidc@idconline.mx" \
  --region "$AWS_REGION" \
  --query "VerificationAttributes.\"soporteidc@idconline.mx\".VerificationStatus" \
  --output text 2>/dev/null || echo "NONE")

if [ "$SES_STATUS" = "Success" ]; then
  ok "SES verificado para soporteidc@idconline.mx"
else
  # Prueba con el dominio
  DOM_STATUS=$(aws ses get-identity-verification-attributes \
    --identities "idconline.mx" \
    --region "$AWS_REGION" \
    --query "VerificationAttributes.\"idconline.mx\".VerificationStatus" \
    --output text 2>/dev/null || echo "NONE")
  if [ "$DOM_STATUS" = "Success" ]; then
    ok "SES verificado para el dominio idconline.mx"
  else
    warn "SES no muestra soporteidc@idconline.mx como verificado en $AWS_REGION."
    warn "Puede ser OK si verificaste por SMTP directo. Continúa, pero verifica envío al final."
  fi
fi

echo ""
ok "✓ Listo para deployar. Siguiente paso: ./infra/02-infra.sh"
