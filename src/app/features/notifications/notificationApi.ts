import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp } from "firebase/firestore";
import { db } from "../../../config/firebase";

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  /** Empty = every batch. */
  batchIds: string[];
  createdAt: string;
  createdByName?: string;
}

export function visibleNotifications(list: AppNotification[], batchIds: string[]): AppNotification[] {
  return list.filter((n) => !n.batchIds?.length || n.batchIds.some((b) => batchIds.includes(b)));
}

export function subscribeNotifications(onData: (rows: AppNotification[]) => void) {
  return onSnapshot(
    collection(db, "notifications"),
    (snap) =>
      onData(
        snap.docs
          .map((d) => ({ id: d.id, batchIds: [], ...d.data() }) as AppNotification)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      ),
    () => onData([]),
  );
}

export async function postNotification(n: { title: string; body: string; batchIds: string[]; createdByName?: string }) {
  await addDoc(collection(db, "notifications"), {
    ...n,
    createdAt: new Date().toISOString(),
    createdAtServer: serverTimestamp(),
  });
}

export async function deleteNotification(id: string) {
  await deleteDoc(doc(db, "notifications", id));
}
