import { MONITOR_STALE_MS, type MonitorLink, type MonitorSession } from "./monitorTypes";

/**
 * What the laptop has observed about the phone's heartbeat.
 *
 * Phone and laptop clocks are never compared. The phone writes a Firestore
 * *server* timestamp; the laptop only notices when that value changes and
 * remembers its own local time at that moment.
 */
export interface HeartbeatTracker {
  /** Laptop time when the listener attached. */
  attachedAt: number;
  /** Last heartbeat value (server millis) seen, or null before any. */
  lastBeatMillis: number | null;
  /** Laptop time when the heartbeat value last changed. */
  lastBeatSeenAt: number | null;
  /** True once the heartbeat changed after attach — proves the phone is live now. */
  sawFreshBeat: boolean;
}

export function newHeartbeatTracker(now: number): HeartbeatTracker {
  return { attachedAt: now, lastBeatMillis: null, lastBeatSeenAt: null, sawFreshBeat: false };
}

/** Feed every snapshot of the session document through this. Mutates `tracker`. */
export function observeHeartbeat(
  tracker: HeartbeatTracker,
  session: MonitorSession | null,
  now: number,
): void {
  const beat = session?.lastHeartbeatServer?.toMillis?.() ?? null;
  if (beat === null) return;
  if (tracker.lastBeatMillis !== null && beat !== tracker.lastBeatMillis) {
    tracker.sawFreshBeat = true;
    tracker.lastBeatSeenAt = now;
  }
  if (tracker.lastBeatMillis === null) {
    // First value after attach: not proof of life, but start the staleness clock.
    tracker.lastBeatSeenAt = now;
  }
  tracker.lastBeatMillis = beat;
}

export function deriveMonitorLink(params: {
  loaded: boolean;
  session: MonitorSession | null;
  tracker: HeartbeatTracker;
  now: number;
  staleMs?: number;
}): MonitorLink {
  const { loaded, session, tracker, now, staleMs = MONITOR_STALE_MS } = params;
  if (!loaded) return "loading";
  if (!session || session.status === "waiting" || session.status === "ended") {
    return "unpaired";
  }
  // status === "connected"
  if (session.phoneState && session.phoneState !== "active") return "lost";
  if (tracker.sawFreshBeat) {
    return tracker.lastBeatSeenAt !== null && now - tracker.lastBeatSeenAt <= staleMs
      ? "alive"
      : "lost";
  }
  return now - tracker.attachedAt <= staleMs ? "connecting" : "lost";
}
