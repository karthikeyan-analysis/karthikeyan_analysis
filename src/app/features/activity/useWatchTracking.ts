import { useEffect, useRef, type RefObject } from "react";
import { useAuth } from "../../context/AuthContext";
import { trackWatchSeconds, type ActivityItemMeta } from "./activityApi";
import { WatchAccumulator } from "./watchAccumulator";

/**
 * Reports how long the student actually watched a <video>. Flushes every 30 s
 * of watching, on pause, and when leaving the page.
 */
export function useWatchTracking(
  videoRef: RefObject<HTMLVideoElement | null>,
  meta: ActivityItemMeta | null,
  /** Changes when the <video> element starts existing / its source changes (e.g. the playback URL). */
  attachKey: string,
) {
  const { user } = useAuth();
  const accRef = useRef(new WatchAccumulator());
  const metaRef = useRef(meta);
  metaRef.current = meta;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !user?.id || !meta) return;
    const acc = accRef.current;
    const who = { uid: user.id, studentRecordId: user.studentRecordId };

    const flush = () => {
      const m = metaRef.current;
      const s = acc.takeSeconds();
      if (m && s > 0) void trackWatchSeconds(who, { ...m, durationSec: el.duration || m.durationSec }, s);
    };
    const onTime = () => {
      acc.tick(el.currentTime, !el.paused && !el.ended);
      if (acc.pendingSeconds >= 30) flush();
    };
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("pause", flush);
    el.addEventListener("ended", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("pause", flush);
      el.removeEventListener("ended", flush);
      window.removeEventListener("pagehide", flush);
      flush();
    };
    // Re-attach when the video element or the item changes.
  }, [videoRef, user?.id, user?.studentRecordId, meta?.itemId, meta?.kind, attachKey]);
}
