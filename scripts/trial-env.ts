/**
 * Writes the settings for the online trial (docs/TRIAL.md) from its Supabase project.
 *
 *   pnpm trial:env --project <project ref> --url https://<name>.netlify.app
 *
 * .env.trial        what the site needs; import it into Netlify
 * .env.trial-login  the password for the made-up people; stays on this computer
 * Both are ignored by git. Keys are never printed. Run `supabase login` first.
 */
import { execFileSync } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const { values } = parseArgs({ options: { project: { type: "string" }, url: { type: "string" } } });
if (!/^[a-z]{20}$/.test(values.project ?? "") || !/^https:\/\/[a-z0-9.-]+$/.test(values.url ?? "")) {
  stop("Usage: pnpm trial:env --project <20-letter project ref> --url https://<name>.netlify.app");
}

const require = createRequire(import.meta.url);
const pkg = require("supabase/package.json") as { bin: string | Record<string, string> };
const cli = join(dirname(require.resolve("supabase/package.json")), typeof pkg.bin === "string" ? pkg.bin : pkg.bin.supabase!);
let raw: string;
try {
  raw = execFileSync(process.execPath, [cli, "projects", "api-keys", `--remote=${values.project}`, "--reveal", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
} catch {
  stop("Could not read the project's keys. Check the project ref, and that you have run: pnpm exec supabase login");
}
const found = JSON.stringify(JSON.parse(raw.slice(raw.search(/[[{]/))));
const publishable = found.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0];
const secret = found.match(/sb_secret_[A-Za-z0-9_-]+/)?.[0];
if (!publishable || !secret) stop("The project has no publishable and secret key yet. Create them in Supabase under Settings → API Keys.");

// Keep the job secret and the login password when run again.
const old = (file: string, key: string) => (existsSync(file) ? readFileSync(file, "utf8").match(new RegExp(`^${key}=(.+)$`, "m"))?.[1] : undefined);
const letters = "abcdefghjkmnpqrstuvwxyz";
const word = () => Array.from({ length: 5 }, () => letters[randomInt(letters.length)]).join("");
const env = {
  NEXT_PUBLIC_SUPABASE_URL: `https://${values.project}.supabase.co`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
  SUPABASE_SECRET_KEY: secret,
  APP_URL: values.url,
  CRON_SECRET: old(".env.trial", "CRON_SECRET") ?? randomBytes(32).toString("hex"),
};
writeFileSync(".env.trial", Object.entries(env).map(([k, v]) => `${k}=${v}\n`).join(""), { mode: 0o600 });
writeFileSync(".env.trial-login", `DEMO_PASSWORD=${old(".env.trial-login", "DEMO_PASSWORD") ?? `${word()}-${word()}-${word()}-${randomInt(10, 100)}`}\n`, { mode: 0o600 });
console.log("Wrote .env.trial (for Netlify) and .env.trial-login (the demo people's password).");
