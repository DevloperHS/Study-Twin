// Checks every link the app needs, in order, and says which one fails and how to fix it.
//   npm run doctor            (reads apps/web/.env.local)
//   npm run doctor -- --signin   also makes one anonymous Supabase user and sends its token to the API
// Prints no secrets.
import { existsSync, readFileSync } from "node:fs";

const env = { ...process.env };
for (const f of [".env", ".env.local"])
  if (existsSync(f))
    for (const line of readFileSync(f, "utf8").split("\n")) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && !line.trim().startsWith("#")) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
const SUPA = env.NEXT_PUBLIC_SUPABASE_URL || "https://ewxqfduojkefwbxperjo.supabase.co";
const KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const API = (env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
const signin = process.argv.includes("--signin");
let failed = 0;
const ok = (m) => console.log(`  ok    ${m}`);
const bad = (m, fix) => {
  failed++;
  console.log(`  FAIL  ${m}\n        fix: ${fix}`);
};
const get = async (url, opt = {}) => {
  try {
    const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(8000) });
    let body = null;
    try { body = await r.json(); } catch {}
    return { status: r.status, body };
  } catch (e) {
    return { status: 0, error: String(e.cause?.code || e.message) };
  }
};
const b64 = (s) => JSON.parse(Buffer.from(s.split(".")[0], "base64url").toString());

console.log(`Supabase: ${SUPA}\nAPI:      ${API}  (the app proxies /api/v1 there)\n`);

console.log("1. Anon key");
if (!KEY) bad("NEXT_PUBLIC_SUPABASE_ANON_KEY is empty", "cp .env.example .env.local, paste the anon public key (Supabase → Project settings → API), restart npm run dev");
else ok(`key is set (${KEY.length} characters)`);

console.log("2. Supabase Auth and anonymous sign-in");
if (KEY) {
  const s = await get(`${SUPA}/auth/v1/settings`, { headers: { apikey: KEY } });
  if (s.status === 0) bad(`cannot reach ${SUPA} (${s.error})`, "check internet and NEXT_PUBLIC_SUPABASE_URL");
  else if (s.status === 401 || s.status === 403) bad(`Supabase rejected the anon key (HTTP ${s.status})`, "copy the anon public key of this project again");
  else if (s.status !== 200) bad(`unexpected HTTP ${s.status} from /auth/v1/settings`, "check NEXT_PUBLIC_SUPABASE_URL");
  else {
    ok("Supabase accepts the key");
    if (s.body?.external?.anonymous_users) ok("anonymous sign-ins are on");
    else bad("anonymous sign-ins are OFF", "Supabase → Authentication → Sign In / Providers → turn on \"Allow anonymous sign-ins\"");
  }
}

console.log("3. API");
const h = await get(`${API}/api/v1/health`);
if (h.status === 0) bad(`nothing answers at ${API} (${h.error})`, "start it: cd apps/api && uv run --env-file ../../.env uvicorn app:app --port 8000 (needs Postgres: docker compose up -d, then alembic upgrade head); or set NEXT_PUBLIC_API_URL");
else if (h.status !== 200) bad(`${API}/api/v1/health answered HTTP ${h.status}`, "see the API log");
else ok("API health is ok");

console.log("4. API accepts the Supabase token");
if (!signin) console.log("  skip  run `npm run doctor -- --signin` to test this (it creates one anonymous user)");
else if (KEY && h.status === 200) {
  const r = await get(`${SUPA}/auth/v1/signup`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: "{}" });
  const token = r.body?.access_token;
  if (!token) bad(`anonymous sign-in failed (HTTP ${r.status}: ${r.body?.msg || r.body?.message || r.body?.error_description || r.error || ""})`, "turn on anonymous sign-ins and check the key");
  else {
    const alg = b64(token).alg;
    ok(`signed in anonymously; the token is signed with ${alg}`);
    const c = await get(`${API}/api/v1/consent`, { headers: { Authorization: `Bearer ${token}` } });
    if (c.status === 200) ok("API accepted the token (GET /api/v1/consent → 200)");
    else if (c.status === 401)
      bad(
        `API rejected the token (GET /api/v1/consent → 401, ${c.body?.error?.code || ""})`,
        alg === "HS256"
          ? "set SUPABASE_JWT_SECRET in the repo's .env to this project's JWT secret (Project settings → API → JWT secret) and restart the API"
          : `the project signs tokens with ${alg}, but the API only checks HS256 with SUPABASE_JWT_SECRET. Harsh must add ${alg}/JWKS support to apps/api, or switch the project back to the legacy JWT secret`,
      );
    else bad(`GET /api/v1/consent → ${c.status} ${JSON.stringify(c.body?.error || "")}`, "see the API log");
  }
}

console.log(failed ? `\n${failed} problem(s). Fix the first one, then run this again.` : "\nAll checks passed.");
process.exit(failed ? 1 : 0);
