/**
 * Copies every stored file (lesson materials and sign-off photos) from the private bucket to a
 * local folder, for backups. Read-only: nothing in Supabase changes. Pair it with a database
 * dump (docs/DEPLOY.md, "Backups"); file records point to these objects by path.
 *
 *   pnpm backup:files --out ../backups/2027-01-15/files
 *
 * The copies are private training material and learner photos: keep them somewhere access is
 * restricted, never in this repository (backups/ is git-ignored) or a shared drive.
 */
import { config } from "dotenv";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });
const BUCKET = "academy-files";

async function main() {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret || !values.out) {
    console.error("Usage: pnpm backup:files --out <folder>  (needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY)");
    process.exit(1);
  }
  const out = resolve(values.out);
  const db = createClient(url, secret, { auth: { persistSession: false } });

  // Objects are stored as <organization id>/<file id>.<ext>.
  const { data: folders, error } = await db.storage.from(BUCKET).list("", { limit: 1000 });
  if (error) throw error;
  let count = 0;
  for (const folder of folders ?? []) {
    for (let offset = 0; ; offset += 1000) {
      const { data: objects, error: listErr } = await db.storage.from(BUCKET).list(folder.name, { limit: 1000, offset });
      if (listErr) throw listErr;
      for (const o of objects ?? []) {
        const path = `${folder.name}/${o.name}`;
        const { data: blob, error: dlErr } = await db.storage.from(BUCKET).download(path);
        if (dlErr || !blob) throw dlErr ?? new Error(`Could not download ${path}`);
        const target = join(out, path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, Buffer.from(await blob.arrayBuffer()));
        count++;
      }
      if (!objects || objects.length < 1000) break;
    }
  }
  console.log(`Copied ${count} file(s) to ${out}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
