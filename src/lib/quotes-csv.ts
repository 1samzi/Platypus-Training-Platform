/** Reads the owner's quote file: id, theme, reference, translation, verse, takeaway (other columns ignored). */

export type LibraryQuote = { code: string; theme: string; quote: string; verse_reference: string; verse_text: string; translation: string };

/** Minimal CSV reader: quoted fields, doubled quotes, commas and line breaks inside quotes, optional BOM. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (quoted) throw new Error("The file ends inside a quoted field.");
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim()));
}

const LIMITS: Record<keyof LibraryQuote, number> = { code: 36, theme: 60, quote: 300, verse_reference: 80, verse_text: 1000, translation: 40 };
const COLUMN: Record<keyof LibraryQuote, string> = {
  code: "id", theme: "theme", quote: "takeaway", verse_reference: "reference", verse_text: "verse", translation: "translation",
};

/** Returns the quotes, or every problem found. Verse text is kept exactly as supplied. */
export function readQuotes(csv: string): { quotes: LibraryQuote[]; problems: string[] } {
  const [header, ...rows] = parseCsv(csv);
  const at = (name: string) => header?.findIndex((h) => h.trim().toLowerCase() === name) ?? -1;
  const missing = Object.values(COLUMN).filter((c) => at(c) < 0);
  if (missing.length) return { quotes: [], problems: [`Missing column: ${missing.join(", ")}`] };

  const problems: string[] = [];
  const seen = new Set<string>();
  const quotes = rows.map((r, i) => {
    const q = {} as LibraryQuote;
    for (const key of Object.keys(COLUMN) as (keyof LibraryQuote)[]) {
      q[key] = (r[at(COLUMN[key])] ?? "").trim();
      if (!q[key]) problems.push(`Row ${i + 2}: ${COLUMN[key]} is empty.`);
      else if (q[key].length > LIMITS[key]) problems.push(`Row ${i + 2}: ${COLUMN[key]} is over ${LIMITS[key]} characters.`);
    }
    if (q.code && !/^[A-Za-z0-9_-]+$/.test(q.code)) problems.push(`Row ${i + 2}: id may use only letters, numbers, - and _.`);
    if (seen.has(q.code)) problems.push(`Row ${i + 2}: id ${q.code} is used twice.`);
    seen.add(q.code);
    return { ...q, code: `LIB-${q.code}` };
  });
  if (!quotes.length) problems.push("No quotes found.");
  return { quotes, problems };
}
