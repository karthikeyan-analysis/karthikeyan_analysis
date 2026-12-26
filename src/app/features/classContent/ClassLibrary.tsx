/**
 * Admin side of the subject-wise "Class Notes" and "Class Recordings" screens:
 * subject cards, a class-by-class list and the upload form.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { getDownloadURL, ref as storageRef, uploadBytesResumable } from "firebase/storage";
import {
  BarChart3,
  BookOpen,
  Calculator,
  ChevronRight,
  Coins,
  Eye,
  FileText,
  FolderOpen,
  Pencil,
  Play,
  PlayCircle,
  Search,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import { storage } from "../../../config/firebase";
import { useData } from "../../context/DataContext";
import { useAuth } from "../../context/AuthContext";
import { KaButton, KaEmpty, KaField, KaPanel, KaPills, kaInput } from "../../components/ka/ui";
import { classLabel, filterClasses, formatRecordingLength, groupBySubject, numberClasses, subjectOf } from "./classContentUtils";
import { CORE_SUBJECTS, subjectOptions } from "./subjects";
import { dayKey } from "../portal/calendarUtils";
import { cn } from "../../components/ui/utils";

export type LibraryKind = "notes" | "recordings";

interface LibraryItem {
  id: string;
  title: string;
  description: string;
  subject?: string;
  batchId?: string;
  topic?: string;
  classNo?: number;
  classDate?: string;
  uploadDate: string;
  uploadedByName?: string;
  duration?: string;
  url?: string;
}

const emptyForm = (batchId: string, subject: string) => ({
  batchId,
  subject,
  classNo: "",
  classDate: dayKey(new Date()),
  topic: "",
  description: "",
  file: null as File | null,
});

const SUBJECT_STYLE: Record<string, { icon: typeof BarChart3; card: string; icon_: string }> = {
  Statistics: { icon: BarChart3, card: "bg-[#EAF2FF] border-[#CFE0FF]", icon_: "text-[#1D5FD6]" },
  Economics: { icon: Coins, card: "bg-[#EAF9EF] border-[#C9EED6]", icon_: "text-[#F59E0B]" },
  Mathematics: { icon: Calculator, card: "bg-[#F3EEFF] border-[#DFD2FF]", icon_: "text-[#6D28D9]" },
};
const styleFor = (subject: string) => SUBJECT_STYLE[subject] || { icon: BookOpen, card: "bg-[#FFF6E5] border-[#FBE3B0]", icon_: "text-[#B45309]" };

const shortDate = (iso: string) => {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

function readVideoLength(file: File): Promise<string> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (value: string) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.preload = "metadata";
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? formatRecordingLength(video.duration) : "");
    video.onerror = () => done("");
    video.src = url;
  });
}

export default function ClassLibrary({ kind }: { kind: LibraryKind }) {
  const notes = kind === "notes";
  const { batches, content, videos, addContent, addVideo, updateContent, updateVideo, deleteContent, deleteVideo } = useData();
  const { user } = useAuth();
  const [batchFilter, setBatchFilter] = useState("all");
  const [subject, setSubject] = useState("Statistics");
  const [tab, setTab] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(() => emptyForm("", "Statistics"));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [playing, setPlaying] = useState<LibraryItem | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const items: LibraryItem[] = useMemo(() => {
    const rows: LibraryItem[] = notes
      ? content.map((c) => ({ ...c, url: c.fileUrl }))
      : videos.map((v) => ({ ...v, url: v.videoUrl, duration: v.duration && v.duration !== "00:00" ? v.duration : "" }));
    return batchFilter === "all" ? rows : rows.filter((r) => r.batchId === batchFilter);
  }, [notes, content, videos, batchFilter]);

  const preferred = useMemo(() => subjectOptions(batches, batchFilter === "all" ? undefined : [batchFilter]), [batches, batchFilter]);
  const groups = useMemo(() => groupBySubject(items, preferred), [items, preferred]);
  const cards = useMemo(() => {
    const names = [...CORE_SUBJECTS, ...groups.map((g) => g.subject).filter((s) => !CORE_SUBJECTS.includes(s))];
    return names.map((name) => ({ subject: name, total: groups.find((g) => g.subject === name)?.total || 0 }));
  }, [groups]);

  const numbered = useMemo(() => numberClasses(items.filter((i) => subjectOf(i) === subject)), [items, subject]);
  const rows = filterClasses(numbered, tab === "recent" ? "recent" : "all", search, new Set(), Date.now());
  const formSubjects = useMemo(() => subjectOptions(batches, form.batchId ? [form.batchId] : undefined), [batches, form.batchId]);
  const nextClassNo = useMemo(() => {
    const same = (notes ? content : videos).filter((i) => i.batchId === form.batchId && subjectOf(i) === form.subject);
    return numberClasses(same).reduce((max, r) => Math.max(max, r.classNo), 0) + 1;
  }, [notes, content, videos, form.batchId, form.subject]);

  useEffect(() => {
    if (!form.batchId && batches.length) setForm((f) => ({ ...f, batchId: batches[0].id }));
  }, [batches, form.batchId]);

  const reset = () => {
    setEditingId(null);
    setForm(emptyForm(form.batchId, subject));
    if (fileInput.current) fileInput.current.value = "";
  };

  const startEdit = (i: LibraryItem, classNo: number) => {
    setEditingId(i.id);
    setForm({
      batchId: i.batchId || "",
      subject: subjectOf(i),
      classNo: String(classNo),
      classDate: i.classDate || i.uploadDate,
      topic: i.topic || i.title,
      description: i.description || "",
      file: null,
    });
  };

  const upload = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-90);
      const task = uploadBytesResumable(storageRef(storage, `${notes ? "content" : "videos"}/${Date.now()}-${safe}`), file, {
        contentType: file.type || (notes ? "application/pdf" : "video/mp4"),
        cacheControl: "public,max-age=31536000",
      });
      task.on(
        "state_changed",
        (s) => setProgress(Math.round((s.bytesTransferred / Math.max(1, s.totalBytes)) * 100)),
        reject,
        () => void getDownloadURL(task.snapshot.ref).then(resolve, reject),
      );
    });

  const submit = async () => {
    const topic = form.topic.trim();
    const classNo = form.classNo ? Number(form.classNo) : nextClassNo;
    if (!form.batchId) return toast.error("Choose a batch.");
    if (!form.subject) return toast.error("Choose a subject.");
    if (!(classNo >= 1) || !Number.isInteger(classNo)) return toast.error("Class number must be 1 or more.");
    if (!form.classDate) return toast.error("Choose the class date.");
    if (!topic) return toast.error("Enter the topic.");
    if (!editingId && !form.file) return toast.error(notes ? "Choose the notes file." : "Choose the recording file.");

    const fields = { title: topic, topic, classNo, classDate: form.classDate, description: form.description.trim() };
    try {
      if (editingId) {
        await (notes ? updateContent : updateVideo)(editingId, { ...fields, subject: form.subject, batchId: form.batchId });
        toast.success("Saved");
      } else {
        const file = form.file!;
        const length = notes ? "" : await readVideoLength(file);
        setProgress(0);
        const url = await upload(file);
        const common = {
          ...fields,
          subject: form.subject,
          batchId: form.batchId,
          visibilityType: "BATCH" as const,
          uploadedBy: user!.id,
          uploadedByName: user!.name,
        };
        if (notes) {
          await addContent({ ...common, type: file.name.toLowerCase().endsWith(".pdf") ? "pdf" : "doc", fileUrl: url });
        } else {
          await addVideo({
            ...common,
            duration: length || "00:00",
            thumbnail: `https://placehold.co/640x360/0f172a/ffffff?text=${encodeURIComponent(topic)}`,
            videoUrl: url,
          });
        }
        toast.success(notes ? "Class notes uploaded" : "Recording uploaded");
      }
      setSubject(form.subject);
      setEditingId(null);
      setForm(emptyForm(form.batchId, form.subject));
      if (fileInput.current) fileInput.current.value = "";
    } catch (e: any) {
      toast.error(e?.message || "Upload failed.");
    } finally {
      setProgress(null);
    }
  };

  const remove = async (i: LibraryItem) => {
    if (!window.confirm(`Delete "${i.topic || i.title}"? Students will no longer see it.`)) return;
    try {
      await (notes ? deleteContent : deleteVideo)(i.id);
      if (editingId === i.id) reset();
      toast.success("Deleted");
    } catch (e: any) {
      toast.error(e?.message || "Could not delete.");
    }
  };

  const busy = progress !== null;
  const Title = notes ? "Class Notes" : "Class Recordings";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E2F6] bg-ka-lav p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-ka-purple text-white">
            {notes ? <BookOpen className="h-5 w-5" /> : <PlayCircle className="h-5 w-5" />}
          </span>
          <div>
            <h2 className="text-base font-extrabold text-ka-ink">{notes ? "Subject Wise Class Notes" : "Subject Wise Recordings"}</h2>
            <p className="text-xs text-slate-600">{notes ? "Daily class materials for each batch" : "Daily class recordings for each batch"}</p>
          </div>
        </div>
        <select aria-label="Batch" className={cn(kaInput, "w-56")} value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
          <option value="all">All batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((c) => {
          const s = styleFor(c.subject);
          return (
            <button
              key={c.subject}
              type="button"
              onClick={() => {
                setSubject(c.subject);
                if (!editingId) setForm((f) => ({ ...f, subject: c.subject }));
              }}
              aria-pressed={subject === c.subject}
              className={cn("flex items-center gap-3 rounded-2xl border p-4 text-left transition", s.card, subject === c.subject && "ring-2 ring-ka-purple")}
            >
              <s.icon className={cn("h-9 w-9", s.icon_)} />
              <span className="flex-1">
                <span className="block text-[15px] font-extrabold text-ka-ink">{c.subject}</span>
                <span className="block text-xs font-semibold text-slate-600">Total Classes : {c.total}</span>
              </span>
              <ChevronRight className="h-5 w-5 text-ka-ink" />
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_360px]">
        <KaPanel title={`${Title} – ${subject}`} icon={notes ? FileText : Video} tone="tint">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <KaPills
              value={tab}
              onChange={setTab}
              options={[
                { value: "all", label: `All Classes (${numbered.length})` },
                { value: "recent", label: "Recent" },
              ]}
            />
            <div className="relative min-w-52 flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input className={cn(kaInput, "pl-9")} placeholder="Search Class / Topic..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          {rows.length === 0 ? (
            <KaEmpty icon={FolderOpen} title={notes ? "No notes here yet" : "No recordings here yet"}>
              Upload one with the form.
            </KaEmpty>
          ) : (
            <ul className="space-y-2">
              {rows.map(({ item, classNo, topic, date }) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E6E2F6] p-3">
                  <div className="w-28 shrink-0">
                    <span className="inline-block rounded-md bg-[#EDE5FF] px-2.5 py-1 text-[11px] font-extrabold text-[#5B21B6]">{classLabel(classNo)}</span>
                    <p className="mt-1 text-[11px] font-semibold text-slate-600">{shortDate(date)}</p>
                  </div>
                  <div className="min-w-40 flex-1">
                    <p className="text-sm font-bold text-ka-ink">{topic}</p>
                    <p className="text-[11px] text-slate-500">
                      {batches.find((b) => b.id === item.batchId)?.name || "All batches"}
                      {item.uploadedByName ? ` · Uploaded by ${item.uploadedByName}` : ""}
                    </p>
                  </div>
                  {notes ? (
                    <span className="flex h-9 w-8 items-center justify-center rounded bg-red-600 text-[9px] font-extrabold text-white">PDF</span>
                  ) : (
                    <span className="flex items-center gap-1.5 rounded-lg border border-[#DDD8F3] px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                      <Video className="h-4 w-4 text-ka-purple" />
                      Recording{item.duration ? ` (${item.duration})` : ""}
                    </span>
                  )}
                  {notes ? (
                    <KaButton size="sm" icon={Eye} disabled={!item.url} onClick={() => window.open(item.url, "_blank", "noopener")}>
                      View Notes
                    </KaButton>
                  ) : (
                    <KaButton size="sm" icon={Play} disabled={!item.url} onClick={() => setPlaying(item)}>
                      Watch Now
                    </KaButton>
                  )}
                  <button type="button" aria-label={`Edit ${topic}`} className="rounded p-1.5 text-ka-ink hover:bg-ka-lav" onClick={() => startEdit(item, classNo)}>
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button type="button" aria-label={`Delete ${topic}`} className="rounded p-1.5 text-red-600 hover:bg-red-50" onClick={() => void remove(item)}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </KaPanel>

        <KaPanel
          tone="navy"
          title={editingId ? "Edit Details" : notes ? "Upload Class Notes" : "Upload Recording"}
          icon={Upload}
          action={
            editingId ? (
              <button type="button" aria-label="Stop editing" className="rounded p-1 hover:bg-white/10" onClick={reset}>
                <X className="h-4 w-4" />
              </button>
            ) : undefined
          }
        >
          <div className="space-y-3">
            <KaField label="Batch" required>
              <select className={kaInput} value={form.batchId} onChange={(e) => setForm({ ...form, batchId: e.target.value })}>
                <option value="">Select batch</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </KaField>
            <KaField label="Subject" required>
              <select className={kaInput} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                {(formSubjects.includes(form.subject) ? formSubjects : [form.subject, ...formSubjects]).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </KaField>
            <div className="grid grid-cols-2 gap-3">
              <KaField label="Class No." required>
                <input type="number" min={1} className={kaInput} value={form.classNo} placeholder={String(nextClassNo)} onChange={(e) => setForm({ ...form, classNo: e.target.value })} />
              </KaField>
              <KaField label="Class Date" required>
                <input type="date" className={kaInput} value={form.classDate} onChange={(e) => setForm({ ...form, classDate: e.target.value })} />
              </KaField>
            </div>
            <KaField label="Topic" required>
              <input className={kaInput} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} placeholder="Measures of Central Tendency" />
            </KaField>
            <KaField label="Description">
              <textarea className={cn(kaInput, "h-16 py-2")} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </KaField>
            {!editingId && (
              <KaField label={notes ? "Notes file (PDF / Word)" : "Recording (video file)"} required>
                <input
                  ref={fileInput}
                  type="file"
                  accept={notes ? ".pdf,.doc,.docx" : "video/*"}
                  className="block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-ka-lav file:px-3 file:py-2 file:text-xs file:font-bold file:text-ka-purple"
                  onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })}
                />
              </KaField>
            )}
            {busy && (
              <div>
                <div className="h-2 overflow-hidden rounded-full bg-ka-lav">
                  <div className="h-full bg-ka-purple transition-all" style={{ width: `${progress}%` }} />
                </div>
                <p className="mt-1 text-[11px] font-semibold text-slate-600">Uploading… {progress}% — keep this page open.</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <KaButton variant="soft" onClick={reset} disabled={busy}>
                Cancel
              </KaButton>
              <KaButton icon={Upload} onClick={() => void submit()} disabled={busy}>
                {editingId ? "Save" : "Upload"}
              </KaButton>
            </div>
          </div>
        </KaPanel>
      </div>

      {playing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setPlaying(null)}>
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-black" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between bg-ka-navy px-4 py-2 text-white">
              <p className="truncate text-sm font-bold">{playing.topic || playing.title}</p>
              <button type="button" aria-label="Close player" onClick={() => setPlaying(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <video src={playing.url} controls autoPlay controlsList="nodownload" className="max-h-[75vh] w-full" />
          </div>
        </div>
      )}
    </div>
  );
}
