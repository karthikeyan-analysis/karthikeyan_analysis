/** The admin's reusable questions (collection `questionBank`, admin-only by rules). */
import { collection, deleteDoc, doc, getDocs, writeBatch } from "firebase/firestore";
import * as XLSX from "xlsx";
import { db } from "../../../config/firebase";
import { QUESTION_SHEET_HEADERS, parseQuestionRows, type SheetParseResult } from "./questionRows";

export interface BankQuestion {
  id: string;
  subject: string;
  topic: string;
  text: string;
  imageUrl?: string;
  options: string[];
  correctIndex: number | null;
  explanation?: string;
  marks: number;
  createdAt: string;
}

const col = () => collection(db, "questionBank");

export async function listBankQuestions(): Promise<BankQuestion[]> {
  const snap = await getDocs(col());
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as BankQuestion)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveBankQuestions(items: (Omit<BankQuestion, "id" | "createdAt"> & { id?: string; createdAt?: string })[]) {
  const now = new Date().toISOString();
  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(db);
    for (const { id, ...q } of items.slice(i, i + 400)) {
      const data = JSON.parse(JSON.stringify({ ...q, createdAt: q.createdAt || now }));
      batch.set(id ? doc(col(), id) : doc(col()), data);
    }
    await batch.commit();
  }
}

export async function deleteBankQuestion(id: string) {
  await deleteDoc(doc(col(), id));
}

export async function readQuestionSheet(file: File): Promise<SheetParseResult> {
  const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) return { questions: [], errors: ["The file has no sheet."] };
  return parseQuestionRows(XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" }));
}

export function downloadQuestionTemplate() {
  const sheet = XLSX.utils.aoa_to_sheet([
    [...QUESTION_SHEET_HEADERS],
    ["What is the mean of 2, 4 and 6?", "2", "3", "4", "6", "Answer not known", "C", 1, "(2+4+6)/3 = 4", "Statistics", "Central Tendency"],
  ]);
  sheet["!cols"] = QUESTION_SHEET_HEADERS.map((h) => ({ wch: h === "Question" ? 60 : 18 }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Questions");
  XLSX.writeFile(book, "question-upload-template.xlsx");
}
