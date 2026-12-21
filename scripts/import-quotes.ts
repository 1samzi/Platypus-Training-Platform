/**
 * Loads the quote library the daily card draws from (D-050).
 *
 *   pnpm import:quotes --org "Platypus Window Wash"
 *   pnpm import:quotes --org "..." --file ../daily-quotes.csv --yes   (--yes for a hosted project)
 *
 * The file stays outside the repository. Its verses are shown in full, so the translation must be
 * one you may display: the supplied file uses the World English Bible, which is public domain.
 * Any bad row stops the whole import. Running it again adds only new ids.
 */
import { config } from "dotenv";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { readQuotes } from "../src/lib/quotes-csv";

config({ path: ".env.local" });

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const { values } = parseArgs({
    options: { org: { type: "string" }, file: { type: "string", default: "../daily-quotes.csv" }, yes: { type: "boolean", default: false } },
  });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret || !values.org) stop('Usage: pnpm import:quotes --org "Org name" [--file path]  (needs .env.local)');
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1"].includes(host) && !values.yes) stop(`This would import into ${host}. Re-run with --yes to confirm.`);

  const { quotes, problems } = readQuotes(readFileSync(resolve(values.file!), "utf8"));
  if (problems.length) stop(`Nothing imported:\n${problems.slice(0, 20).map((p) => `  ${p}`).join("\n")}`);
  const other = [...new Set(quotes.map((q) => q.translation))].filter((t) => !/^World English Bible\b/.test(t));
  if (other.length) stop(`Nothing imported: confirm you may show these translations in full, then add them to scripts/import-quotes.ts: ${other.join(", ")}`);

  const db = createClient(url, secret, { auth: { persistSession: false } });
  const { data: orgs } = await db.from("organizations").select("id").eq("name", values.org);
  if (orgs?.length !== 1) stop(`Expected exactly one organization named "${values.org}".`);
  const { data, error } = await db.rpc("import_quote_library", {
    p_org: orgs[0]!.id, p_quotes: quotes, p_source: "World English Bible, public domain",
  });
  if (error) stop(`Import failed, nothing was changed: ${error.message}`);
  console.log(`Quote library: ${data.created} added, ${data.skipped} already there.`);
}

main();
