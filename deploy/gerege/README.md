# Gerege AI — gerege.ai дээр байршуулах

Gerege AI нь [LibreChat](https://github.com/LibreChat-AI/LibreChat)-ийн fork бөгөөд
монгол хэлний орчуулга (`client/src/locales/mn`) нэмж, анхдагч хэлийг монгол болгосон.

## Бүрэлдэхүүн

| Сервис | Үүрэг |
|---|---|
| `api` | Gerege AI (сервер + монгол хэлтэй вэб клиент), `ghcr.io/gerege-systems/gerege-ai` |
| `caddy` | HTTPS (Let's Encrypt автоматаар), `gerege.ai` → `api:3080`, `www` → redirect |
| `mongodb` | Хэрэглэгч, харилцан яриа |
| `meilisearch` | Харилцан яриа хайх |
| `vectordb` + `rag_api` | Файлтай ажиллах (RAG, pgvector) |

## 1. DNS

| Төрөл | Нэр | Утга |
|---|---|---|
| A | `gerege.ai` | VPS-ийн IPv4 |
| A | `www.gerege.ai` | VPS-ийн IPv4 |
| AAAA | (байвал) | VPS-ийн IPv6 |

80 ба 443 портууд нээлттэй байх ёстой (Let's Encrypt сертификат авахад).

## 2. VPS (Ubuntu 24.04, 4 vCPU / 8 GB RAM-аас дээш зөвлөмж)

```sh
curl -fsSL https://get.docker.com | sh
git clone https://github.com/gerege-systems/gerege-ai.git /opt/gerege-ai
cd /opt/gerege-ai
sh deploy/gerege/init-env.sh          # .env (нууц түлхүүрүүд) ба librechat.yaml үүсгэнэ
nano .env                             # OPENAI_API_KEY / ANTHROPIC_API_KEY / GOOGLE_KEY ...
docker compose -f deploy/gerege/compose.yml pull
docker compose -f deploy/gerege/compose.yml up -d
```

Image GHCR дээр хараахан байхгүй бол VPS дээрээ build хийнэ (8 GB+ RAM хэрэгтэй):

```sh
docker compose -f deploy/gerege/compose.yml up -d --build
```

## 3. Шинэчлэх

```sh
cd /opt/gerege-ai && git pull
docker compose -f deploy/gerege/compose.yml pull api
docker compose -f deploy/gerege/compose.yml up -d
```

## 4. Upstream-тэй синк хийх (хөгжүүлэгчийн машин дээр)

```sh
git fetch upstream
git merge upstream/main     # зөрчил гарвал mn орчуулга, brand өөрчлөлтүүдээ хадгална
git push origin main        # GitHub Actions шинэ image build хийнэ
```

Upstream шинэ англи мөр нэмбэл монгол орчуулга байхгүй мөр англиар харагдана (i18next fallback).
Дутуу түлхүүрүүдийг шалгах:

```sh
python3 -c "import json;e=json.load(open('client/src/locales/en/translation.json'));m=json.load(open('client/src/locales/mn/translation.json'));print(sorted(set(e)-set(m)))"
```

## Нэвтрэлт: TokenHub

Gerege AI-д зөвхөн TokenHub (`https://sso.tokenhub.mn`, OIDC) бүртгэлээр нэвтэрнэ. Имэйл/нууц үгийн
нэвтрэлт, бүртгэл хаалттай; нэвтрэх хуудас шууд TokenHub руу шилжинэ (`OPENID_AUTO_REDIRECT=true`).

1. TokenHub ажилтны консол → Connected apps (эсвэл серверт
   `gateway oauth-client add "Gerege AI" https://gerege.ai/oauth/openid/callback`).
2. Гарсан `client_id`, `client_secret`-ийг `.env`-ийн `OPENID_CLIENT_ID`, `OPENID_CLIENT_SECRET`-д бичнэ.
3. `docker compose -f deploy/gerege/compose.yml up -d api`

**Загвар, түлхүүр.** Нэвтрэх үед `tokenhub:key` scope-оор TokenHub хэрэглэгчид шинэ API түлхүүр
(нэр нь "Gerege AI") үүсгэж, Gerege AI түүнийг TokenHub endpoint-ийн хэрэглэгчийн түлхүүр болгож
хадгална (`OPENID_PROVIDER_KEY_ENDPOINT=TokenHub`). Хэрэглээ хэрэглэгчийн TokenHub түрийвчнээс
төлөгдөнө. Дахин нэвтрэх бүрт шинэ түлхүүр үүсч, Gerege AI хамгийн сүүлийнхийг хэрэглэнэ; хуучныг
нь TokenHub консолоос устгаж болно. Зөвхөн TokenHub endpoint болон агентууд харагдана (`ENDPOINTS=custom,agents`).

Имэйлгүй (e-ID) хэрэглэгчийн имэйлийг `<username>@users.tokenhub.mn` гэж хадгална
(`OPENID_EMAIL_FALLBACK_DOMAIN`). Нэвтрэх хуудсыг тойрох шаардлагатай бол `/login?redirect=false`.

## Брэнд

- Нэр: `.env` дахь `APP_TITLE="Gerege AI"`, `client/index.html`, PWA manifest (`client/vite.config.ts`).
- Лого: `./images/` руу хуулаад `librechat.yaml` → `interface.logo` хэсгийг идэвхжүүлнэ.
- Анхдагч хэл: монгол (`client/src/locales/i18n.ts`, `client/src/store/language.ts`, `client/index.html`).
  Хэрэглэгч Тохиргоо → Ерөнхий → Хэл хэсгээс өөрчилж болно.
