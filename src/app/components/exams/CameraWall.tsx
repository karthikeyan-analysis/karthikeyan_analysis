import { useEffect, useState } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";
import { subscribeMonitorFrame } from "../../features/monitoring/monitorApi";
import type { MonitorOverviewEntry } from "../../features/monitoring/useMonitorOverview";
import type { MonitorFrame } from "../../features/monitoring/monitorTypes";
import { LINK_LABEL } from "./PhoneMonitorCell";

/** Only the cameras on screen are downloaded, so a large batch stays cheap. */
const PAGE_SIZE = 24;

export interface WallStudent {
  uid: string;
  name: string;
}

/** Students who need the admin's attention come first. */
const rank = (link: string) => (link === "lost" ? 0 : link === "unpaired" ? 1 : 2);

/** Every student's phone camera side by side. */
export default function CameraWall({
  students,
  monitorByUid,
  pausedUids,
  busyUid,
  onTogglePause,
}: {
  students: WallStudent[];
  monitorByUid: Record<string, MonitorOverviewEntry>;
  pausedUids: string[];
  busyUid: string | null;
  onTogglePause: (uid: string) => void;
}) {
  const [page, setPage] = useState(0);
  const linkOf = (uid: string) => monitorByUid[uid]?.link ?? "unpaired";

  const ordered = [...students].sort(
    (a, b) => rank(linkOf(a.uid)) - rank(linkOf(b.uid)) || a.name.localeCompare(b.name),
  );
  const pages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const count = (link: string) => students.filter((s) => linkOf(s.uid) === link).length;

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        <span className="font-semibold text-green-700">{count("alive")} live</span>
        {" · "}
        <span className="font-semibold text-red-700">{count("lost")} lost</span>
        {" · "}
        {count("unpaired")} not paired
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {ordered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((s) => (
          <CameraTile
            key={s.uid}
            name={s.name}
            entry={monitorByUid[s.uid]}
            paused={pausedUids.includes(s.uid)}
            busy={busyUid === s.uid}
            disabled={busyUid !== null}
            onTogglePause={() => onTogglePause(s.uid)}
          />
        ))}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm text-slate-600">
          <Button size="sm" variant="outline" disabled={current === 0} onClick={() => setPage(current - 1)}>
            Previous
          </Button>
          Page {current + 1} of {pages}
          <Button size="sm" variant="outline" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

function CameraTile({
  name,
  entry,
  paused,
  busy,
  disabled,
  onTogglePause,
}: {
  name: string;
  entry: MonitorOverviewEntry | undefined;
  paused: boolean;
  busy: boolean;
  disabled: boolean;
  onTogglePause: () => void;
}) {
  const [frame, setFrame] = useState<MonitorFrame | null>(null);
  const [large, setLarge] = useState(false);
  const sessionId = entry && entry.session.status !== "waiting" ? entry.session.id : undefined;

  useEffect(() => {
    setFrame(null);
    if (!sessionId) return;
    return subscribeMonitorFrame(sessionId, setFrame);
  }, [sessionId]);

  const link = entry?.link ?? "unpaired";
  const label = LINK_LABEL[link] ?? LINK_LABEL.unpaired;
  const src = frame?.image ? `data:image/jpeg;base64,${frame.image}` : null;
  const capturedMs = frame?.capturedAtServer?.toMillis?.();
  const time = capturedMs ? new Date(capturedMs).toLocaleTimeString() : "";
  const border = link === "lost" ? "border-red-400" : paused ? "border-amber-400" : "border-slate-200";

  return (
    <div className={`overflow-hidden rounded-lg border-2 bg-white ${border}`}>
      <button
        type="button"
        className="relative flex aspect-[3/4] w-full items-center justify-center bg-slate-900"
        disabled={!src}
        onClick={() => setLarge(true)}
        aria-label={`Enlarge camera of ${name}`}
      >
        {src ? (
          // A lost phone leaves its last photo behind; dim it so it is not read as live.
          <img src={src} alt="" className={`h-full w-full object-contain ${link === "lost" ? "opacity-40" : ""}`} />
        ) : (
          <span className="px-2 text-xs text-slate-300">{sessionId ? "No image yet…" : "Phone not paired"}</span>
        )}
        {time && (
          <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
            {time}
          </span>
        )}
      </button>
      <div className="space-y-1.5 p-2">
        <div className="truncate text-sm font-medium text-slate-900">{name}</div>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <Badge className={label.cls}>{paused ? "Paused" : label.text}</Badge>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={disabled} onClick={onTogglePause}>
            {busy ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : paused ? (
              <><Play className="mr-1 h-3 w-3" />Resume</>
            ) : (
              <><Pause className="mr-1 h-3 w-3" />Pause</>
            )}
          </Button>
        </div>
      </div>

      <Dialog open={large && !!src} onOpenChange={setLarge}>
        <DialogContent className="max-w-lg" aria-describedby={undefined}>
          <DialogTitle>
            {name} · {label.text} {time && `· ${time}`}
          </DialogTitle>
          {src && <img src={src} alt={`Phone camera of ${name}`} className="max-h-[75vh] w-full object-contain" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
