"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";

const Id = z.string().uuid();

async function learner() {
  const s = await getSession();
  if (!s?.member || s.expired || s.member.role === "admin") return null;
  return s.member;
}

export async function openLesson(requirementId: string) {
  if (!Id.safeParse(requirementId).success || !(await learner())) return;
  const supabase = await createClient();
  await supabase.rpc("open_requirement", { p_requirement_id: requirementId });
}

export type ProgressResult =
  | { ok: true; acknowledged: boolean; practiceDone: boolean; completed: boolean }
  | { ok: false; message: string };

export async function markProgress(
  requirementId: string,
  input: { acknowledge?: boolean; practiceDone?: boolean },
): Promise<ProgressResult> {
  if (!Id.safeParse(requirementId).success || !(await learner())) return { ok: false, message: "You do not have permission to do that." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("update_progress", {
      p_requirement_id: requirementId,
      p_acknowledge: input.acknowledge === true,
      p_practice_done: input.practiceDone === true,
      p_position_seconds: null,
    })
    .single<{ acknowledged_at: string | null; practice_done_at: string | null; completed_at: string | null }>();
  if (error || !data) return { ok: false, message: friendlyDbError(error, "Could not save. Check your connection and try again.") };
  revalidatePath(`/lesson/${requirementId}`);
  return { ok: true, acknowledged: !!data.acknowledged_at, practiceDone: !!data.practice_done_at, completed: !!data.completed_at };
}

/** Where the learner stopped in the lesson video (resumes there next time). Best effort. */
export async function saveVideoPosition(requirementId: string, seconds: number) {
  if (!Id.safeParse(requirementId).success || !Number.isFinite(seconds) || !(await learner())) return;
  const supabase = await createClient();
  await supabase.rpc("update_progress", {
    p_requirement_id: requirementId,
    p_acknowledge: false,
    p_practice_done: false,
    p_position_seconds: Math.max(0, Math.min(86400, Math.floor(seconds))),
  });
}

export type QuizResult =
  | {
      ok: true;
      attemptId: string;
      score: number;
      max: number;
      passed: boolean;
      completed: boolean;
      results: { question_id: string; correct: boolean; explanation: string | null }[];
    }
  | { ok: false; message: string };

const AnswersSchema = z.record(z.string().uuid(), z.string().min(1).max(64));

export async function submitQuiz(requirementId: string, answers: unknown, requestKey: string): Promise<QuizResult> {
  const parsed = AnswersSchema.safeParse(answers);
  if (!Id.safeParse(requirementId).success || !Id.safeParse(requestKey).success || !parsed.success) {
    return { ok: false, message: "Answer every question, then submit." };
  }
  if (!(await learner())) return { ok: false, message: "You do not have permission to do that." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_attempt", {
    p_requirement_id: requirementId,
    p_answers: parsed.data,
    p_request_key: requestKey,
  });
  if (error || !data) return { ok: false, message: friendlyDbError(error, "We could not submit your answers. Check your connection and try again.") };
  revalidatePath(`/lesson/${requirementId}`);
  return {
    ok: true,
    attemptId: data.attempt_id,
    score: data.score_points,
    max: data.max_points,
    passed: data.passed,
    completed: data.completed,
    results: data.results,
  };
}

export async function saveNote(lineageId: string, body: string): Promise<{ ok: boolean; message?: string }> {
  const me = await learner();
  if (!me || !Id.safeParse(lineageId).success) return { ok: false, message: "Could not save your note." };
  const text = String(body ?? "").slice(0, 10000);
  const supabase = await createClient();
  const { error } = await supabase
    .from("notes")
    .upsert(
      { org_id: me.org_id, membership_id: me.id, lesson_lineage_id: lineageId, body: text, updated_at: new Date().toISOString() },
      { onConflict: "membership_id,lesson_lineage_id" },
    );
  return error ? { ok: false, message: "Could not save your note. It will retry when you keep typing." } : { ok: true };
}

export type EvidenceResult = { ok: true; evidenceId: string; revision: number } | { ok: false; message: string };

export async function submitEvidence(requirementId: string, body: string, requestKey: string): Promise<EvidenceResult> {
  if (!Id.safeParse(requirementId).success || !Id.safeParse(requestKey).success) return { ok: false, message: "Could not submit." };
  const text = z.string().trim().min(1, "Describe what you did.").max(10000).safeParse(body);
  if (!text.success) return { ok: false, message: text.error.issues[0]!.message };
  if (!(await learner())) return { ok: false, message: "You do not have permission to do that." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_evidence", { p_requirement_id: requirementId, p_body: text.data, p_request_key: requestKey });
  if (error || !data) {
    const map: Record<string, string> = {
      evidence_early: "Finish the reading, practice and quiz first.",
      review_pending: "Your last submission is still waiting for review.",
      already_approved: "This practical is already approved.",
      locked: "Finish the earlier courses first.",
    };
    return { ok: false, message: (error?.hint && map[error.hint]) || friendlyDbError(error, "Could not submit. Check your connection and try again.") };
  }
  revalidatePath(`/lesson/${requirementId}`);
  return { ok: true, evidenceId: data.evidence_id, revision: data.revision };
}
