import { Icon } from "@/components/shell/icons";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireLearner } from "@/lib/auth";
import { loadLearnerLesson } from "@/lib/lesson-loader.server";
import { LessonView } from "@/components/lesson/lesson-view";
import { UuidSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Lesson" };

export default async function LessonPage({ params }: PageProps<"/lesson/[id]">) {
  await requireLearner();
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) notFound();
  const data = await loadLearnerLesson(id);
  if (!data) notFound();
  if (data.locked) {
    return (
      <div className="mx-auto max-w-xl space-y-4 py-10 text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-soft text-slate-ink"><Icon name="lock" className="h-8 w-8" /></span>
        <h1 className="text-2xl font-black text-ink">This lesson is locked</h1>
        <p className="text-lg">
          {data.courseTitle} unlocks after you finish {data.blockedBy.map((t) => `“${t}”`).join(" and ")}.
        </p>
        <Link href="/training" className="btn-primary">Back to training</Link>
      </div>
    );
  }
  const { locked: _locked, ...rest } = data;
  return <LessonView key={id} mode="learner" requirementId={id} backHref="/training" {...rest} />;
}
