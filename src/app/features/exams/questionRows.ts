/**
 * Questions typed in bulk: the Excel upload on Step 2 and the Question Bank use
 * the same sheet layout. Pure, no I/O.
 */
export const OPTION_LETTERS = ["A", "B", "C", "D", "E"] as const;

/** Option E on every question in the client's format. */
export const NOT_KNOWN_OPTION = "Answer not known";

export const QUESTION_SHEET_HEADERS = [
  "Question",
  "Option A",
  "Option B",
  "Option C",
  "Option D",
  "Option E",
  "Correct Answer",
  "Marks",
  "Explanation",
  "Subject",
  "Topic",
] as const;

export interface SheetQuestion {
  text: string;
  options: string[];
  /** null when the sheet leaves the answer blank. */
  correctIndex: number | null;
  marks: number | null;
  explanation: string;
  subject: string;
  topic: string;
}

export interface SheetParseResult {
  questions: SheetQuestion[];
  errors: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

const ALIASES: Record<string, string[]> = {
  text: ["question", "questiontext"],
  a: ["optiona", "a"],
  b: ["optionb", "b"],
  c: ["optionc", "c"],
  d: ["optiond", "d"],
  e: ["optione", "e"],
  answer: ["correctanswer", "answer", "correct", "correctoption", "key"],
  marks: ["marks", "mark"],
  explanation: ["explanation"],
  subject: ["subject"],
  topic: ["topic"],
};

/**
 * `rows` is the sheet as arrays, header row first. Blank rows are skipped; a
 * row with a problem is reported by its sheet row number and left out.
 */
export function parseQuestionRows(rows: unknown[][]): SheetParseResult {
  const errors: string[] = [];
  const questions: SheetQuestion[] = [];
  const cells = (row: unknown[]) => row.map((c) => (c == null ? "" : String(c).trim()));

  if (!rows.length) return { questions, errors: ["The sheet is empty."] };
  const header = cells(rows[0]).map(norm);
  const column = (key: string) => header.findIndex((h) => ALIASES[key].includes(h));
  const col = Object.fromEntries(Object.keys(ALIASES).map((k) => [k, column(k)])) as Record<string, number>;
  if (col.text < 0 || col.a < 0 || col.b < 0) {
    return { questions, errors: ['The first row must have the headings "Question", "Option A", "Option B", …'] };
  }

  rows.slice(1).forEach((raw, i) => {
    const row = cells(raw);
    if (!row.some(Boolean)) return;
    const line = i + 2;
    const get = (key: string) => (col[key] >= 0 ? row[col[key]] || "" : "");

    const text = get("text");
    if (!text) return void errors.push(`Row ${line}: the question is empty.`);

    const options = ["a", "b", "c", "d", "e"].map(get);
    if (!options[4]) options[4] = NOT_KNOWN_OPTION;
    // Only trailing options may be blank, or the answer letters would shift.
    const filled = options.slice(0, 4).filter(Boolean).length;
    if (filled < 2 || options.slice(0, filled).some((o) => !o)) {
      return void errors.push(`Row ${line}: fill options in order, at least A and B.`);
    }
    const kept = [...options.slice(0, filled), options[4]];

    const answer = get("answer").toUpperCase().replace(/[^A-E1-5]/g, "");
    let correctIndex: number | null = null;
    if (answer) {
      const at = /^[1-5]$/.test(answer) ? Number(answer) - 1 : OPTION_LETTERS.indexOf(answer as "A");
      if (at === 4) correctIndex = kept.length - 1;
      else if (at >= 0 && at < filled) correctIndex = at;
      else return void errors.push(`Row ${line}: "Correct Answer" points to an empty option.`);
    } else if (get("answer")) {
      return void errors.push(`Row ${line}: "Correct Answer" must be A, B, C, D or E.`);
    }

    const marks = Number(get("marks"));
    questions.push({
      text,
      options: kept,
      correctIndex,
      marks: marks > 0 ? marks : null,
      explanation: get("explanation"),
      subject: get("subject"),
      topic: get("topic"),
    });
  });

  return { questions, errors };
}
