import { collection, doc, runTransaction, setDoc } from "firebase/firestore";
import { db } from "../../../config/firebase";
import type { PublicStudent } from "../../context/PublicAuthContext";

/**
 * "PAPER-II (SYLLABUS CODE: 564) – PG STANDARD" mock test.
 *
 * Uses the same registration form as the main public CBT form, but the forms
 * are stored in their own collection so the two lists never mix.
 */

export const PG564_COLLECTION = "publicCBTStudentsPG564";
export const PG564_COUNTER_DOC = "pg564Counter"; // lives in publicCBTMeta
export const PG564_REGISTER_PATH = "/public/register-pg564";
export const PG564_TICKET_PATH = "/public/pg564-hall-ticket";

export const PG564_TEST_NAME = "PAPER-II (SYLLABUS CODE: 564) PG STANDARD";

export const PG564_SCHEDULE = [
  {
    date: "13.12.2026",
    mockTest: "PAPER-II (SYLLABUS CODE: 564) PG STANDARD",
    time: "10.00 AM to 01.00 PM",
    questions: 200,
  },
];

export type PG564Student = Omit<PublicStudent, "activeSessionToken">;
export type PG564FormData = Omit<
  PG564Student,
  "id" | "username" | "passcode" | "registeredAt"
>;

function generatePasscode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join("");
}

export async function registerPG564Student(
  data: PG564FormData,
): Promise<{ id: string; username: string; passcode: string }> {
  const counterRef = doc(db, "publicCBTMeta", PG564_COUNTER_DOC);
  let count = 1;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    count = snap.exists() ? (snap.data().count as number) + 1 : 1;
    tx.set(counterRef, { count });
  });

  const username = `PG564${String(count).padStart(3, "0")}`;
  const passcode = generatePasscode();

  // Firestore rejects `undefined`, so drop empty optional fields.
  const clean = Object.fromEntries(
    Object.entries(data).filter(
      ([, v]) => v !== undefined && v !== null && v !== "",
    ),
  );

  const docRef = doc(collection(db, PG564_COLLECTION));
  await setDoc(docRef, {
    ...clean,
    username,
    passcode,
    registeredAt: new Date().toISOString(),
  });

  return { id: docRef.id, username, passcode };
}
