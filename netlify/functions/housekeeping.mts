// Runs the daily housekeeping job on Netlify (vercel.json does the same on Vercel).
// It keeps a free Supabase project from pausing and clears unfinished uploads.
export default async function housekeeping() {
  const { APP_URL, CRON_SECRET } = process.env;
  if (!APP_URL || !CRON_SECRET) throw new Error("APP_URL and CRON_SECRET must be set.");
  const res = await fetch(`${APP_URL.replace(/\/+$/, "")}/api/cron/housekeeping`, {
    headers: { authorization: `Bearer ${CRON_SECRET}` },
  });
  if (!res.ok) throw new Error(`Housekeeping failed with status ${res.status}.`);
}

export const config = { schedule: "17 10 * * *" };
