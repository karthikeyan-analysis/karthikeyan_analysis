import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageSquare, Send } from "lucide-react";
import {
  addDoc, collection, limit, onSnapshot, orderBy, query,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../../../config/firebase";

type RoomUser = { uid: string; name: string };
type Comment = { id: string; uid: string; name: string; text: string };

const comments = (id: string) => collection(db, "liveClasses", id, "comments");

export function ClassComments({ classId, user }: { classId: string; user: RoomUser }) {
  const [rows, setRows] = useState<Comment[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const log = useRef<HTMLUListElement>(null);
  useEffect(() => onSnapshot(query(comments(classId), orderBy("createdAt", "desc"), limit(100)),
    (snap) => setRows(snap.docs.map((item) => ({ ...item.data(), id: item.id }) as Comment).reverse()),
    () => setError("Could not load class comments.")), [classId]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [rows]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    try {
      await addDoc(comments(classId), {
        uid: user.uid, name: user.name.slice(0, 120), text, createdAt: serverTimestamp(),
      });
      setDraft("");
    } catch {
      setError("Could not send your comment. Try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-slate-100">
      <h2 className="flex items-center gap-2 font-semibold">
        <MessageSquare size={18} className="text-cyan-300" /> Class comments
      </h2>
      <ul ref={log} role="log" aria-label="Class comments" className="max-h-64 space-y-2 overflow-y-auto text-sm">
        {rows.length === 0 && <li className="text-slate-300">No comments yet</li>}
        {rows.map((row) => <li key={row.id} className="rounded-lg bg-slate-800 p-2">
          <strong>{row.name}</strong>
          <p className="whitespace-pre-wrap break-words text-slate-200">{row.text}</p>
        </li>)}
      </ul>
      <form onSubmit={send} className="flex gap-2">
        <input aria-label="Comment to everyone" placeholder="Comment to everyone" value={draft}
          onChange={(event) => setDraft(event.target.value)} maxLength={1000} disabled={sending}
          className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm" />
        <button aria-label="Send comment" disabled={sending || !draft.trim()}
          className="rounded-lg bg-cyan-300 p-2 text-slate-950 disabled:opacity-50"><Send size={18} /></button>
      </form>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    </section>
  );
}
