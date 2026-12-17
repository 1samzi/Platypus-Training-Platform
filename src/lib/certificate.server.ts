import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/roles";

export type Certificate = {
  id: string;
  number: number;
  organization: string;
  learner: string;
  role: Role;
  path: string;
  granted_at: string;
  revoked_at: string | null;
  revoke_reason: string | null;
  courses: string[];
  signed_off_by: string | null;
};

/** The certificate, if the signed-in person is its owner or an admin of the organization. */
export async function getCertificate(id: string): Promise<Certificate | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("certificate", { p_clearance_id: id });
  return (data as Certificate | null) ?? null;
}

export function certificateNumber(n: number) {
  return `PWW-${String(n).padStart(4, "0")}`;
}
