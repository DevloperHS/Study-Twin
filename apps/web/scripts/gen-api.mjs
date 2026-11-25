// Dumps openapi.json from the real FastAPI app, then runs openapi-typescript.
// Usage: npm run gen:api   (needs uv and the API dependencies)
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");
const api = join(web, "..", "api");
const spec = join(web, "openapi.json");

execFileSync(
  "uv",
  [
    "run",
    "--frozen",
    "python",
    "-c",
    `import json,sys; from app import app; open(sys.argv[1],"w",encoding="utf-8").write(json.dumps(app.openapi(), indent=1))`,
    spec,
  ],
  { cwd: api, stdio: "inherit" },
);
execFileSync(process.execPath, [join(web, "node_modules", "openapi-typescript", "bin", "cli.js"), spec, "-o", join(web, "src", "lib", "api", "schema.d.ts")], {
  cwd: web,
  stdio: "inherit",
});
console.log("API types written to src/lib/api/schema.d.ts");
