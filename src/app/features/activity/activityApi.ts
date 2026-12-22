import { doc, increment, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../../../config/firebase";

export type ActivityKind = "note" | "video" | "recording";

export interface ActivityItemMeta {
  kind: ActivityKind;
  itemId: string;
  title: string;
  subject?: string;
  batchId?: string;
  /** Total length in seconds when known (videos). */
  durationSec?: number;
}

export interface ActivityWho {
  uid: string;
  studentRecordId?: string;
}

/** One doc per student per item: studentActivity/{uid}_{kind}_{itemId}. */
export const activityDocId = (uid: string, kind: ActivityKind, itemId: string) =>
  `${uid}_${kind}_${itemId}`;

function base(who: ActivityWho, meta: ActivityItemMeta) {
  return {
    uid: who.uid,
    studentRecordId: who.studentRecordId || "",
    kind: meta.kind,
    itemId: meta.itemId,
    title: (meta.title || "").slice(0, 200),
    subject: meta.subject || "",
    batchId: meta.batchId || "",
    lastAt: new Date().toISOString(),
    lastAtServer: serverTimestamp(),
  };
}

/** A note / PDF was opened. */
export async function trackNoteView(who: ActivityWho, meta: ActivityItemMeta): Promise<void> {
  try {
    await setDoc(
      doc(db, "studentActivity", activityDocId(who.uid, meta.kind, meta.itemId)),
      { ...base(who, meta), views: increment(1), watchedSeconds: increment(0) },
      { merge: true },
    );
  } catch (e) {
    // Tracking must never get in the way of studying.
    console.warn("Could not record activity", e);
  }
}

/** Add watched seconds for a video / recording (rules cap one write at 10 minutes). */
export async function trackWatchSeconds(
  who: ActivityWho,
  meta: ActivityItemMeta,
  seconds: number,
): Promise<void> {
  const s = Math.min(600, Math.floor(seconds));
  if (s <= 0) return;
  try {
    await setDoc(
      doc(db, "studentActivity", activityDocId(who.uid, meta.kind, meta.itemId)),
      {
        ...base(who, meta),
        watchedSeconds: increment(s),
        views: increment(0),
        ...(meta.durationSec ? { durationSec: Math.round(meta.durationSec) } : {}),
      },
      { merge: true },
    );
  } catch (e) {
    console.warn("Could not record watch time", e);
  }
}
