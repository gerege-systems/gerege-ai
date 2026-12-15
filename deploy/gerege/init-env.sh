#!/usr/bin/env sh
# Creates .env (from .env.example) and librechat.yaml for gerege.ai, with fresh secrets.
# Run once on the VPS from the repository root: sh deploy/gerege/init-env.sh
# Re-running never overwrites an existing .env or librechat.yaml.
set -eu

DOMAIN="${GEREGE_DOMAIN:-gerege.ai}"

if [ ! -f .env.example ]; then
  echo "Run from the repository root." >&2
  exit 1
fi

hex() { openssl rand -hex "$1"; }

if [ -f .env ]; then
  echo ".env already exists, left unchanged."
else
  cp .env.example .env
  set_key() {
    # Replace "KEY=..." or "# KEY=..." in place; append if the key is absent.
    if grep -qE "^#? ?$1=" .env; then
      sed -i.bak -E "s|^#? ?$1=.*|$1=$2|" .env
    else
      printf '%s=%s\n' "$1" "$2" >> .env
    fi
  }
  set_key DOMAIN_CLIENT "https://$DOMAIN"
  set_key DOMAIN_SERVER "https://$DOMAIN"
  set_key APP_TITLE "\"Gerege AI\""
  set_key CUSTOM_FOOTER "\"Gerege AI · Gerege Systems\""
  set_key HELP_AND_FAQ_URL "https://$DOMAIN"
  set_key NO_INDEX false
  set_key TRUST_PROXY 1
  set_key DEBUG_LOGGING false
  set_key SEARCH true
  set_key CREDS_KEY "$(hex 32)"
  set_key CREDS_IV "$(hex 16)"
  set_key JWT_SECRET "$(hex 32)"
  set_key JWT_REFRESH_SECRET "$(hex 32)"
  set_key MEILI_MASTER_KEY "$(hex 32)"
  set_key RAG_POSTGRES_PASSWORD "$(hex 24)"
  set_key ADMIN_PANEL_SESSION_SECRET "$(hex 32)"
  set_key GEREGE_DOMAIN "$DOMAIN"
  set_key ACME_EMAIL ""
  rm -f .env.bak
  chmod 600 .env
  echo ".env created for https://$DOMAIN"
  echo "Next: put provider keys (OPENAI_API_KEY, ANTHROPIC_API_KEY, GOOGLE_KEY, ...) and ACME_EMAIL in .env."
fi

if [ -f librechat.yaml ]; then
  echo "librechat.yaml already exists, left unchanged."
else
  cp deploy/gerege/librechat.gerege.yaml librechat.yaml
  echo "librechat.yaml created from deploy/gerege/librechat.gerege.yaml"
fi

mkdir -p images uploads logs
# Compose reads variables for ${...} from the compose file's folder.
ln -sf ../../.env deploy/gerege/.env
