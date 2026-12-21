# Admin guide

For the people who run Platypus Academy day to day. Admins sign in at **Admins** on the sign-in page
and confirm with their authenticator app every time.

## The shape of onboarding

- A **course** is a set of lessons. A lesson can have reading, an in-app video, files (PDFs and
  images), a practice task, a quiz, and a practical **sign-off** that an admin approves.
- A **path** is the onboarding for a role: courses in order, with each course unlocking the next.
  Tick **Completing this path clears the person for field work** for the onboarding path, so
  finishing it issues a certificate.
- At launch there is one path per role: sales onboarding and technician onboarding.

## Inviting people

1. **People → Invite member**. Enter their name, work email and role (sales rep, technician or admin),
   and optionally a cohort, for example "January 2027 start".
2. They get an email with a link valid for the time you chose. If it expires, open their invite and
   send it again.
3. To stop someone's access (for example they left), open them in **People** and choose **Deactivate**. It takes
   effect immediately, and their records stay.

## Building or changing training

1. **Courses → New course**, add lessons, and fill each one in. Changes save automatically.
   - **Video:** paste an unlisted YouTube link. In YouTube Studio, check **Allow embedding** is on for
     that video. Anyone with an unlisted link can watch it, so keep confidential material out of videos.
   - **Files:** under the lesson, **Add a file**. Only PDF (up to 10 MB) and JPEG, PNG or WebP images
     (up to 5 MB) are accepted. A PDF with scripts or attachments is refused: re-save it with
     Print → Save as PDF.
   - **Sign-off:** turn it on and write the checklist the reviewer will tick.
   - **Writing it in Word instead:** **Courses → Import from Word**, download the template (with an
     example, or blank), fill it in and upload it. Copy a Lesson or Question table to add more; questions
     go right after their lesson. Keep the pink labels. Word headings and bullet lists carry over. It
     creates a draft course; nothing is saved if the file has a problem, and the page lists what to fix.
     Add PDFs and pictures in the builder afterwards.
   - **Let an AI draft it from your documents:** on the same page, download **Instructions for AI
     assistants** (also in `docs/COURSE-TEMPLATE-AI-GUIDE.md`). Give an AI assistant those
     instructions, the blank template and your SOPs or notes; it returns a filled-in .docx (or an HTML
     file you open in Word and save as .docx). Check every lesson and quiz answer before publishing.
     Only use an AI tool your company approves for confidential material.
2. **Preview as learner** to check a lesson, then **Publish**. The app lists anything still missing.
3. Published courses are locked so people's records stay accurate. To change one, choose
   **Edit as version 2**, make the changes, and publish again. People who already started keep the
   version they started. New assignments get the new one.
4. **Paths → New path**: add the courses in order, tick **Completing this path clears the person for
   field work**, and publish.

## XP, badges and the leaderboard

- Every course is worth **XP** when finished: by default 10 per lesson minute (at least 50). Change it
  under **XP reward** on the course page; leave it blank for automatic. Finishing a whole path adds a
  bonus (250 by default), set the same way on the path page. Changes re-score everyone.
- **Badges** are awarded automatically (first lesson, a perfect first quiz, streaks, sign-offs,
  finishing early, 1,000 XP, certification). See anyone's on **People → the person**.
- The **Leaderboard** ranks each cohort by XP. Learners only see their own cohort, with names, role,
  XP, badges and streak. Put people in a cohort when you invite them for them to appear.

## Assigning onboarding

**Paths → the path → Assign**, then choose people, a whole role, or a cohort, plus a due date. People
see it on their home screen right away, with reminders the day before it's due and after it's overdue.

## Reviewing sign-offs

**Reviews** lists practicals waiting for you, with the learner's notes and photos. Tick every
checklist item and choose **Approve**, or write what needs to change and choose
**Request revision**. You cannot review your own work.

## Certificates

When someone finishes every required course in their path, the app issues their certificate
automatically. It is numbered (PWW-0001, PWW-0002…).

- **Learners** see "You're certified" on their home screen and can print it, or save it as a PDF.
- **Admins** open anyone's certificate from **People → the person**.
- If a clearance was issued by mistake, **Revoke** it with a reason. The certificate then shows as
  revoked, and the history is kept.

## Library and daily cards

- **Library → New item** for books, scripts and field guides. An item can only be published once its
  usage rights are confirmed. The library is optional and never affects training.
- **Daily cards** run by themselves: each day the app draws a quote from the quote library at random,
  and nothing repeats until every quote has been shown. Use the date preview to see any day.
- Search the **Quote library** and use **Turn off** for any quote you don't want shown. Select a quote
  to edit it.
- **Add a dated card** for a holiday or team event; it replaces that day's quote. If you type a verse
  yourself, its full text shows only once you record that permission for that translation is
  confirmed.
- Learners who hide verses get a quote without faith wording.

## Dashboard and reports

The **Dashboard** shows who is overdue, waiting for review or field ready. Filter by role, cohort or
status, and use **Export CSV** to download the same table.

- **Needs attention**: start here. Lists anyone overdue, stuck on a quiz, quiet for a week or without
  training. Select a person to open their page.
- **Sign-offs to review**: practicals waiting for you, oldest first.
- **Training activity**: how many people trained each day over two weeks. Point at a bar for the exact
  number, or open the table.
- **Where everyone is**: head count at each stage. Select a stage to filter the team table.
- **Cohort progress**, **Due in the next 7 days**, **Recently certified**, **Open invitations**: quick checks
  before a one-to-one or a new start date.
- **Quizzes people miss**: if many people miss the same quiz first time, the lesson or a question
  probably needs rewording.
- **Team progress**: everyone, with filters and a CSV export.

## If something goes wrong

- **Someone can't sign in:** check they are active in **People**. Send a new invite, or ask them to use
  **Forgot password**.
- **An admin lost their authenticator:** see "Admin recovery" in [SETUP.md](SETUP.md).
- **A video shows "Video unavailable":** turn on **Allow embedding** for it in YouTube Studio, or check
  the video wasn't made private.
