import { describe, expect, it } from "vitest";
import { dropUnmatchedQuotes, parseCsv, readQuotes, tidyVerse } from "@/lib/quotes-csv";

// Fictional rows only; the owner's file stays out of the repository.
const HEAD = "id,theme,reference,translation,verse,daily_reminder,takeaway";

describe("quote file", () => {
  it("reads quoted commas, doubled quotes, line breaks and a BOM", () => {
    expect(parseCsv('\uFEFFa,b\r\n"one, two","say ""hi""\nthere"\r\n\r\nlast,')).toEqual([["a", "b"], ["one, two", 'say "hi"\nthere'], ["last", ""]]);
    expect(() => parseCsv('a,"open')).toThrow(/quoted/);
  });

  it("maps the columns and drops the unmatched quotation mark", () => {
    const { quotes, problems } = readQuotes(`${HEAD}\nT1,Courage,Fixture 1:1,World English Bible,"“Fixture verse, unclosed.",ignored,Fixture takeaway.`);
    expect(problems).toEqual([]);
    expect(quotes).toEqual([{ code: "LIB-T1", theme: "Courage", quote: "Fixture takeaway.", verse_reference: "Fixture 1:1", verse_text: "Fixture verse, unclosed.", translation: "World English Bible" }]);
  });

  it("removes only quotation marks without a partner", () => {
    expect(dropUnmatchedQuotes("“ ‘One. “ ‘Two won’t.")).toBe("One. Two won’t.");
    expect(dropUnmatchedQuotes("He said, ‘Give.’ ”")).toBe("He said, ‘Give.’");
    expect(dropUnmatchedQuotes("The end.”")).toBe("The end.");
    for (const ok of ["Say “yes” or ‘no.’ It’s the workers’ day.", "Plain."]) expect(dropUnmatchedQuotes(ok)).toBe(ok);
  });

  it("gives every verse the same punctuation without changing words", () => {
    expect(tidyVerse("for we walk, and don't stop;")).toBe("For we walk, and don’t stop.");
    expect(tidyVerse("he said, ‘It’s the farm’s day.’ ”")).toBe("He said, “It’s the farm’s day.”");
    expect(tidyVerse("Let your ‘Yes’ be ‘Yes’:")).toBe("Let your “Yes” be “Yes”.");
    expect(tidyVerse("“Be still.”")).toBe("Be still.");
    for (const ok of ["Who is this?", "You say, “My power did it.”", "“A,” he said, “is ‘B.’”"]) expect(tidyVerse(ok)).toBe(ok);
  });

  it("reports every problem with its row", () => {
    expect(readQuotes("id,theme\n1,x").problems[0]).toMatch(/Missing column: takeaway, reference, verse, translation/);
    const { problems } = readQuotes(`${HEAD}\nT1,A,R,W,V,,${"x".repeat(301)}\nT1,A,,W,V,,ok`);
    expect(problems).toEqual(["Row 2: takeaway is over 300 characters.", "Row 3: reference is empty.", "Row 3: id T1 is used twice."]);
    expect(readQuotes(HEAD).problems).toEqual(["No quotes found."]);
  });
});
