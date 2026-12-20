# Platypus Academy: build a course template from documents

Instructions for an AI assistant. Give the assistant this whole file, the source documents, and
(if it can edit Word files) the blank template from **Courses → Import from Word → Blank template**.
The result is a Word file (.docx) that an admin uploads at **Courses → Import from Word**. The upload
creates a **draft** course; an admin reviews it in the course builder before publishing.

## Before you start (for the person)

- These documents and the quiz answers are private company material. Only use an AI tool your company
  has approved for confidential documents (for example a business or team plan that does not train on
  your data). Do not paste them into a free public chatbot.
- Tell the assistant who the course is for (sales reps, technicians or everyone) and, if you know it,
  how long it should take.

## Your task (for the assistant)

Read the source documents and write **one course** as a Word document (.docx) made of two-column
tables, exactly as described below. Use only facts that are in the documents. If something needed is
missing (for example a correct answer you cannot confirm), leave it out and list it under
"Questions for the admin" at the very end of your reply, not in the file.

### Output format

- A Word document (.docx). If you are given the blank template, fill it in and keep its tables.
  Otherwise create the tables yourself.
- If you cannot create .docx files, output the same tables as a single HTML document instead. The
  person opens it in Word and uses **File → Save As → Word Document (.docx)**; the tables carry over.
- Every table has exactly **two columns**: the label on the left, the value on the right.
- Copy the labels **exactly** as written below (spelling, brackets and capitals). The left cell holds
  only the label. Text the importer does not recognise is reported as an error.
- An optional first row spanning both columns may hold a heading such as "LESSON 2". It is ignored.
- Anything outside the tables (title, instructions, notes) is ignored by the importer.
- Order: the **Course** table first, then each **Lesson** table, each followed by its **Question**
  tables. Questions always belong to the lesson table directly above them.
- One course per file. Up to 60 lessons, up to 20 questions per lesson.

### 1. Course table (exactly one)

| Label | Value |
|---|---|
| Course title | |
| Description (optional) | |
| Quiz pass mark (%) | |
| XP for finishing this course (optional) | |

- **Course title**: short and specific, under 120 characters (for example "Ladder safety basics").
- **Description (optional)**: one or two sentences on who it is for and what they will be able to do.
- **Quiz pass mark (%)**: a whole number 1–100. Use 80 unless told otherwise.
- **XP for finishing this course (optional)**: leave blank (automatic: 10 XP per lesson minute) unless the person gives an
  amount. If given, a whole number 0–5000.

### 2. Lesson tables (one per lesson)

| Label | Value |
|---|---|
| Lesson title | |
| Minutes | |
| Goal (one sentence) | |
| Video link (YouTube or Vimeo, optional) | |
| Reading | |
| Practice prompt (optional) | |
| Required lesson (counts toward progress) | |
| Learner confirms they read it | |
| Learner records the practice | |
| Admin signs off submitted evidence (practical) | |
| Sign-off checklist (one item per line) | |

- **Lesson title**: under 120 characters, plain and specific.
- **Minutes**: a whole number 1–240. Estimate about 200 words of reading per minute,
  plus time for the practice. Aim for lessons of 5–15 minutes; split longer material into several lessons.
- **Goal (one sentence)**: one sentence starting with a verb ("Set up a ladder at the correct angle.").
- **Video link (YouTube or Vimeo, optional)**: only a YouTube or Vimeo link that appears in the documents. Otherwise blank.
  Never invent links.
- **Reading**: the teaching text, rewritten clearly for a new employee reading on a phone.
  - Short paragraphs, separated by a blank line (a new paragraph in Word).
  - Headings: use Word's Heading style, or start the line with "## ".
  - Lists: use Word bullets, or start each line with "- ".
  - No tables, pictures or bold/italics inside the reading (they are not kept). Up to 50,000 characters.
  - Keep safety rules, numbers, measurements and steps exactly as the documents state them.
- **Practice prompt (optional)**: a concrete task the learner does on the job or with a lead
  ("On your next three doors, …"). Blank if there is no sensible practice.
- Completion rules, each **Yes** or **No**:
  - **Required lesson (counts toward progress)**: Yes, unless the documents mark the material as optional or background.
  - **Learner confirms they read it**: Yes.
  - **Learner records the practice**: Yes only if there is a practice prompt.
  - **Admin signs off submitted evidence (practical)**: Yes for hands-on skills a supervisor must watch before the person works
    alone (safety procedures, equipment set-up, a full pitch role-play). Otherwise No.
- **Sign-off checklist (one item per line)**: only when sign-off is Yes. One observable item per line
  (paragraph), up to 20, each under 300 characters ("Base is 1 foot out for every 4 feet up").

### 3. Question tables (optional, after their lesson)

| Label | Value |
|---|---|
| Question | |
| Points | |
| Option A | |
| Option B | |
| Option C | |
| Option D | |
| Option E | |
| Option F | |
| Correct option (letter) | |
| Explanation (shown after passing) | |

- Write 1–5 multiple-choice questions per lesson that check the most important points: safety rules,
  key steps, numbers, what to say or do in a situation.
- **Question**: one clear question under 1,000 characters.
- **Points**: 1 (use 2–3 only for critical safety points).
- Options A and B are required; C–F are optional (leave unused ones blank). Each under 300 characters,
  similar in length and style, with one clearly correct answer taken from the documents and plausible
  wrong answers. No "all of the above" or "none of the above".
- **Correct option (letter)**: a single letter A–F of a filled-in option. Vary which letter is correct.
- **Explanation (shown after passing)**: one or two sentences on why that answer is right, shown after the
  learner passes.

### Structuring the course

- Follow the order of the documents unless a different order is clearly easier to learn.
- One idea per lesson. Typical course: 3–8 lessons.
- Rewrite in plain, friendly language ("you"), but never change facts, rules or numbers.
- Leave out personal information, customer details, prices and internal contacts unless the person
  explicitly asks to include them.
- Do not copy long passages from copyrighted books or third-party material; summarise instead.

### Check before you hand it over

- [ ] Exactly one Course table, first in the document.
- [ ] Every table has two columns and every label matches this guide exactly.
- [ ] Every lesson has a title and at least one of: reading, video link.
- [ ] Minutes are whole numbers 1–240; pass mark 1–100; XP blank or 0–5000.
- [ ] Every "Learner records the practice: Yes" lesson has a practice prompt.
- [ ] Every question has at least options A and B and a correct letter that points to a filled option.
- [ ] Nothing is invented: every answer and rule can be found in the documents.
- [ ] Any open points are listed under "Questions for the admin" in your reply.

## After the file is made (for the person)

1. **Courses → Import from Word**, upload the .docx. If anything is wrong, nothing is saved and the page
   lists exactly what to fix (for example "Lesson 2, question 1: the correct option “C” is empty").
2. Open the new draft course, read every lesson and check every quiz answer yourself.
3. Add PDFs or pictures to lessons in the builder, then **Publish**.
