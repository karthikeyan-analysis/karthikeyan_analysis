export type LiveClassStatus = "scheduled" | "active" | "ended";

export type ParticipantRole = "host" | "co-host" | "student";

export type RecordingStatus = "recording" | "uploading" | "ready" | "failed";

export interface LiveClassRecordingItem {
  id: string;
  key: string;
  downloadUrl?: string;
  durationSec?: number;
  sizeBytes?: number;
  createdAt: string;
  name?: string;
}

export interface LiveClass {
  id: string;
  name: string;
  subject: string;
  /** Primary batch (legacy). Same as the first entry in `batchIds`. */
  batchId: string;
  /** All batches that can access this class. */
  batchIds?: string[];
  /** Admin uids who can host with full control. */
  hostUids: string[];
  /** Admin uids who can co-host with the same control set as host. */
  coHostUids?: string[];
  status: LiveClassStatus;
  /** Informational only — the meeting only actually opens when a host/co-host joins. */
  scheduledAt?: string;
  /** Planned end of the class (ISO), shown on schedules. */
  scheduledEndAt?: string;
  /**
   * "Student Video Option": "mandatory" = student camera turns on automatically
   * (the default, same as before), "optional" = student chooses.
   */
  studentVideo?: "mandatory" | "optional";
  activeSince?: string;
  endedAt?: string;
  /** Presence doc id (uid) currently pinned/forced full-screen for every student. */
  spotlightUid?: string;
  /** Pointer into the existing examTests engine for the Live Test Module. */
  liveTestId?: string;
  liveTestStartedAt?: string;
  liveTestActive?: boolean;
  recordingStatus?: RecordingStatus;
  /** Cloudflare R2 or Firebase Storage object key once the recording is ready. */
  recordingKey?: string;
  recordingDownloadUrl?: string;
  recordingDurationSec?: number;
  recordingSizeBytes?: number;
  /** All recorded segments for this class. */
  recordings?: LiveClassRecordingItem[];
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

/** A published Cloudflare Realtime track, addressable as `${sessionId}/${trackName}`. */
export interface PublishedTrack {
  sessionId: string;
  trackName: string;
}

/**
 * Live, ephemeral roster doc — one per currently-connected participant, doc id
 * === Firebase Auth uid. Owned/written by the participant themselves except for
 * the host-control flags (mutedByHost/videoDisabledByHost/kicked), which only a
 * host/co-host may set (enforced via Firestore rule field-level check). Since
 * Cloudflare Realtime has no server-side role/permission engine, these flags are
 * *cooperative* — honored by the owner's own client, not enforced by the SFU.
 */
export interface LiveClassPresence {
  /** Doc id === Firebase Auth uid */
  id: string;
  role: ParticipantRole;
  name: string;
  sessionId: string;
  audioTrack?: PublishedTrack;
  videoTrack?: PublishedTrack;
  screenshareVideoTrack?: PublishedTrack;
  mutedByHost?: boolean;
  videoDisabledByHost?: boolean;
  /** Their mic or camera is off (the track is still published, silent or black). */
  audioMuted?: boolean;
  videoOff?: boolean;
  kicked?: boolean;
  updatedAt: string;
}

export interface LiveClassDoubt {
  id: string;
  studentRecordId: string;
  /** Firebase Auth uid of the student who raised it — used for the Firestore ownership rule. */
  studentUid: string;
  studentName: string;
  text: string;
  createdAt: string;
  resolved?: boolean;
  resolvedBy?: string;
  resolvedAt?: string;
  replyText?: string;
  repliedByName?: string;
}

export interface LiveClassAttendanceSession {
  joinedAt: string;
  leftAt: string;
}

export interface LiveClassAttendance {
  /** Doc id === studentRecordId */
  id: string;
  studentRecordId: string;
  studentUid: string;
  uid?: string;
  studentId?: string;
  email?: string;
  name: string;
  sessions: LiveClassAttendanceSession[];
  /** Set while the student currently has an open (not-yet-closed) session. */
  currentSessionJoinedAt?: string;
  totalDurationSec: number;
  lastJoinedAt?: string;
  firstJoinedAt?: string;
  lastLeftAt?: string;
  attended?: boolean;
}
