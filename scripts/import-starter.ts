/**
 * Optional starter template: imports the supplied modules as DRAFT courses plus draft
 * "Sales onboarding" and "Technician onboarding" paths, and resources.json (books, video
 * candidates and the seven-day daily rotation) as DRAFT library items and daily cards.
 * Admins review, confirm rights, edit and publish them.
 * Re-running is safe: existing module codes are skipped and admin edits are never overwritten.
 *
 *   pnpm import:starter --org "Platypus Window Wash"
 *   pnpm import:starter --org "..." --modules ../modules.json --keys ../server-only-keys.json --resources ../resources.json
 *
 * Runs server-side with the secret key. The answer-key file stays outside the repository and is
 * only ever sent to the database. Any invalid row aborts the whole import (one transaction).
 */
import { config } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

type Module = { id: string; audience: string; order: number; title: string; options: string[]; [k: string]: unknown };
type Key = { correct_index: number; feedback?: string };

async function main() {
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      modules: { type: "string", default: "../modules.json" },
      keys: { type: "string", default: "../server-only-keys.json" },
      resources: { type: "string", default: "../resources.json" },
      yes: { type: "boolean", default: false },
    },
  });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret || !values.org) {
    console.error('Usage: pnpm import:starter --org "Org name" [--modules path] [--keys path]  (needs .env.local)');
    process.exit(1);
  }
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1"].includes(host) && !values.yes) {
    console.error(`This would import into ${host}. Re-run with --yes to confirm.`);
    process.exit(1);
  }

  const modules = JSON.parse(readFileSync(resolve(values.modules!), "utf8")) as Module[];
  const keys = JSON.parse(readFileSync(resolve(values.keys!), "utf8")) as Record<string, Key>;
  const missing = modules.filter((m) => !keys[m.id]).map((m) => m.id);
  if (missing.length) {
    console.error(`Answer keys missing for: ${missing.join(", ")}. Nothing imported.`);
    process.exit(1);
  }
  const payload = modules.map((m) => ({ ...m, correct_index: keys[m.id]!.correct_index, explanation: keys[m.id]!.feedback ?? "" }));

  const db = createClient(url, secret, { auth: { persistSession: false } });
  const { data: orgs } = await db.from("organizations").select("id").eq("name", values.org);
  if (orgs?.length !== 1) {
    console.error(`Expected exactly one organization named "${values.org}".`);
    process.exit(1);
  }
  const { data, error } = await db.rpc("import_starter_template", { p_org: orgs[0]!.id, p_modules: payload });
  if (error) {
    console.error(`Import failed, nothing was changed: ${error.message}`);
    process.exit(1);
  }
  console.log(`Starter template: ${data.courses_created} draft courses created, ${data.courses_skipped} already present, ${data.paths_created} draft paths created.`);

  const resourcesPath = resolve(values.resources!);
  if (existsSync(resourcesPath)) {
    const resources = JSON.parse(readFileSync(resourcesPath, "utf8"));
    const res = await db.rpc("import_starter_resources", { p_org: orgs[0]!.id, p_resources: resources });
    if (res.error) {
      console.error(`Library import failed, nothing in the library was changed: ${res.error.message}`);
      process.exit(1);
    }
    console.log(`Library and daily cards: ${res.data.created} draft items created.`);
  } else {
    console.log(`No ${values.resources} found; library import skipped.`);
  }
  console.log("Review and publish them under Courses, Paths, Library and Daily cards.");
}

main();
