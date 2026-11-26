import { execFileSync } from "node:child_process";
import path from "node:path";

// Drops the throwaway database the visuals harness created.
export default async function globalTeardown() {
  if (process.env.E2E_REUSE) return;
  try {
    execFileSync("uv", ["run", "--frozen", "python", path.resolve(__dirname, "../harness/drop_visuals_db.py")], {
      cwd: path.resolve(__dirname, "../../../../apps/api"),
      stdio: "inherit",
    });
  } catch (e) {
    console.error("could not drop the visuals e2e database", e);
  }
}
