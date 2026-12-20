import "server-only";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { COURSE_ROWS, LESSON_ROWS, OPTION_LETTERS, QUESTION_ROWS, optionLabel } from "@/lib/course-import";

/**
 * Builds the downloadable Word course template. The labels come from course-import.ts, so the
 * template and the importer can never drift apart. "example" fills in a sample course; "blank" doesn't.
 */

const FOREST = "093D32";
const PINK = "CF3468";
const LABEL_FILL = "FBD3DF";
const HEAD_FILL = "093D32";
const LINE = "E7E1D6";
const FONT = "Calibri";

type Value = string | Paragraph[];

const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };

const p = (text: string, opts: { bold?: boolean; color?: string; italics?: boolean; size?: number } = {}) =>
  new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text, font: FONT, ...opts })] });

function cell(content: Value, width: number, fill?: string) {
  const children = typeof content === "string" ? (content ? content.split("\n").map((t) => p(t)) : [p("")]) : content;
  return new TableCell({
    width: { size: width, type: WidthType.PERCENTAGE },
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    shading: fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
    children,
  });
}

function heading(text: string, hint: string) {
  return new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        columnSpan: 2,
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: HEAD_FILL },
        children: [
          new Paragraph({
            children: [
              new TextRun({ text, bold: true, color: "FFFFFF", font: FONT, size: 24 }),
              new TextRun({ text: hint ? `   ${hint}` : "", color: "FBD3DF", font: FONT, size: 18 }),
            ],
          }),
        ],
      }),
    ],
  });
}

const row = (label: string, value: Value, hint?: string) =>
  new TableRow({
    children: [
      cell([p(label, { bold: true, color: FOREST }), ...(hint ? [p(hint, { italics: true, color: "55635E", size: 16 })] : [])], 32, LABEL_FILL),
      cell(value, 68),
    ],
  });

const table = (rows: TableRow[]) =>
  new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders, rows });

const gap = () => new Paragraph({ spacing: { after: 200 }, children: [] });

type LessonSpec = {
  title: string;
  minutes: string;
  goal: string;
  video: string;
  reading: Paragraph[];
  practice: string;
  required: string;
  ack: string;
  recordPractice: string;
  approval: string;
  checklist: string;
};

function lessonTable(n: number | string, l: LessonSpec) {
  return table([
    heading(`LESSON ${n}`, "Copy this whole table to add a lesson."),
    row(LESSON_ROWS.title, l.title),
    row(LESSON_ROWS.minutes, l.minutes),
    row(LESSON_ROWS.objective, l.goal),
    row(LESSON_ROWS.video, l.video, "Unlisted YouTube or Vimeo link."),
    row(LESSON_ROWS.body, l.reading.length ? l.reading : "", "Word headings and bullets carry over."),
    row(LESSON_ROWS.practice, l.practice),
    row(LESSON_ROWS.required, l.required, "Yes or No"),
    row(LESSON_ROWS.ack, l.ack, "Yes or No"),
    row(LESSON_ROWS.recordPractice, l.recordPractice, "Yes or No. Needs a practice prompt."),
    row(LESSON_ROWS.approval, l.approval, "Yes or No"),
    row(LESSON_ROWS.rubric, l.checklist, "Only used when sign-off is Yes."),
  ]);
}

type QuestionSpec = { prompt: string; points: string; options: string[]; correct: string; explanation: string };

function questionTable(n: number | string, q: QuestionSpec) {
  return table([
    heading(`QUESTION ${n}`, "Belongs to the lesson above. Copy to add more; leave blank to skip."),
    row(QUESTION_ROWS.prompt, q.prompt),
    row(QUESTION_ROWS.points, q.points, "1–10"),
    ...OPTION_LETTERS.map((l, i) => row(optionLabel(l), q.options[i] ?? "", i >= 2 ? "Optional" : undefined)),
    row(QUESTION_ROWS.correct, q.correct, "A, B, C, D, E or F"),
    row(QUESTION_ROWS.explanation, q.explanation),
  ]);
}

const h2 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text, font: FONT })] });
const bullet = (text: string) => new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text, font: FONT })] });

const BLANK_LESSON: LessonSpec = {
  title: "", minutes: "5", goal: "", video: "", reading: [], practice: "",
  required: "Yes", ack: "Yes", recordPractice: "No", approval: "No", checklist: "",
};
const BLANK_QUESTION: QuestionSpec = { prompt: "", points: "1", options: [], correct: "", explanation: "" };

function exampleContent() {
  return [
    lessonTable(1, {
      title: "Reading the house before you knock",
      minutes: "8",
      goal: "Spot three clues that tell you what a homeowner cares about.",
      video: "",
      reading: [
        p("Before you step onto the driveway, take ten seconds to look at the house."),
        h2("What to look for"),
        bullet("Windows: streaks, hard-water stains or screens that are missing"),
        bullet("Gutters: plants growing or water marks on the siding"),
        bullet("Signs of care: fresh paint, tidy garden, new car in the drive"),
        p("Open with what you noticed, not with a price."),
      ],
      practice: "On your next three doors, say one thing you noticed about the house in your opener. Write down how each person reacted.",
      required: "Yes",
      ack: "Yes",
      recordPractice: "Yes",
      approval: "No",
      checklist: "",
    }),
    gap(),
    questionTable(1, {
      prompt: "What should your opener lead with?",
      points: "1",
      options: ["Our price for the house", "Something you noticed about their home", "How many houses you've done today"],
      correct: "B",
      explanation: "Leading with what you noticed shows you looked, and starts a conversation instead of a pitch.",
    }),
    gap(),
    lessonTable(2, {
      title: "Opener role-play sign-off",
      minutes: "15",
      goal: "Deliver the opener with a lead and get it signed off.",
      video: "",
      reading: [
        p("Practise the full opener with your lead playing the homeowner."),
        bullet("Greet, name and company in one breath"),
        bullet("Mention one thing you noticed about the house"),
        bullet("Ask a question instead of quoting a price"),
      ],
      practice: "Run the opener three times with your lead, then submit a short note on what you changed each time.",
      required: "Yes",
      ack: "Yes",
      recordPractice: "Yes",
      approval: "Yes",
      checklist: "Clear greeting with name and company\nUsed something they noticed\nEnded on a question, not a price",
    }),
    gap(),
    questionTable(1, BLANK_QUESTION),
  ];
}

export async function buildCourseTemplate(kind: "example" | "blank"): Promise<Buffer> {
  const example = kind === "example";
  const doc = new Document({
    creator: "Platypus Academy",
    title: "Platypus Academy course template",
    styles: { default: { document: { run: { font: FONT, size: 21 } } } },
    sections: [
      {
        properties: { page: { margin: { top: 900, bottom: 900, left: 900, right: 900 } } },
        children: [
          new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 80 }, children: [
            new TextRun({ text: "Platypus Academy", bold: true, color: PINK, font: FONT, size: 20 }),
          ] }),
          new Paragraph({ spacing: { after: 120 }, children: [
            new TextRun({ text: "Course template", bold: true, color: FOREST, font: FONT, size: 40 }),
          ] }),
          p("How to use it", { bold: true, color: FOREST }),
          bullet("One course per file. Fill in the Course table, then one table per lesson."),
          bullet("To add a lesson, copy a whole Lesson table and paste it below. Quiz questions go right after their lesson."),
          bullet("Keep the pink labels as they are. Only type in the white column."),
          bullet("Reading: use Word headings and bullet lists, or type “## ” for a heading and “- ” for a bullet."),
          bullet("Videos must be YouTube or Vimeo links. Add PDFs and pictures in the course builder after importing."),
          bullet("Admins → Courses → Import from Word. It creates a draft course; check it in the builder, then publish."),
          ...(example ? [p("Replace the sample text below with your own.", { italics: true, color: PINK })] : []),
          gap(),
          table([
            heading("COURSE", ""),
            row(COURSE_ROWS.title, example ? "Door-to-door basics" : ""),
            row(COURSE_ROWS.description, example ? "First-week fundamentals for new sales reps." : ""),
            row(COURSE_ROWS.passMark, "80", "1–100"),
            row(COURSE_ROWS.xp, example ? "300" : "", "0–5000. Blank = automatic (10 per lesson minute)."),
          ]),
          gap(),
          ...(example
            ? exampleContent()
            : [lessonTable(1, BLANK_LESSON), gap(), questionTable(1, BLANK_QUESTION), gap(), lessonTable(2, BLANK_LESSON), gap(), questionTable(1, BLANK_QUESTION)]),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}
