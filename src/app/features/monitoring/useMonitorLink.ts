import { useEffect, useMemo, useRef, useState } from "react";
import { ensureMonitorPairing, subscribeMonitorSession } from "./monitorApi";
import {
  deriveMonitorLink,
  newHeartbeatTracker,
  observeHeartbeat,
  type HeartbeatTracker,
} from "./monitorLink";
import type { MonitorLink, MonitorSession } from "./monitorTypes";

/**
 * Laptop side of the phone-monitoring link for one test.
 *
 * While `enabled`, makes sure a pairing exists (so the QR can be shown) and
 * keeps `link` up to date: "alive" only while the phone's server-stamped
 * heartbeat keeps changing.
 */
export function useMonitorLink(params: {
  testId: string;
  uid: string;
  studentName: string;
  batchId?: string;
  enabled: boolean;
}): { link: MonitorLink; session: MonitorSession | null; error: string | null } {
  const { testId, uid, studentName, batchId, enabled } = params;
  const [session, setSession] = useState<MonitorSession | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const trackerRef = useRef<HeartbeatTracker>(newHeartbeatTracker(Date.now()));

  useEffect(() => {
    if (!enabled || !testId || !uid) return;
    let cancelled = false;
    setError(null);
    ensureMonitorPairing({ testId, uid, studentName, batchId }).catch((err) => {
      console.error("[monitor] ensureMonitorPairing failed", err);
      if (!cancelled) setError("Could not prepare phone monitoring. Check your connection and refresh.");
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, testId, uid, studentName, batchId]);

  useEffect(() => {
    if (!enabled || !testId || !uid) return;
    trackerRef.current = newHeartbeatTracker(Date.now());
    setLoaded(false);
    return subscribeMonitorSession(
      testId,
      uid,
      (next) => {
        observeHeartbeat(trackerRef.current, next, Date.now());
        setSession(next);
        setLoaded(true);
        setNow(Date.now());
      },
      () => setError("Lost connection to the monitoring service."),
    );
  }, [enabled, testId, uid]);

  useEffect(() => {
    if (!enabled) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [enabled]);

  const link = useMemo<MonitorLink>(
    () =>
      enabled
        ? deriveMonitorLink({ loaded, session, tracker: trackerRef.current, now })
        : "disabled",
    [enabled, loaded, session, now],
  );

  return { link, session, error };
}
