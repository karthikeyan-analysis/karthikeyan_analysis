import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
} from "firebase/firestore";
import { db } from "../../../config/firebase";

export const FEEDBACK_COLLECTION = "testFeedback";

/**
 * Only tests finished after this moment are asked about, so students aren't
 * chased for feedback on old tests. Turning the form on again moves it forward.
 */
const FEATURE_START = "2026-12-12T00:00:00.000Z";

export const DIFFICULTY_OPTIONS = ["Easy", "Moderate", "Hard"] as const;
export type Difficulty = (typeof DIFFICULTY_OPTIONS)[number];

export interface FeedbackSettings {
  enabled: boolean;
  enabledAt: string;
}

export interface TestFeedback {
  id: string;
  testId: string;
  testTitle: string;
  studentUid: string;
  studentName: string;
  studentId: string;
  email: string;
  isGuest: boolean;
  rating: number;
  difficulty: Difficulty | "";
  comment: string;
  submittedAt: string;
}

// Its own collection: only admins may write here (see firestore.rules).
const settingsRef = () => doc(db, "appSettings", "testFeedback");

export async function getFeedbackSettings(): Promise<FeedbackSettings> {
  const snap = await getDoc(settingsRef());
  const data = snap.data() as Partial<FeedbackSettings> | undefined;
  return {
    enabled: data?.enabled !== false,
    enabledAt: data?.enabledAt || FEATURE_START,
  };
}

export async function setFeedbackEnabled(enabled: boolean) {
  await setDoc(
    settingsRef(),
    enabled ? { enabled, enabledAt: new Date().toISOString() } : { enabled },
    { merge: true },
  );
}

/** One response per attempt, so a re-taken test is asked about again. */
export function feedbackId(testId: string, uid: string, startedAt?: string) {
  return `${testId}_${uid}_${Date.parse(startedAt || "") || 0}`;
}

export async function hasFeedback(id: string): Promise<boolean> {
  return (await getDoc(doc(db, FEEDBACK_COLLECTION, id))).exists();
}

export async function submitFeedback({ id, ...data }: TestFeedback) {
  await setDoc(doc(db, FEEDBACK_COLLECTION, id), data);
}

export async function listFeedback(): Promise<TestFeedback[]> {
  const snap = await getDocs(
    query(collection(db, FEEDBACK_COLLECTION), orderBy("submittedAt", "desc")),
  );
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<TestFeedback, "id">),
  }));
}

export async function deleteFeedback(id: string) {
  await deleteDoc(doc(db, FEEDBACK_COLLECTION, id));
}
