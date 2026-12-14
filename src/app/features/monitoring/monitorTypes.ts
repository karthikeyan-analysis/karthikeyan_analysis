/** The phone must report within this long (laptop's own clock) or the test pauses. */
export const MONITOR_STALE_MS = 20_000;

/** How a test uses the student's phone camera (set per test by the admin). */
export type MobileMonitoringMode = "off" | "optional" | "required";

/** Phone → server lifecycle of one pairing. */
export type MonitorStatus = "waiting" | "connected" | "ended";

/** What the phone app last reported about itself. */
export type PhoneState = "active" | "background" | "stopped";

/**
 * `monitorSessions/{testId}_{uid}` — one pairing between a student's laptop
 * test and the same student's phone camera.
 *
 * The laptop creates it (status "waiting", with a one-time `pairToken` shown
 * as a QR code). The phone scans the QR, flips it to "connected" and then
 * writes `lastHeartbeatServer` (a Firestore server timestamp) every few
 * seconds. Client clocks are never compared: the laptop only watches whether
 * that server value keeps changing.
 */
export interface MonitorSession {
  id: string;
  testId: string;
  uid: string;
  studentName: string;
  batchId?: string;
  pairToken: string;
  status: MonitorStatus;
  pairingCreatedAt: string;
  pairedAt?: string;
  phoneDevice?: string;
  phoneState?: PhoneState;
  /** Firestore Timestamp (server time) of the phone's latest heartbeat. */
  lastHeartbeatServer?: { toMillis(): number } | null;
  endedAt?: string;
}

/** `monitorSessions/{id}/frames/latest` — the newest low-res camera still. */
export interface MonitorFrame {
  /** JPEG, base64 without the `data:` prefix. */
  image: string;
  width?: number;
  height?: number;
  capturedAt?: string;
  capturedAtServer?: { toMillis(): number } | null;
}

/** What the laptop test should believe about the phone right now. */
export type MonitorLink =
  /** Monitoring not used by this test. */
  | "disabled"
  /** First snapshot not received yet. */
  | "loading"
  /** No phone has paired (QR not scanned yet). */
  | "unpaired"
  /** Paired, waiting for the first fresh heartbeat. */
  | "connecting"
  /** Phone camera is live. */
  | "alive"
  /** Was paired but the phone stopped, backgrounded or disconnected. */
  | "lost";
