"use server";
import { z } from "zod";
import { AuthorizationError, assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";

export type ActionState = { ok: boolean; message: string } | null;

export async function reviewEvidence(evidenceId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await assertAdmin();
  } catch (e) {
    if (e instanceof AuthorizationError) return { ok: false, message: "You do not have permission to do that." };
    throw e;
  }
  if (!z.string().uuid().safeParse(evidenceId).success) return { ok: false, message: "Invalid submission." };
  const decision = z.enum(["approved", "changes_requested"]).safeParse(formData.get("decision"));
  if (!decision.success) return { ok: false, message: "Choose approve or request a revision." };
  const checks = Object.fromEntries(formData.getAll("checks").map((id) => [String(id), true]));
  const comments = String(formData.get("comments") ?? "").slice(0, 5000);
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_evidence", {
    p_evidence_id: evidenceId,
    p_checks: checks,
    p_decision: decision.data,
    p_comments: comments,
  });
  if (error) {
    const map: Record<string, string> = {
      rubric_incomplete: "Tick every checklist item to approve, or request a revision.",
      comment_required: "Say what needs to change so they can fix it.",
      stale: "This submission was already reviewed. Refresh the page.",
      self_review: "You cannot review your own work.",
    };
    return { ok: false, message: (error.hint && map[error.hint]) || friendlyDbError(error) };
  }
  // No revalidation: the reviewer keeps seeing the confirmation on this card. Pages render per
  // request, so the queue and dashboard are current on the next visit.
  return { ok: true, message: decision.data === "approved" ? "Approved." : "Revision requested. They’ll see your comments." };
}
