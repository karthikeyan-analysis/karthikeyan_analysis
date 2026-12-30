import { useEffect, useState } from "react";
import { Camera, CameraOff, Smartphone } from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { subscribeMonitorFrame } from "../../features/monitoring/monitorApi";
import type { MonitorOverviewEntry } from "../../features/monitoring/useMonitorOverview";
import type { MonitorFrame } from "../../features/monitoring/monitorTypes";

export const LINK_LABEL: Record<string, { text: string; cls: string }> = {
  alive: { text: "Phone live", cls: "bg-green-100 text-green-800 border-green-200" },
  connecting: { text: "Phone connecting", cls: "bg-sky-100 text-sky-800 border-sky-200" },
  lost: { text: "Phone lost", cls: "bg-red-100 text-red-800 border-red-200" },
  unpaired: { text: "Phone not paired", cls: "bg-slate-100 text-slate-700 border-slate-200" },
};

/** One student's phone-monitoring status plus an on-demand camera still. */
export default function PhoneMonitorCell({
  entry,
}: {
  entry: MonitorOverviewEntry | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [frame, setFrame] = useState<MonitorFrame | null>(null);
  const sessionId = entry?.session.id;

  useEffect(() => {
    if (!open || !sessionId) {
      setFrame(null);
      return;
    }
    return subscribeMonitorFrame(sessionId, setFrame);
  }, [open, sessionId]);

  const label = LINK_LABEL[entry?.link ?? "unpaired"] ?? LINK_LABEL.unpaired;
  const canView = entry && entry.session.status !== "waiting";
  const capturedMs = frame?.capturedAtServer?.toMillis?.();

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <Badge className={label.cls}>
          <Smartphone className="mr-1 h-3 w-3" />
          {label.text}
        </Badge>
        {canView && (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-xs"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <CameraOff className="mr-1 h-3 w-3" /> : <Camera className="mr-1 h-3 w-3" />}
            {open ? "Hide" : "View"}
          </Button>
        )}
      </div>
      {open && (
        <div className="w-44 overflow-hidden rounded-md border border-slate-200 bg-slate-900">
          {frame?.image ? (
            <img
              src={`data:image/jpeg;base64,${frame.image}`}
              alt="Student phone camera"
              className="block w-full"
            />
          ) : (
            <div className="p-3 text-center text-xs text-slate-300">No image yet…</div>
          )}
          {capturedMs ? (
            <div className="bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
              {new Date(capturedMs).toLocaleTimeString()}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
