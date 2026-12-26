/**
 * Mentor accounts and the records around them. A mentor is a separate role:
 * the Firestore rules (not just the screens) limit them to their subjects and
 * batches, record who uploaded/evaluated what, and stop them deleting.
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { deleteObject, ref } from "firebase/storage";
import { db, functions, storage } from "../../../config/firebase";

export const MENTOR_EMAIL_DOMAIN = "mentor.karthikeyananalysis.app";

/** Mentors type a username; Firebase Auth needs an email. */
export function mentorLoginEmail(usernameOrEmail: string): string {
  const v = usernameOrEmail.trim().toLowerCase();
  return v.includes("@") ? v : `${v}@${MENTOR_EMAIL_DOMAIN}`;
}

export interface Mentor {
  uid: string;
  name: string;
  username: string;
  email: string;
  subjects: string[];
  batchIds: string[];
  active: boolean;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  itemType: string;
  itemTitle: string;
  batchId?: string;
  subject?: string;
  at: string;
}

export interface DeleteRequest {
  id: string;
  mentorUid: string;
  mentorName: string;
  itemType: "content" | "video" | "worksheet";
  itemId: string;
  itemTitle: string;
  reason?: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  decidedAt?: string;
}

export interface MonitorFlag {
  id: string;
  testId: string;
  testTitle?: string;
  studentUid: string;
  studentName: string;
  reason: string;
  byUid: string;
  byName: string;
  at: string;
}

export function subscribeMentors(onData: (rows: Mentor[]) => void, onError?: (e: Error) => void) {
  return onSnapshot(
    collection(db, "mentors"),
    (snap) =>
      onData(snap.docs.map((d) => ({ uid: d.id, ...d.data() }) as Mentor).sort((a, b) => a.name.localeCompare(b.name))),
    (e) => onError?.(e),
  );
}

export async function getMentor(uid: string): Promise<Mentor | null> {
  const snap = await getDoc(doc(db, "mentors", uid));
  return snap.exists() ? ({ uid: snap.id, ...snap.data() } as Mentor) : null;
}

export async function createMentor(input: { name: string; username: string; password: string; subjects: string[]; batchIds: string[] }) {
  const call = httpsCallable<typeof input, { uid: string; username: string; password: string }>(functions, "createMentor");
  return (await call(input)).data;
}

export async function setMentorActive(uid: string, active: boolean) {
  await httpsCallable(functions, "setMentorActive")({ uid, active });
}

export async function resetMentorPassword(uid: string, password: string) {
  const call = httpsCallable<{ uid: string; password: string }, { username: string; password: string }>(functions, "resetMentorPassword");
  return (await call({ uid, password })).data;
}

/** Admin changes what a mentor is assigned to. The rules apply it immediately. */
export async function updateMentorAssignment(uid: string, patch: { name?: string; subjects: string[]; batchIds: string[] }) {
  await updateDoc(doc(db, "mentors", uid), { ...patch, updatedAt: new Date().toISOString() });
}

export async function listAuditEntries(): Promise<AuditEntry[]> {
  const snap = await getDocs(collection(db, "auditLogs"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AuditEntry).sort((a, b) => b.at.localeCompare(a.at));
}

export function subscribeDeleteRequests(onData: (rows: DeleteRequest[]) => void) {
  return onSnapshot(
    collection(db, "deleteRequests"),
    (snap) =>
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DeleteRequest).sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
    () => onData([]),
  );
}

export function subscribePendingDeleteRequests(onData: (rows: DeleteRequest[]) => void) {
  return onSnapshot(
    query(collection(db, "deleteRequests"), where("status", "==", "pending")),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DeleteRequest)),
    () => onData([]),
  );
}

export async function listMonitorFlags(): Promise<MonitorFlag[]> {
  const snap = await getDocs(collection(db, "monitorFlags"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MonitorFlag).sort((a, b) => b.at.localeCompare(a.at));
}

/** Admin approves (the item is deleted) or rejects a mentor's delete request. */
export async function decideDeleteRequest(req: DeleteRequest, approve: boolean, adminUid: string) {
  if (approve) {
    const col = req.itemType === "content" ? "content" : req.itemType === "video" ? "videos" : "worksheets";
    const itemRef = doc(db, col, req.itemId);
    const data = (await getDoc(itemRef)).data();
    const fileUrl = (data?.fileUrl || data?.videoUrl) as string | undefined;
    await deleteDoc(itemRef);
    if (fileUrl) await deleteObject(ref(storage, fileUrl)).catch(() => {});
  }
  await updateDoc(doc(db, "deleteRequests", req.id), {
    status: approve ? "approved" : "rejected",
    decidedBy: adminUid,
    decidedAt: new Date().toISOString(),
    decidedAtServer: serverTimestamp(),
  });
}

/** Admin's own actions can be logged too, so the trail reads as one list. */
export async function writeAudit(entry: Omit<AuditEntry, "id" | "at">) {
  await addDoc(collection(db, "auditLogs"), { ...entry, at: new Date().toISOString(), atServer: serverTimestamp() });
}
