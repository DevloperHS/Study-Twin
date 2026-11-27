// Runs `next <args>` with the repo's root .env already loaded.
// There is one env file for the whole repo (the root .env). Next.js only looks inside apps/web, and NEXT_PUBLIC_* values
// must be in the environment before Next starts to reach the browser bundle, so they are loaded here first.
// Variables that are already set (for example by CI) win over the file.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const args = process.argv.slice(2);
loadEnvConfig(root, args[0] === "dev");

const next = require.resolve("next/dist/bin/next");
spawn(process.execPath, [next, ...args], { stdio: "inherit", env: process.env }).on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
