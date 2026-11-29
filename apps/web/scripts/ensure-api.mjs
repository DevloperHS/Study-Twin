// Runs before `npm run dev`: makes sure the Study Twin API is up, so the app never shows "The API is not answering".
// If http://localhost:8000/api/v1/health already says ok, it does nothing. Otherwise it:
//   1. starts the database (docker compose up -d, in the repo root),
//   2. applies migrations (alembic upgrade head),
//   3. starts the API in the background (logs in /tmp/studytwin-api.log), and waits until it answers.
// It never stops `npm run dev` from starting: on any problem it prints what to do and carries on.
// Skip it with STUDYTWIN_NO_API=1 (for example when the API runs somewhere else via NEXT_PUBLIC_API_URL).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const api = join(root, "apps", "api");
const LOG = "/tmp/studytwin-api.log";
const HEALTH = "http://localhost:8000/api/v1/health";
const say = (m) => console.log(`[api] ${m}`);

async function healthy() {
  try {
    const r = await fetch(HEALTH, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

function uvPath() {
  for (const c of ["uv", join(homedir(), ".local", "bin", "uv"), join(homedir(), ".cargo", "bin", "uv")]) {
    if (spawnSync(c, ["--version"], { stdio: "ignore" }).status === 0) return c;
  }
  return null;
}

async function main() {
  if (process.env.STUDYTWIN_NO_API === "1" || (process.env.NEXT_PUBLIC_API_URL && !process.env.NEXT_PUBLIC_API_URL.includes("localhost"))) return;
  if (await healthy()) return say("already running on port 8000");
  if (!existsSync(join(api, "app.py")) || !existsSync(join(root, ".env"))) {
    return say("not started: apps/api or the repo's .env is missing (copy .env.example to .env)");
  }
  const uv = uvPath();
  if (!uv) return say("not started: uv is not installed. Install it with: curl -LsSf https://astral.sh/uv/install.sh | sh");

  say("starting the database…");
  const db = spawnSync("docker", ["compose", "up", "-d", "--wait"], { cwd: root, stdio: "ignore" });
  if (db.status !== 0) say("could not start the database with docker compose (is Docker running?). Trying the API anyway.");

  say("applying database migrations…");
  const mig = spawnSync(uv, ["run", "--env-file", "../../.env", "alembic", "upgrade", "head"], { cwd: api, encoding: "utf8" });
  if (mig.status !== 0) say(`migrations failed: ${(mig.stderr || "").trim().split("\n").slice(-2).join(" ")}`);

  say(`starting the API (log: ${LOG})…`);
  const out = openSync(LOG, "a");
  const child = spawn(uv, ["run", "--env-file", "../../.env", "uvicorn", "app:app", "--port", "8000"], {
    cwd: api,
    detached: true, // keeps running after `npm run dev` stops, and survives a closed terminal
    stdio: ["ignore", out, out],
  });
  child.unref();

  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await healthy()) return say("running on port 8000");
  }
  say(`did not answer within 20 s. See the last lines of ${LOG}: tail -30 ${LOG}`);
}

main().catch((e) => say(`skipped: ${e?.message || e}`));
