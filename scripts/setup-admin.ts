/**
 * First-admin setup. Creates the organization (if needed) and a single-use admin
 * invitation, then prints the invite link. No passwords are handled here.
 *
 *   pnpm setup:admin --org "Platypus Window Wash" --email owner@example.com --name "Owner Name"
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and APP_URL from .env.local.
 */
import { config } from "dotenv";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { generateInviteToken, hashInviteToken } from "../src/lib/invite-token";

config({ path: ".env.local" });

const { values } = parseArgs({
  options: { org: { type: "string" }, email: { type: "string" }, name: { type: "string" } },
});

async function main() {
  const { org, email, name } = values;
  if (!org || !email || !name) {
    console.error('Usage: pnpm setup:admin --org "Org name" --email person@example.com --name "Full Name"');
    process.exit(1);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  if (!url || !key) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
    process.exit(1);
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const token = generateInviteToken();
  const { error } = await supabase.rpc("bootstrap_org", {
    p_name: org,
    p_email: email,
    p_display_name: name,
    p_token_hash: hashInviteToken(token),
  });
  if (error) {
    console.error(`Could not create the admin invitation: ${error.message}`);
    process.exit(1);
  }
  console.log(`\nAdmin invitation for ${email} (expires in 72 hours, works once):\n\n  ${appUrl}/invite/${token}\n`);
  console.log("Open it, choose a password, then set up an authenticator app.\n");
}

main();
