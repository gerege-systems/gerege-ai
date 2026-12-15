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
  # One api replica, no Redis: lets schedules and event runs start.
  set_key SCHEDULES_SINGLE_PROCESS true
  # Sign-in: TokenHub (sso.tokenhub.mn) only. Client ID/secret come from the TokenHub staff
  # console (Connected apps) with redirect URI https://$DOMAIN/oauth/openid/callback.
  set_key ALLOW_EMAIL_LOGIN false
  set_key ALLOW_REGISTRATION false
  set_key ALLOW_SOCIAL_LOGIN true
  set_key ALLOW_SOCIAL_REGISTRATION true
  set_key ALLOW_PASSWORD_RESET false
  set_key OPENID_ISSUER https://sso.tokenhub.mn
  set_key OPENID_CLIENT_ID ""
  set_key OPENID_CLIENT_SECRET ""
  set_key OPENID_SESSION_SECRET "$(hex 32)"
  set_key OPENID_SCOPE "\"openid profile email tokenhub:key\""
  set_key OPENID_CALLBACK_URL /oauth/openid/callback
  set_key OPENID_USE_PKCE true
  set_key OPENID_BUTTON_LABEL "\"TokenHub-ээр нэвтрэх\""
  set_key OPENID_IMAGE_URL https://tokenhub.mn/favicon.svg
  set_key OPENID_AUTO_REDIRECT true
  set_key OPENID_EMAIL_FALLBACK_DOMAIN users.tokenhub.mn
  # Store the key TokenHub creates at sign-in as the user's key for the TokenHub endpoint, and
  # offer only that endpoint (and agents built on it).
  set_key OPENID_PROVIDER_KEY_ENDPOINT TokenHub
  set_key ENDPOINTS custom,agents
  rm -f .env.bak
  chmod 600 .env
  echo ".env created for https://$DOMAIN"
  echo "Next: set OPENID_CLIENT_ID / OPENID_CLIENT_SECRET (TokenHub) and provider keys in .env."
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
