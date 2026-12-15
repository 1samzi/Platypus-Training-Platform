import { config } from "dotenv";
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

export const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const PUBLISHABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const SECRET = process.env.SUPABASE_SECRET_KEY!;

if (!URL || !PUBLISHABLE || !SECRET) {
  throw new Error("Integration tests need a running local Supabase and .env.local (see docs/SETUP.md).");
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(URL)) {
  throw new Error(`Refusing to run destructive integration tests against non-local Supabase: ${URL}`);
}

export const PASSWORD = "Test-password-123";

export function service(): SupabaseClient {
  return createClient(URL, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function anon(): SupabaseClient {
  return createClient(URL, PUBLISHABLE, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function uniq(prefix: string) {
  return `${prefix}-${randomUUID().slice(0, 8)}`;
}

export async function createOrg(name = uniq("org")) {
  const { data, error } = await service().from("organizations").insert({ name }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

export type TestUser = { id: string; email: string; membershipId: string };

/** Creates an auth user plus membership directly (bypassing invites) for test setup. */
export async function createMember(orgId: string, role: "admin" | "sales" | "tech", opts: { active?: boolean } = {}): Promise<TestUser> {
  const svc = service();
  const email = `${uniq(role)}@test.platypus.local`;
  const { data, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const { data: m, error: mErr } = await svc
    .from("memberships")
    .insert({ org_id: orgId, user_id: data.user.id, email, display_name: `Test ${role}`, role, active: opts.active ?? true })
    .select("id")
    .single();
  if (mErr) throw mErr;
  return { id: data.user.id, email, membershipId: m.id };
}

export async function signIn(email: string, password = PASSWORD): Promise<SupabaseClient> {
  const client = anon();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}

// --- TOTP (RFC 6238) so tests can reach aal2 like a real admin ---
function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.replace(/=+$/, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totp(secret: string, at = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const h = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = h[h.length - 1]! & 0xf;
  const code = (h.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

/** Enrolls TOTP for a signed-in client and upgrades its session to aal2. Returns the secret. */
export async function enrollAndVerifyMfa(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: uniq("totp") });
  if (error || !data) throw error ?? new Error("enroll failed");
  const { error: vErr } = await client.auth.mfa.challengeAndVerify({ factorId: data.id, code: totp(data.totp.secret) });
  if (vErr) throw vErr;
  return data.totp.secret;
}

/** Signed-in admin with an MFA-verified (aal2) session. */
export async function adminSession(orgId: string) {
  const user = await createMember(orgId, "admin");
  const client = await signIn(user.email);
  await enrollAndVerifyMfa(client);
  return { user, client };
}
