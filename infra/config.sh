#!/usr/bin/env bash
# Variables compartidas entre scripts. Ajusta aquí los nombres si quieres otros.
# Se carga con: source infra/config.sh
set -euo pipefail

export AWS_REGION="${AWS_REGION:-us-west-2}"
export CERT_REGION="us-east-1"   # CloudFront SOLO acepta certs de us-east-1
export PROJECT="idc-insignias"
export APP_DOMAIN="insignias.idconline.mx"

# Buckets S3
export WEB_BUCKET="${PROJECT}-web"           # contenido estático de Vite
export DATA_BUCKET="${PROJECT}-data"         # PDFs, insignias de plantillas

# DynamoDB
export TABLE_PREFIX="prod_"

# Lambda + API Gateway
export LAMBDA_FN="${PROJECT}-api"
export LAMBDA_ROLE="${PROJECT}-lambda-role"
export API_NAME="${PROJECT}-http-api"

# Secrets Manager
export SECRET_NAME="${PROJECT}/prod"

# Colores para los prints
export C_OK="\033[0;32m"
export C_WARN="\033[1;33m"
export C_ERR="\033[0;31m"
export C_INFO="\033[0;36m"
export C_NC="\033[0m"

info()  { printf "${C_INFO}[info]${C_NC} %s\n" "$*"; }
ok()    { printf "${C_OK}[ok]${C_NC}   %s\n" "$*"; }
warn()  { printf "${C_WARN}[warn]${C_NC} %s\n" "$*"; }
die()   { printf "${C_ERR}[err]${C_NC}  %s\n" "$*" >&2; exit 1; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Falta el comando '$1'. Instálalo antes de seguir."
}

require_aws() {
  require_cmd aws
  aws sts get-caller-identity >/dev/null 2>&1 || die "AWS CLI no configurado. Corre 'aws configure' primero."
  ok "AWS CLI OK ($(aws sts get-caller-identity --query 'Arn' --output text))"
}

# Crea un ZIP cross-platform. Prefiere `zip`, cae a `powershell Compress-Archive`
# (Windows) o `tar -a -c -f` (Win10+ / Linux).
#   make_zip <carpeta_origen> <ruta_destino.zip>
make_zip() {
  local src="$1"
  local dest="$2"
  [ -d "$src" ] || die "make_zip: carpeta origen no existe: $src"
  mkdir -p "$(dirname "$dest")"
  rm -f "$dest"

  if command -v zip >/dev/null 2>&1; then
    (cd "$src" && zip -r9 "$dest" . -x "*.log" "*.md" >/dev/null)
  elif command -v powershell.exe >/dev/null 2>&1; then
    # Git Bash en Windows: convertimos rutas a formato Windows con cygpath
    local win_src win_dest
    win_src=$(cygpath -w "$src" 2>/dev/null || echo "$src")
    win_dest=$(cygpath -w "$dest" 2>/dev/null || echo "$dest")
    powershell.exe -NoProfile -Command \
      "Compress-Archive -Path '${win_src}\*' -DestinationPath '${win_dest}' -Force" >/dev/null
  elif command -v tar >/dev/null 2>&1; then
    # tar con -a infiere el formato por la extensión (.zip)
    (cd "$src" && tar -a -c -f "$dest" .)
  else
    die "No encontré zip/powershell/tar. Instala uno de ellos."
  fi
  [ -f "$dest" ] || die "make_zip: no se generó $dest"
}
