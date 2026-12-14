import {
  collection,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../../../config/firebase";
import type { MonitorFrame, MonitorSession } from "./monitorTypes";

/** Prefix of the text encoded in the laptop's QR code; the phone app checks it. */
export const MONITOR_QR_PREFIX = "KAMON1";

export function monitorDocId(testId: string, uid: string): string {
  return `${testId}_${uid}`;
}

function monitorRef(testId: string, uid: string) {
  return doc(db, "monitorSessions", monitorDocId(testId, uid));
}

function newPairToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Text placed in the QR code. Test ids are Firestore auto-ids, so ":" is safe. */
export function buildMonitorQrPayload(testId: string, pairToken: string): string {
  return `${MONITOR_QR_PREFIX}:${testId}:${pairToken}`;
}

/**
 * Creates the pairing document the first time, and reuses it afterwards so a
 * page refresh mid-test keeps the already-connected phone. A pairing that was
 * "ended" (previous attempt finished) is reset with a fresh token.
 */
export async function ensureMonitorPairing(params: {
  testId: string;
  uid: string;
  studentName: string;
  batchId?: string;
}): Promise<void> {
  const { testId, uid, studentName, batchId } = params;
  const ref = monitorRef(testId, uid);
  const now = new Date().toISOString();
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    const fresh: Omit<MonitorSession, "id"> = {
      testId,
      uid,
      studentName,
      pairToken: newPairToken(),
      status: "waiting",
      pairingCreatedAt: now,
      ...(batchId ? { batchId } : {}),
    };
    await setDoc(ref, fresh);
    return;
  }

  if ((snap.data() as MonitorSession).status === "ended") {
    await updateDoc(ref, {
      pairToken: newPairToken(),
      status: "waiting",
      pairingCreatedAt: now,
      studentName,
      endedAt: deleteField(),
      pairedAt: deleteField(),
      phoneDevice: deleteField(),
      phoneState: deleteField(),
      lastHeartbeatServer: deleteField(),
    });
  }
}

/** Laptop side: closes the pairing when the test is submitted or time is up. */
export async function endMonitorSession(testId: string, uid: string): Promise<void> {
  try {
    await updateDoc(monitorRef(testId, uid), {
      status: "ended",
      endedAt: new Date().toISOString(),
    });
  } catch (err) {
    // Not paired (or monitoring off) — nothing to close.
    console.warn("[monitor] Could not end monitor session", err);
  }
}

export function subscribeMonitorSession(
  testId: string,
  uid: string,
  onData: (session: MonitorSession | null) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    monitorRef(testId, uid),
    (snap) =>
      onData(snap.exists() ? ({ id: snap.id, ...snap.data() } as MonitorSession) : null),
    (err) => {
      console.error("[monitor] Session subscribe error", err);
      onError?.(err);
    },
  );
}

/** Admin: every pairing of one test (live monitoring list). */
export function subscribeMonitorSessionsForTest(
  testId: string,
  onData: (sessions: MonitorSession[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    query(collection(db, "monitorSessions"), where("testId", "==", testId)),
    (snap) =>
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MonitorSession)),
    (err) => {
      console.error("[monitor] Test sessions subscribe error", err);
      onError?.(err);
    },
  );
}

/** Admin: newest still image from one student's phone. */
export function subscribeMonitorFrame(
  sessionId: string,
  onData: (frame: MonitorFrame | null) => void,
): () => void {
  return onSnapshot(
    doc(db, "monitorSessions", sessionId, "frames", "latest"),
    (snap) => onData(snap.exists() ? (snap.data() as MonitorFrame) : null),
    () => onData(null),
  );
}
