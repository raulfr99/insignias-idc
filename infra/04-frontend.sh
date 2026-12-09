#!/usr/bin/env bash
# Build de Vite + sync a S3. Si existe CloudFront, invalida la cache.
source "$(dirname "$0")/config.sh"
require_aws

cd "$(dirname "$0")/.."

info "Building frontend (vite build)…"
(cd client && npm run build)
ok "Build listo en client/dist/"

info "Subiendo a s3://$WEB_BUCKET …"
# Los assets con hash (js/css con fingerprint) se cachean fuerte (1 año).
# El index.html NO se cachea para que CloudFront siempre lo re-sirva fresco.
aws s3 sync client/dist/ "s3://$WEB_BUCKET/" \
  --exclude "index.html" \
  --cache-control "public, max-age=31536000, immutable" \
  --delete \
  --region "$AWS_REGION" >/dev/null

aws s3 cp client/dist/index.html "s3://$WEB_BUCKET/index.html" \
  --cache-control "public, max-age=0, must-revalidate" \
  --content-type "text/html; charset=utf-8" \
  --region "$AWS_REGION" >/dev/null

ok "Frontend subido"

# Si existe una distribución de CloudFront, invalidamos la cache
CF_ID=$(aws cloudfront list-distributions \
  --query "DistributionList.Items[?contains(Aliases.Items, \`${APP_DOMAIN}\`)].Id" \
  --output text 2>/dev/null || true)

if [ -n "$CF_ID" ] && [ "$CF_ID" != "None" ]; then
  info "Invalidando cache de CloudFront ($CF_ID)…"
  aws cloudfront create-invalidation \
    --distribution-id "$CF_ID" \
    --paths "/*" >/dev/null
  ok "Invalidación disparada"
else
  warn "Aún no existe distribución de CloudFront para $APP_DOMAIN."
  warn "Crea una siguiendo infra/README.md (sección CloudFront)."
fi

echo ""
ok "✓ Frontend deployado"
