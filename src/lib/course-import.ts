/**
 * Reads a filled-in Word course template (.docx) into the same shape the course builder saves.
 *
 * The template is a series of two-column tables (label | value): one "Course" table, then one
 * table per lesson, each followed by optional "Question" tables. Labels match the course
 * builder page. Everything is validated with the builder's own schemas before anything is saved.
 *
 * Pure (no server imports) so it can be unit-tested; the upload route calls it on the server.
 */
import { unzipSync } from "fflate";
import { LessonFieldsSchema, QuestionSchema, type LessonFields, type QuestionInput } from "@/lib/course-schemas";

export const MAX_TEMPLATE_BYTES = 4 * 1024 * 1024; // under Vercel's 4.5 MB request limit
const MAX_XML_BYTES = 15 * 1024 * 1024;
export const MAX_IMPORT_LESSONS = 60;

/* ---------- labels (shared with the template generator) ---------- */

export const COURSE_ROWS = {
  title: "Course title",
  description: "Description (optional)",
  passMark: "Quiz pass mark (%)",
  xp: "XP for finishing this course (optional)",
} as const;

export const LESSON_ROWS = {
  title: "Lesson title",
  minutes: "Minutes",
  objective: "Goal (one sentence)",
  video: "Video link (YouTube or Vimeo, optional)",
  body: "Reading",
  practice: "Practice prompt (optional)",
  required: "Required lesson (counts toward progress)",
  ack: "Learner confirms they read it",
  recordPractice: "Learner records the practice",
  approval: "Admin signs off submitted evidence (practical)",
  rubric: "Sign-off checklist (one item per line)",
} as const;

export const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;
export const QUESTION_ROWS = {
  prompt: "Question",
  points: "Points",
  correct: "Correct option (letter)",
  explanation: "Explanation (shown after passing)",
} as const;
export const optionLabel = (letter: string) => `Option ${letter}`;

/** "Video link (YouTube or Vimeo, optional):" -> "video link" */
export const normLabel = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/* ---------- docx -> tables ---------- */

export type Para = { text: string; heading: boolean; bullet: boolean };
export type Table = { rows: Para[][][] }; // rows -> cells -> paragraphs

export class ImportError extends Error {
  constructor(public problems: string[]) {
    super(problems[0] ?? "This file could not be read.");
  }
}

type El = { name: string; attrs: string; children: (El | string)[] };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Minimal parser for Word's well-formed document.xml (elements, attributes as text, character data). */
function parseXml(xml: string): El {
  const root: El = { name: "#root", attrs: "", children: [] };
  const stack: El[] = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) top.children.push(m[1]);
    else if (m[3]) {
      if (m[2]) {
        if (stack.length > 1) stack.pop();
      } else {
        const el: El = { name: m[3], attrs: m[4] ?? "", children: [] };
        top.children.push(el);
        if (!m[5]) stack.push(el);
      }
    } else if (m[6] !== undefined) top.children.push(decode(m[6]));
  }
  return root;
}

const kids = (el: El, name: string) => el.children.filter((c): c is El => typeof c !== "string" && c.name === name);
const attr = (el: El, name: string) => new RegExp(`${name}="([^"]*)"`).exec(el.attrs)?.[1];

/** Visible text of a paragraph: skips deleted text, field codes and fallback copies of text boxes. */
function runText(el: El): string {
  let out = "";
  for (const c of el.children) {
    if (typeof c === "string") continue;
    switch (c.name) {
      case "w:t":
        out += c.children.filter((x) => typeof x === "string").join("");
        break;
      case "w:tab":
        out += " ";
        break;
      case "w:br":
      case "w:cr":
        out += "\n";
        break;
      case "w:noBreakHyphen":
        out += "-";
        break;
      case "w:del":
      case "w:delText":
      case "w:instrText":
      case "w:pPr":
      case "w:rPr":
      case "mc:Fallback":
        break;
      default:
        out += runText(c);
    }
  }
  return out;
}

function para(p: El): Para {
  const pPr = kids(p, "w:pPr")[0];
  const style = (pPr && kids(pPr, "w:pStyle")[0] && attr(kids(pPr, "w:pStyle")[0]!, "w:val")) || "";
  return {
    text: runText(p).replace(/\u00a0/g, " "),
    heading: /^(heading|title|subtitle)/i.test(style),
    bullet: Boolean(pPr && kids(pPr, "w:numPr").length) || /^list/i.test(style),
  };
}

/** Paragraphs inside a cell, in order (content controls and nested tables flattened). */
function cellParas(el: El): Para[] {
  const out: Para[] = [];
  for (const c of el.children) {
    if (typeof c === "string") continue;
    if (c.name === "w:p") out.push(para(c));
    else if (c.name === "w:tcPr") continue;
    else out.push(...cellParas(c));
  }
  return out;
}

/** Top-level tables in document order (looks inside content controls, not inside other tables). */
function findTables(el: El, out: Table[] = []): Table[] {
  for (const c of el.children) {
    if (typeof c === "string") continue;
    if (c.name === "w:tbl") {
      out.push({
        rows: kids(c, "w:tr").map((tr) =>
          tr.children
            .filter((x): x is El => typeof x !== "string" && (x.name === "w:tc" || x.name === "w:sdt"))
            .flatMap((tc) => (tc.name === "w:sdt" ? kids(kids(tc, "w:sdtContent")[0] ?? tc, "w:tc") : [tc]))
            .map(cellParas),
        ),
      });
    } else out.push(...findTables(c, []));
  }
  return out;
}

export function readDocxTables(bytes: Uint8Array): Table[] {
  const notWord = "This isn’t a Word file. Download the template, fill it in and save it as .docx.";
  if (bytes.length > MAX_TEMPLATE_BYTES) throw new ImportError(["The file is over 4 MB. Remove pictures; videos and files are added in the course builder."]);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new ImportError([notWord]);
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (f.name !== "word/document.xml") return false;
        if (f.originalSize > MAX_XML_BYTES) throw new ImportError(["The document is too large to import."]);
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ImportError) throw e;
    throw new ImportError([notWord]);
  }
  const xml = files["word/document.xml"];
  if (!xml || xml.length > MAX_XML_BYTES) throw new ImportError([notWord]);
  return findTables(parseXml(new TextDecoder().decode(xml)));
}

/* ---------- tables -> course ---------- */

export type ImportedCourse = {
  title: string;
  description: string;
  pass_mark: number;
  /** null = automatic (10 per lesson minute) */
  xp: number | null;
  lessons: { fields: LessonFields; questions: QuestionInput[] }[];
};

const clean = (s: string) => s.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
const oneLine = (ps: Para[]) => clean(ps.map((p) => p.text).join(" ").replace(/\n/g, " "));
const multiLine = (ps: Para[]) => ps.map((p) => clean(p.text)).filter(Boolean).join("\n");

/** Word paragraphs -> the builder's reading format (blank line between blocks, "## " headings, "- " bullets). */
export function toReading(ps: Para[]): string {
  const blocks: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) blocks.push(list.join("\n"));
    list = [];
  };
  for (const p of ps) {
    const text = clean(p.text);
    if (!text) {
      flush();
      continue;
    }
    const typedBullet = /^[-*•▪◦]\s+/.test(text);
    if (p.bullet || typedBullet) {
      list.push(`- ${text.replace(/^[-*•▪◦]\s+/, "").replace(/\n/g, " ")}`);
      continue;
    }
    flush();
    if (p.heading && !text.startsWith("## ")) blocks.push(`## ${text.replace(/\n/g, " ")}`);
    else blocks.push(text);
  }
  flush();
  return blocks.join("\n\n");
}

function yesNo(ps: Para[], fallback: boolean, where: string, problems: string[]): boolean {
  const v = oneLine(ps).toLowerCase();
  if (!v) return fallback;
  if (/^(yes|y|true|x|✓|✔|☒|☑)$/.test(v)) return true;
  if (/^(no|n|false|☐)$/.test(v)) return false;
  problems.push(`${where}: answer Yes or No (found “${oneLine(ps).slice(0, 40)}”).`);
  return fallback;
}

function wholeNumber(ps: Para[], fallback: number, where: string, problems: string[]): number {
  const v = oneLine(ps).replace(/%$/, "").trim();
  if (!v) return fallback;
  if (!/^\d+$/.test(v)) {
    problems.push(`${where}: use a whole number (found “${v.slice(0, 40)}”).`);
    return fallback;
  }
  return Number(v);
}

const byNorm = <T extends Record<string, string>>(labels: T) =>
  new Map(Object.entries(labels).map(([k, v]) => [normLabel(v), k as keyof T]));
const COURSE_KEYS = byNorm(COURSE_ROWS);
const LESSON_KEYS = byNorm(LESSON_ROWS);
const QUESTION_KEYS = new Map<string, string>([
  ...byNorm(QUESTION_ROWS),
  ...OPTION_LETTERS.map((l) => [normLabel(optionLabel(l)), `option${l}`] as [string, string]),
]);

/** label -> value paragraphs for a two-column table; single-cell rows are headings and are skipped. */
function rowsOf(t: Table) {
  return t.rows
    .filter((cells) => cells.length >= 2)
    .map((cells) => {
      // The label is the first line of the left cell; a smaller hint may follow it.
      const label = clean(cells[0]!.find((p) => p.text.trim())?.text ?? "").split("\n")[0] ?? "";
      return { label, key: normLabel(label), value: cells.slice(1).flat() };
    })
    .filter((r) => r.label);
}

function kindOf(t: Table): "course" | "lesson" | "question" | null {
  for (const r of rowsOf(t)) {
    if (r.key === normLabel(COURSE_ROWS.title)) return "course";
    if (r.key === normLabel(LESSON_ROWS.title)) return "lesson";
    if (r.key === normLabel(QUESTION_ROWS.prompt)) return "question";
  }
  return null;
}

const firstIssue = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "Check this section.";

export function tablesToCourse(tables: Table[]): ImportedCourse {
  const problems: string[] = [];
  let course: { title: string; description: string; pass_mark: number; xp: number | null } | null = null;
  const lessons: ImportedCourse["lessons"] = [];
  let skipping = false;

  for (const t of tables) {
    const kind = kindOf(t);
    if (!kind) continue; // instructions or other tables
    const rows = rowsOf(t);

    if (kind === "course") {
      if (course) {
        problems.push("The file has more than one Course table. Import one course per file.");
        continue;
      }
      const get = (k: keyof typeof COURSE_ROWS) => rows.find((r) => COURSE_KEYS.get(r.key) === k)?.value ?? [];
      for (const r of rows) if (!COURSE_KEYS.has(r.key)) problems.push(`Course table: unknown row “${r.label}”.`);
      const title = oneLine(get("title"));
      const description = multiLine(get("description"));
      const pass_mark = wholeNumber(get("passMark"), 80, "Quiz pass mark", problems);
      if (!title) problems.push("Course table: fill in the course title.");
      if (title.length > 120) problems.push("Course title: keep it under 120 characters.");
      if (description.length > 2000) problems.push("Course description: keep it under 2,000 characters.");
      if (pass_mark < 1 || pass_mark > 100) problems.push("Quiz pass mark must be 1–100.");
      const xpText = oneLine(get("xp")).replace(/\s*xp$/i, "").replace(/,/g, "");
      const xp = /^(auto(matic)?)?$/i.test(xpText) ? null : wholeNumber([{ text: xpText, heading: false, bullet: false }], 0, "XP for finishing this course", problems);
      if (xp !== null && (xp < 0 || xp > 5000)) problems.push("XP for finishing this course must be 0–5000, or blank for automatic.");
      course = { title, description, pass_mark, xp };
      continue;
    }

    if (kind === "lesson") {
      const n = lessons.length + 1;
      const get = (k: keyof typeof LESSON_ROWS) => rows.find((r) => LESSON_KEYS.get(r.key) === k)?.value ?? [];
      // A left-over blank lesson table (only the Yes/No defaults) is skipped, with its blank questions.
      const content: (keyof typeof LESSON_ROWS)[] = ["title", "objective", "video", "body", "practice", "rubric"];
      if (content.every((k) => !oneLine(get(k)))) {
        skipping = true;
        continue;
      }
      skipping = false;
      const title = oneLine(get("title"));
      const where = `Lesson ${n}${title ? ` (“${title.slice(0, 50)}”)` : ""}`;
      for (const r of rows) if (!LESSON_KEYS.has(r.key)) problems.push(`${where}: unknown row “${r.label}”.`);
      const rubric = get("rubric")
        .map((p) => clean(p.text).replace(/^([-*•▪◦]|\d+[.)])\s+/, ""))
        .filter(Boolean)
        .map((text, i) => ({ id: `r${i + 1}`, text }));
      const raw = {
        title,
        objective: oneLine(get("objective")),
        minutes: wholeNumber(get("minutes"), 5, `${where} minutes`, problems),
        body: toReading(get("body")),
        video_url: oneLine(get("video")),
        practice_prompt: multiLine(get("practice")),
        required: yesNo(get("required"), true, `${where}, required lesson`, problems),
        require_ack: yesNo(get("ack"), true, `${where}, learner confirms they read it`, problems),
        require_practice: yesNo(get("recordPractice"), false, `${where}, learner records the practice`, problems),
        require_approval: yesNo(get("approval"), false, `${where}, admin signs off`, problems),
        rubric,
      };
      const parsed = LessonFieldsSchema.safeParse(raw);
      if (!parsed.success) problems.push(`${where}: ${firstIssue(parsed.error)}`);
      lessons.push({ fields: parsed.success ? parsed.data : (raw as LessonFields), questions: [] });
      continue;
    }

    // question
    const lesson = lessons[lessons.length - 1];
    const get = (k: string) => rows.find((r) => QUESTION_KEYS.get(r.key) === k)?.value ?? [];
    const prompt = multiLine(get("prompt"));
    const blank = !prompt && !oneLine(get("correct")) && OPTION_LETTERS.every((l) => !oneLine(get(`option${l}`)));
    if (blank) continue; // unused question table
    if (skipping) {
      problems.push(`Question “${prompt.slice(0, 50)}” follows an empty lesson table. Fill in that lesson or move the question.`);
      continue;
    }
    if (!lesson) {
      problems.push(`Question “${prompt.slice(0, 50)}” comes before any lesson. Put questions after their lesson.`);
      continue;
    }
    const qn = lesson.questions.length + 1;
    const where = `Lesson ${lessons.length}, question ${qn}`;
    for (const r of rows) if (!QUESTION_KEYS.has(r.key)) problems.push(`${where}: unknown row “${r.label}”.`);
    const options = OPTION_LETTERS.map((l) => ({ id: l.toLowerCase(), text: oneLine(get(`option${l}`)) })).filter((o) => o.text);
    const letter = oneLine(get("correct")).replace(/^option\s+/i, "").replace(/[).:]$/, "").trim().toLowerCase();
    if (!letter) problems.push(`${where}: fill in the correct option letter (A–F).`);
    else if (!options.some((o) => o.id === letter)) problems.push(`${where}: the correct option “${letter.toUpperCase()}” is empty or not A–F.`);
    const raw = {
      prompt,
      points: wholeNumber(get("points"), 1, `${where} points`, problems),
      options,
      correct_option_id: letter,
      explanation: multiLine(get("explanation")),
    };
    const parsed = QuestionSchema.safeParse(raw);
    if (!parsed.success && letter && options.some((o) => o.id === letter)) problems.push(`${where}: ${firstIssue(parsed.error)}`);
    if (lesson.questions.length >= 20) problems.push(`${where}: up to 20 questions per lesson.`);
    lesson.questions.push(parsed.success ? parsed.data : (raw as QuestionInput));
  }

  if (!course) problems.unshift("No Course table found. Start from the downloaded template and keep its tables.");
  if (course && lessons.length === 0) problems.push("Add at least one lesson table.");
  if (lessons.length > MAX_IMPORT_LESSONS) problems.push(`Up to ${MAX_IMPORT_LESSONS} lessons per course.`);
  if (problems.length) throw new ImportError([...new Set(problems)].slice(0, 25));
  return { ...course!, lessons };
}

export const parseCourseDocx = (bytes: Uint8Array) => tablesToCourse(readDocxTables(bytes));
