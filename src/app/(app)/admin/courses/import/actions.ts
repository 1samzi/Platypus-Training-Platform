"use server";
import { redirect } from "next/navigation";
import { AuthorizationError, assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";
import { ImportError, MAX_TEMPLATE_BYTES, parseCourseDocx } from "@/lib/course-import";

export type ImportState = { ok: false; message: string; problems?: string[] } | null;

export async function importCourse(_prev: ImportState, formData: FormData): Promise<ImportState> {
  try {
    await assertAdmin();
  } catch (e) {
    if (e instanceof AuthorizationError) return { ok: false, message: "You do not have permission to do that." };
    throw e;
  }
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose your filled-in template (.docx)." };
  if (file.size > MAX_TEMPLATE_BYTES) return { ok: false, message: "The file is over 4 MB. Remove pictures; add files in the course builder instead." };
  if (!/\.docx$/i.test(file.name)) return { ok: false, message: "Save the template as a Word document (.docx) and try again." };

  let course;
  try {
    course = parseCourseDocx(new Uint8Array(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof ImportError) {
      return { ok: false, message: "Nothing was imported. Fix these in the file and upload it again:", problems: e.problems };
    }
    return { ok: false, message: "This file could not be read. Start from the downloaded template and save it as .docx." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_course", {
    p_course: {
      ...course,
      lessons: course.lessons.map((l) => ({ ...l, fields: { ...l.fields, video_url: l.fields.video_url || null } })),
    },
  });
  if (error || !data) return { ok: false, message: friendlyDbError(error, "Nothing was imported. Try again.") };
  redirect(`/admin/courses/${data as string}?imported=${course.lessons.length}`);
}
