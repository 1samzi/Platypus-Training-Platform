"use client";
import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { saveVersePreference } from "./actions";

export function VerseForm({ showVerse }: { showVerse: boolean }) {
  const [state, action] = useActionState(saveVersePreference, null);
  return (
    <form action={action} className="space-y-4">
      <label className="flex items-start gap-3">
        <input type="checkbox" name="show_verse" defaultChecked={showVerse} className="mt-1 h-5 w-5 shrink-0 accent-pink" />
        <span>
          <span className="block font-bold">Show a Bible verse with the daily card</span>
          <span className="text-sm text-muted">
            Private to you. Your admin cannot see this choice, and it has no effect on your training.
          </span>
        </span>
      </label>
      <FormStatus state={state} />
      <SubmitButton className="btn-secondary" pendingText="Saving…">Save</SubmitButton>
    </form>
  );
}
