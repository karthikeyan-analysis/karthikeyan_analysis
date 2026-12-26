import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell, Send, Trash2 } from "lucide-react";
import { useData } from "../../context/DataContext";
import { useAuth } from "../../context/AuthContext";
import { KaButton, KaEmpty, KaField, KaPanel, kaInput } from "../../components/ka/ui";
import { deleteNotification, postNotification, subscribeNotifications, type AppNotification } from "../../features/notifications/notificationApi";
import { cn } from "../../components/ui/utils";

export default function NotificationsPage() {
  const { batches } = useData();
  const { user } = useAuth();
  const [rows, setRows] = useState<AppNotification[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribeNotifications(setRows), []);

  const send = async () => {
    if (!title.trim() || !body.trim()) return toast.error("Enter a title and a message.");
    setBusy(true);
    try {
      await postNotification({ title: title.trim(), body: body.trim(), batchIds, createdByName: user?.name });
      setTitle("");
      setBody("");
      setBatchIds([]);
      toast.success("Notification sent");
    } catch (e: any) {
      toast.error(e?.message || "Could not send.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (n: AppNotification) => {
    if (!window.confirm(`Delete "${n.title}"?`)) return;
    try {
      await deleteNotification(n.id);
    } catch (e: any) {
      toast.error(e?.message || "Could not delete.");
    }
  };

  const audience = (ids: string[]) => (ids?.length ? ids.map((id) => batches.find((b) => b.id === id)?.name || id).join(", ") : "All students");

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[1fr_380px]">
      <KaPanel title="Sent Notifications" icon={Bell} tone="tint">
        {rows.length === 0 ? (
          <KaEmpty icon={Bell} title="Nothing sent yet" />
        ) : (
          <ul className="space-y-2">
            {rows.map((n) => (
              <li key={n.id} className="flex items-start gap-3 rounded-xl border border-[#E6E2F6] p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ka-lav text-ka-purple">
                  <Bell className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-ka-ink">{n.title}</p>
                  <p className="whitespace-pre-wrap text-[13px] text-slate-700">{n.body}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {new Date(n.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {audience(n.batchIds)}
                  </p>
                </div>
                <button type="button" aria-label={`Delete ${n.title}`} className="rounded p-1.5 text-red-600 hover:bg-red-50" onClick={() => void remove(n)}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </KaPanel>

      <KaPanel tone="navy" title="New Notification" icon={Send}>
        <div className="space-y-3">
          <KaField label="Title" required>
            <input className={kaInput} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          </KaField>
          <KaField label="Message" required>
            <textarea className={cn(kaInput, "h-28 py-2")} value={body} maxLength={500} onChange={(e) => setBody(e.target.value)} />
          </KaField>
          <fieldset>
            <legend className="mb-1 text-[12px] font-bold text-slate-800">Batches</legend>
            <div className="max-h-44 space-y-1 overflow-auto rounded-lg border border-[#DDD8F3] p-2">
              {batches.map((b) => (
                <label key={b.id} className="flex cursor-pointer items-center gap-2 text-[13px] font-medium">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#4C1DB5]"
                    checked={batchIds.includes(b.id)}
                    onChange={() => setBatchIds((prev) => (prev.includes(b.id) ? prev.filter((x) => x !== b.id) : [...prev, b.id]))}
                  />
                  {b.name}
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Tick none to send it to every student. It appears under the bell in the portal and the app.</p>
          </fieldset>
          <KaButton className="w-full" icon={Send} disabled={busy} onClick={() => void send()}>
            Send
          </KaButton>
        </div>
      </KaPanel>
    </div>
  );
}
