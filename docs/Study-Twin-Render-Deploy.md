# Study-Twin: Render Deployment Guide

Ye guide repo owner (`DevloperHS`) ya deploy karne wale ke liye hai.

- Repo: https://github.com/DevloperHS/Study-Twin (private lag raha hai)
- Branch: `main`
- Web: Next.js (`apps/web`)
- API: Python, uv + alembic (`apps/api`)
- Database/Auth: Supabase project `study-material`
- Config: root mein `render.yaml` (push ho chuki hai, commit `7af98ac`)

> **Note:** `render.yaml` code files dekhe bina likhi gayi thi. `env variable names assumptions hain (start command ab `app:app` hai, kyunki API ki file `apps/api/app.py` hai). Step 1 se pehle confirm karein.

## 1. Deploy se pehle check

Repo ke root mein chalayein:

```bash
grep -rn "FastAPI(" apps/api --include=*.py --exclude-dir=.venv
cat apps/web/package.json
ls apps/api/uv.lock uv.lock package-lock.json apps/web/package-lock.json 2>/dev/null
find . -name ".env*example" -not -path "*/node_modules/*"
grep -rhoE "process\.env\.[A-Z0-9_]+" apps/web --include=*.ts --include=*.tsx --exclude-dir=node_modules --exclude-dir=.next | sort -u
grep -rnE "getenv|environ|BaseSettings" apps/api --include=*.py --exclude-dir=.venv
```

- `FastAPI(` jis file mein mile, start command usi ke hisaab se rakhein (`app/main.py` → `app.main:app`, `main.py` → `main:app`).
- Code mein jo env names milein, wahi `render.yaml` aur Render mein use karein.

## 2. Deploy steps

1. https://dashboard.render.com par login karein
2. **New → Blueprint**
3. GitHub connect karke `Study-Twin` repo aur `main` branch chunein
4. Env values bharein (section 3)
5. **Apply**
6. API live hone par uska URL web ke `NEXT_PUBLIC_API_URL` mein daalein
7. Web par **Manual Deploy → Clear build cache & deploy**
8. Supabase → **Authentication → URL Configuration**: Site URL aur Redirect URLs mein web URL add karein
9. API ke CORS allowed origins mein web URL add karein (end mein `/` na ho)

**Warning:** API start hote hi `alembic upgrade head` chalta hai, jo database schema badalta hai. Shared ya production database ho to pehle backup lein aur migrations review karein.

## 3. Environment variables

| Service | Variable | Value kahan se | Secret? |
|---|---|---|---|
| API | `DATABASE_URL` | Supabase → Connect → Session pooler | Haan |
| API | `SUPABASE_URL` | Supabase → Project Settings → API | Nahi |
| API | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API Keys (service_role / secret) | **Haan** |
| Web | `NEXT_PUBLIC_SUPABASE_URL` | Same project URL | Nahi |
| Web | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key | Public |
| Web | `NEXT_PUBLIC_API_URL` | Render API service URL | Nahi |

Rules:
- Value ke aas-paas quotes ya extra space na daalein.
- Service role key kabhi `NEXT_PUBLIC_` variable mein na daalein.
- `.env` file commit na karein.
- `NEXT_PUBLIC_*` build ke waqt code mein jud jate hain. Badalne ke baad web dobara **build** karein.

## 4. Environment problems aur fix

| Error / symptom | Wajah | Fix |
|---|---|---|
| `KeyError` ya settings "Field required" | Env variable missing ya naam galat | Code wala naam Render → Environment mein add karein |
| `Network is unreachable` (database) | Supabase direct connection IPv6 use karta hai | Session pooler connection string use karein |
| `password authentication failed` | Galat password/username, ya special characters | Pooler string dobara copy karein; password ke `@ # %` ko URL-encode karein |
| `Could not parse SQLAlchemy URL` / driver error | URL prefix code ke driver se match nahi | Code ke hisaab se `postgresql://`, `postgresql+psycopg://` ya `postgresql+asyncpg://` |
| Alembic `invalid interpolation syntax` | URL mein `%` | `alembic/env.py` mein URL set karte waqt `%` ko `%%` karein |
| `Could not import module "app.main"` | Start command mein `app.main:app` tha, sahi `app:app` hai (file `apps/api/app.py`) | `render.yaml` mein `uvicorn app:app` rakhein |
| `uv sync --frozen` fail | `uv.lock` missing ya purani | `uv lock` chala kar commit karein; uv workspace ho to Root Directory aur commands adjust karein |
| `uvicorn` ya `alembic` not found | Dependency list mein nahi | `apps/api` mein `uv add uvicorn alembic`, phir commit |
| Python version error | Version mismatch | `apps/api/.python-version` ya `PYTHON_VERSION` env (poora version, jaise `3.12.8`) set karein |
| Node version error | Version mismatch | `NODE_VERSION` env set karein (`package.json` ke `engines` ke hisaab se) |
| `Module not found` (web build) | Dependency ya shared package missing | Monorepo workspace / pnpm / yarn ho to build command usi ke hisaab se badlein |
| Frontend `localhost` ko call kare | `NEXT_PUBLIC_API_URL` galat ya rebuild nahi hua | Value sahi karke dobara build karein |
| CORS error | Web URL allowed nahi | API CORS mein exact web URL add karein |
| Login ke baad `localhost` par redirect | Supabase URL settings | Section 2, step 8 |
| "No open ports detected" | Server `$PORT` par nahi chal raha | `--host 0.0.0.0 --port $PORT` rakhein; web start script mein fixed port hata dein |
| Out of memory | Free instance ki 512 MB limit | Heavy dependencies kam karein ya bada instance lein |
| Pehli request bahut slow | Free service idle hone par so jati hai | Thoda wait karein ya paid instance lein |

## 5. Final check

- [ ] API logs mein migration aur server start bina error ke
- [ ] `<API-URL>/docs` khulta hai (agar FastAPI docs enabled hain)
- [ ] Web page khulta hai
- [ ] Signup / login chalta hai
- [ ] Browser console mein CORS ya `localhost` error nahi

## 6. Collaborator ke liye

Repo access na mile to owner section 2 khud follow kare. Naya code `main` par push karne ke baad Render ka auto-deploy ya **Manual Deploy** check karein.

Error aaye to Render **Logs** ki aakhri 30-40 lines bhejein, secrets hata kar.
