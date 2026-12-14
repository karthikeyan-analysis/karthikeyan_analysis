import { useEffect, useMemo, useRef, useState } from "react";
import { subscribeMonitorSessionsForTest } from "./monitorApi";
import {
  deriveMonitorLink,
  newHeartbeatTracker,
  observeHeartbeat,
  type HeartbeatTracker,
} from "./monitorLink";
import type { MonitorLink, MonitorSession } from "./monitorTypes";

export interface MonitorOverviewEntry {
  session: MonitorSession;
  link: MonitorLink;
}

/**
 * Admin side: the phone link of every student of one test, keyed by student uid.
 * Uses the same server-heartbeat rule as the student's laptop, so what the admin
 * sees ("live" / "lost") matches what pauses the student's test.
 */
export function useMonitorOverview(
  testId: string,
  enabled: boolean,
): Record<string, MonitorOverviewEntry> {
  const [sessions, setSessions] = useState<MonitorSession[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const trackers = useRef<Record<string, HeartbeatTracker>>({});

  useEffect(() => {
    if (!enabled || !testId) return;
    trackers.current = {};
    return subscribeMonitorSessionsForTest(testId, (list) => {
      const t = Date.now();
      for (const s of list) {
        const tracker = (trackers.current[s.id] ??= newHeartbeatTracker(t));
        observeHeartbeat(tracker, s, t);
      }
      setSessions(list);
      setNow(t);
    });
  }, [enabled, testId]);

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [enabled]);

  return useMemo(() => {
    const out: Record<string, MonitorOverviewEntry> = {};
    for (const s of sessions) {
      const tracker = trackers.current[s.id] ?? newHeartbeatTracker(now);
      out[s.uid] = {
        session: s,
        link: deriveMonitorLink({ loaded: true, session: s, tracker, now }),
      };
    }
    return out;
  }, [sessions, now]);
}
