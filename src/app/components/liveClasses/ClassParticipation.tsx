import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { MessageSquare, Send, Users } from "lucide-react";
import {
  addDoc, collection, doc, limit, onSnapshot, orderBy, query,
  serverTimestamp, setDoc, updateDoc,
} from "firebase/firestore";
import { db } from "../../../config/firebase";

type RoomUser = { uid: string; name: string };
type JoinStatus = "pending" | "admitted" | "denied";
type JoinRequest = { id: string; name: string; run: string; status: JoinStatus };
type Comment = { id: string; uid: string; name: string; text: string };

const requests = (id: string) => collection(db, "liveClasses", id, "joinRequests");
const comments = (id: string) => collection(db, "liveClasses", id, "comments");

export function ClassLobby({ classId, run, user, children }: {
  classId: string; run: string; user: RoomUser; children: ReactNode;
}) {
  const [status, setStatus] = useState<JoinStatus | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => onSnapshot(doc(requests(classId), user.uid), (snap) => {
    const entry = snap.data();
    setStatus(entry?.run === run ? entry.status : null);
  }, () => setError("Could not load your join request.")), [classId, run, user.uid]);

  async function requestAccess() {
    setBusy(true);
    setError("");
    try {
      await setDoc(doc(requests(classId), user.uid), {
        run, name: user.name.slice(0, 120), status: "pending",
      });
    } catch {
      setError("Could not send your join request. Check your connection and class enrollment.");
    } finally {
      setBusy(false);
    }
  }

  if (status === "admitted") return <>{children}</>;
  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 p-6 text-slate-100">
      <section className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-6">
        <Users aria-hidden="true" className="text-cyan-300" />
        <h1 className="text-xl font-semibold">Class lobby</h1>
        <p role="status" className="text-sm text-slate-300">
          {status === undefined ? "Checking your request…" : status === "pending"
            ? "Waiting for a host to admit you." : status === "denied"
            ? "A host declined your request for this session." : "Ask a host to let you into the class."}
        </p>
        {status === null && <button type="button" disabled={busy} onClick={requestAccess}
          className="rounded-lg bg-cyan-300 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50">
          {busy ? "Sending…" : "Request to join"}
        </button>}
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      </section>
    </main>
  );
}

export function ClassJoinRequests({ classId, run }: { classId: string; run: string }) {
  const [waiting, setWaiting] = useState<JoinRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => onSnapshot(requests(classId), (snap) => {
    setWaiting(snap.docs.map((item) => ({ ...item.data(), id: item.id }) as JoinRequest)
      .filter((item) => item.run === run && item.status === "pending"));
  }, () => setError("Could not load join requests.")), [classId, run]);

  async function decide(id: string, status: "admitted" | "denied") {
    setBusy(id);
    setError("");
    try {
      await updateDoc(doc(requests(classId), id), { status });
    } catch {
      setError("Could not update that request. It may have already been handled.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-slate-100">
      <h2 className="flex items-center gap-2 font-semibold">
        <Users size={18} className="text-cyan-300" /> Waiting to join ({waiting.length})
      </h2>
      {waiting.length === 0 && <p className="text-sm text-slate-300">No pending requests</p>}
      {waiting.map(({ id, name }) => (
        <div key={id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-800 p-2 text-sm">
          <span className="min-w-0 flex-1 break-words">{name}</span>
          <button type="button" disabled={busy !== null} onClick={() => decide(id, "admitted")}
            className="rounded-md bg-cyan-300 px-2 py-1 font-semibold text-slate-950">Admit</button>
          <button type="button" disabled={busy !== null} onClick={() => decide(id, "denied")}
            className="rounded-md border border-slate-500 px-2 py-1">Deny</button>
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    </section>
  );
}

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
