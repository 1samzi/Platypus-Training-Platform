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

/**
 * Removes quotation marks left without a partner when a verse was cut from a longer passage.
 * Only marks (and the space beside them) go; words, matched pairs and apostrophes stay.
 */
export function dropUnmatchedQuotes(text: string): string {
  const chars = [...text];
  const drop = new Set<number>();
  const open: number[] = [];
  const single: number[] = [];
  chars.forEach((c, i) => {
    if (c === "“") open.push(i);
    else if (c === "”") { if (open.pop() === undefined) drop.add(i); }
    else if (c === "‘") single.push(i);
    // ’ is also the apostrophe: it closes a quote only when no letter follows.
    else if (c === "’" && single.length && !/\p{L}/u.test(chars[i + 1] ?? "")) single.pop();
  });
  for (const i of [...open, ...single]) drop.add(i);
  if (!drop.size) return text;
  return chars.filter((_, i) => !drop.has(i)).join("").replace(/ {2,}/g, " ").trim();
}

/** Straight apostrophes become curly, as in the verses. */
export const curlyApostrophes = (text: string) => text.replace(/'/g, "’");

/**
 * Gives every verse the same punctuation: starts with a capital, ends as a sentence, and uses
 * double quotation marks for speech. Only punctuation and the first letter change, never words.
 */
export function tidyVerse(text: string): string {
  let t = dropUnmatchedQuotes(curlyApostrophes(text));
  if (!t.includes("“")) t = t.replace(/‘(.*?)’(?!\p{L})/gu, "“$1”");
  // Speech that is the whole verse needs no marks; most of these verses have none.
  t = t.replace(/^“([^“”]*)”$/, "$1");
  t = t.replace(/^([“‘]*)(\p{Ll})/u, (_, marks: string, letter: string) => marks + letter.toUpperCase());
  return t.replace(/[,;:](?=[”’]*$)/, ".").replace(/([\p{L}\p{N}])([”’]*)$/u, "$1.$2");
}

/** Returns the quotes, or every problem found. Wording is kept as supplied; punctuation is tidied. */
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
    return { ...q, code: `LIB-${q.code}`, quote: curlyApostrophes(q.quote), verse_text: tidyVerse(q.verse_text) };
  });
  if (!quotes.length) problems.push("No quotes found.");
  return { quotes, problems };
}
