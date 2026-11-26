import { execFileSync } from "node:child_process";
import path from "node:path";

// Drops the throwaway database the harness created.
export default async function globalTeardown() {
  const api = path.resolve(__dirname, "../../apps/api");
  try {
    execFileSync("uv", ["run", "--frozen", "python", path.resolve(__dirname, "harness/drop_db.py")], { cwd: api, stdio: "inherit" });
  } catch (e) {
    console.error("could not drop the e2e database", e);
  }
}
