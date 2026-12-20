import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UuidSchema } from "@/lib/validation";
import { ROLE_LABEL, isRole } from "@/lib/roles";
import { PageHeader } from "@/components/ui";
import { Notice } from "@/components/form-status";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { AddItemForm, AssignPathForm, ItemRulesForm, PathSettingsForm, PublishPathPanel } from "../path-forms";
import { movePathItem, removePathItem, savePathXp, setPathArchived, startPathDraft } from "../actions";
import { XpForm } from "@/components/game/xp-form";

export const metadata: Metadata = { title: "Path builder" };

type Version = { id: string; number: number; status: "draft" | "published" | "retired"; title: string; description: string; grants_clearance: boolean };
type Item = {
  id: string; position: number; required: boolean; course_id: string;
  courses: { title: string } | null;
  course_versions: { number: number } | null;
  path_item_prereqs: { requires_item_id: string }[];
};

export default async function PathBuilder({ params, searchParams }: PageProps<"/admin/paths/[pathId]">) {
  await requireRole("admin");
  const { pathId } = await params;
  const sp = await searchParams;
  if (!UuidSchema.safeParse(pathId).success) notFound();
  const view = sp.view === "assign" ? "assign" : "build";

  const supabase = await createClient();
  const { data: path } = await supabase
    .from("paths")
    .select("id, title, archived_at, xp, path_versions(id, number, status, title, description, grants_clearance)")
    .eq("id", pathId)
    .maybeSingle<{ id: string; title: string; archived_at: string | null; xp: number | null; path_versions: Version[] }>();
  if (!path) notFound();

  const versions = [...path.path_versions].sort((a, b) => b.number - a.number);
  const draft = versions.find((v) => v.status === "draft") ?? null;
  const published = versions.find((v) => v.status === "published") ?? null;
  const working = draft ?? published ?? versions[0]!;
  const editable = working.status === "draft";
  const archived = !!path.archived_at;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-sm text-muted">
        <Link href="/admin/paths" className="font-bold text-forest underline-offset-4 hover:underline">Paths</Link> › {working.title}
      </nav>
      <PageHeader title={working.title}>
        <p className="flex flex-wrap gap-2 text-sm">
          {published ? <span className="badge bg-mint-soft text-mint-ink">Published v{published.number}</span> : <span className="badge bg-slate-soft text-slate-ink">Not published</span>}
          {draft && <span className="badge bg-pink-soft text-forest">Editing draft v{draft.number}</span>}
          {archived && <span className="badge bg-line text-muted">Archived</span>}
          {working.grants_clearance && <span className="text-muted">Clears for field work</span>}
        </p>
      </PageHeader>

      <nav aria-label="Path sections" className="mb-6 flex gap-2">
        {(["build", "assign"] as const).map((v) => (
          <Link
            key={v}
            href={`/admin/paths/${path.id}${v === "build" ? "" : "?view=assign"}`}
            aria-current={view === v ? "page" : undefined}
            className={`min-h-11 rounded-full px-4 py-2 font-bold ${view === v ? "bg-forest text-white" : "bg-white text-forest ring-1 ring-line"}`}
          >
            {v === "build" ? "Build" : "Assign"}
          </Link>
        ))}
      </nav>

      {view === "build" ? (
        <BuildView pathId={path.id} working={working} editable={editable} hasDraft={!!draft} archived={archived} xp={path.xp} />
      ) : (
        <>
          {sp.published === "1" && published && (
            <div className="mb-4"><Notice tone="success">Published version {published.number}. New assignments get this version; people already assigned keep theirs.</Notice></div>
          )}
          <AssignView pathId={path.id} published={published} archived={archived} />
        </>
      )}
    </>
  );
}

async function BuildView({ pathId, working, editable, hasDraft, archived, xp }: { pathId: string; working: Version; editable: boolean; hasDraft: boolean; archived: boolean; xp: number | null }) {
  const supabase = await createClient();
  const [{ data: itemRows }, { data: courses }, problems] = await Promise.all([
    supabase
      .from("path_items")
      .select("id, position, required, course_id, courses(title), course_versions(number), path_item_prereqs!path_item_prereqs_org_id_item_id_fkey(requires_item_id)")
      .eq("path_version_id", working.id)
      .order("position")
      .order("id")
      .returns<Item[]>(),
    supabase.from("courses").select("id, title, course_versions(status)").is("archived_at", null).order("title"),
    editable ? supabase.rpc("path_problems", { p_version_id: working.id }) : Promise.resolve({ data: [] }),
  ]);
  const items = itemRows ?? [];
  const titleOf = new Map(items.map((i) => [i.id, i.courses?.title ?? "Course"]));
  const inPath = new Set(items.map((i) => i.course_id));
  const addable = (courses ?? [])
    .filter((c) => !inPath.has(c.id))
    .map((c) => ({ id: c.id, title: c.title, published: (c.course_versions as { status: string }[]).some((v) => v.status === "published") }));

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="card space-y-4" aria-labelledby="courses-heading">
        <h2 id="courses-heading" className="text-2xl font-black text-forest">Courses in this path</h2>
        {items.length === 0 && <p className="text-muted">No courses yet.</p>}
        <ol className="space-y-3">
          {items.map((it, i) => {
            const requires = it.path_item_prereqs.map((p) => p.requires_item_id);
            return (
              <li key={it.id} className="rounded-2xl border border-line bg-white p-4" data-testid={`path-item-${it.courses?.title}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-black text-forest">{i + 1}. {it.courses?.title}</p>
                    <p className="text-sm text-muted">
                      {it.required ? "Required" : "Optional"}
                      {it.course_versions && ` · course v${it.course_versions.number}`}
                      {" · "}
                      {requires.length ? `Unlocks after ${requires.map((r) => titleOf.get(r)).join(", ")}` : "Available straight away"}
                    </p>
                  </div>
                  {editable && (
                    <div className="flex gap-1">
                      <form action={movePathItem.bind(null, it.id, -1, pathId)}>
                        <button className="btn-secondary btn-sm px-2" disabled={i === 0} aria-label={`Move ${it.courses?.title} up`}>↑</button>
                      </form>
                      <form action={movePathItem.bind(null, it.id, 1, pathId)}>
                        <button className="btn-secondary btn-sm px-2" disabled={i === items.length - 1} aria-label={`Move ${it.courses?.title} down`}>↓</button>
                      </form>
                      <form action={removePathItem.bind(null, it.id, pathId)}>
                        <ConfirmSubmit message={`Remove “${it.courses?.title}” from this path?`} label={`Remove ${it.courses?.title}`}>Remove</ConfirmSubmit>
                      </form>
                    </div>
                  )}
                </div>
                {editable && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm font-bold text-forest">Required and unlock rules</summary>
                    <div className="mt-2">
                      <ItemRulesForm
                        key={`${it.id}-${it.required}-${requires.join(",")}`}
                        itemId={it.id}
                        pathId={pathId}
                        required={it.required}
                        requires={requires}
                        others={items.filter((o) => o.id !== it.id).map((o) => ({ id: o.id, title: o.courses?.title ?? "Course" }))}
                      />
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ol>
        {editable && <AddItemForm versionId={working.id} pathId={pathId} courses={addable} />}
      </section>

      <aside className="space-y-6">
        {editable ? (
          <>
            <section className="card space-y-3" aria-labelledby="publish-path">
              <h2 id="publish-path" className="text-xl font-black text-forest">Publish</h2>
              <PublishPathPanel versionId={working.id} pathId={pathId} problems={(problems.data as string[] | null) ?? []} number={working.number} />
            </section>
            <section className="card space-y-3" aria-labelledby="path-settings">
              <h2 id="path-settings" className="text-xl font-black text-forest">Path settings</h2>
              <PathSettingsForm key={working.id} versionId={working.id} pathId={pathId} title={working.title} description={working.description} grantsClearance={working.grants_clearance} />
            </section>
          </>
        ) : (
          <section className="card space-y-3" aria-labelledby="path-locked">
            <h2 id="path-locked" className="text-xl font-black text-forest">Version {working.number} is published</h2>
            <p className="text-sm text-muted">Published paths are locked. Start a new draft to change the course list or rules.</p>
            {!hasDraft && (
              <form action={startPathDraft.bind(null, pathId)}>
                <button className="btn-primary">Edit as version {working.number + 1}</button>
              </form>
            )}
          </section>
        )}
        <section className="card space-y-3" aria-labelledby="xp-heading">
          <h2 id="xp-heading" className="text-xl font-black text-forest">XP reward</h2>
          <XpForm kind="path" action={savePathXp.bind(null, pathId)} current={xp} automatic={250} />
        </section>

        <section className="card space-y-2" aria-labelledby="archive-path">
          <h2 id="archive-path" className="text-xl font-black text-forest">{archived ? "Archived" : "Archive"}</h2>
          <p className="text-sm text-muted">{archived ? "Hidden from new assignments." : "Stops new assignments. People already assigned keep going."}</p>
          <form action={setPathArchived.bind(null, pathId, !archived)}>
            {archived ? (
              <button className="btn-secondary btn-sm">Restore path</button>
            ) : (
              <ConfirmSubmit className="btn-secondary btn-sm" message="Archive this path?">Archive path</ConfirmSubmit>
            )}
          </form>
        </section>
      </aside>
    </div>
  );
}

async function AssignView({ pathId, published, archived }: { pathId: string; published: Version | null; archived: boolean }) {
  if (!published || archived) {
    return (
      <p className="rounded-xl bg-slate-soft p-4 font-semibold text-slate-ink">
        {archived ? "This path is archived. Restore it on the Build tab before assigning." : "Publish the path before assigning it."}
      </p>
    );
  }
  const supabase = await createClient();
  const [{ data: members }, { data: enrolled }, { data: cohorts }] = await Promise.all([
    supabase
      .from("memberships")
      .select("id, display_name, role, cohort_members(cohorts(label))")
      .eq("active", true)
      .in("role", ["sales", "tech"])
      .order("display_name")
      .returns<{ id: string; display_name: string; role: string; cohort_members: { cohorts: { label: string } | null }[] }[]>(),
    supabase.from("path_enrollments").select("membership_id").eq("path_id", pathId),
    supabase.from("cohorts").select("id, label").order("label"),
  ]);
  const assigned = new Set((enrolled ?? []).map((e) => e.membership_id));
  return (
    <section className="card max-w-2xl space-y-3" aria-labelledby="assign-path-heading">
      <h2 id="assign-path-heading" className="text-2xl font-black text-forest">Assign version {published.number}</h2>
      <AssignPathForm
        pathId={pathId}
        cohorts={cohorts ?? []}
        members={(members ?? []).map((m) => ({
          id: m.id,
          name: m.display_name,
          role: isRole(m.role) ? ROLE_LABEL[m.role] : m.role,
          cohort: m.cohort_members[0]?.cohorts?.label ?? null,
          assigned: assigned.has(m.id),
        }))}
      />
    </section>
  );
}
