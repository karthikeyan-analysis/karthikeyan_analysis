import * as admin from "firebase-admin";

export type CallerAccess =
  | { kind: "host" }
  | { kind: "co-host" }
  | { kind: "admin" }
  | { kind: "student"; studentRecordId: string }
  | { kind: "denied"; reason: string };

/** Mirrors mentorCoversClass() in firestore.rules. */
export function mentorCoversClass(mentor: Record<string, any>, cls: Record<string, any>): boolean {
  const batchIds: string[] = cls.batchIds?.length ? cls.batchIds : cls.batchId ? [cls.batchId] : [];
  return (
    (mentor.subjects || []).includes(cls.subject) &&
    batchIds.some((b) => (mentor.batchIds || []).includes(b))
  );
}

/**
 * Single source of truth for "who is this caller relative to this liveClass".
 * Used by realtimeProxy, getRecordingUploadUrl, and getRecordingPlaybackUrl
 * so enrollment/role logic cannot drift between entry points.
 */
export async function resolveCallerAccess(
  db: admin.firestore.Firestore,
  uid: string,
  cls: Record<string, any>,
): Promise<CallerAccess> {
  const [userSnap, adminSnap, mentorSnap] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection("admins").doc(uid).get(),
    db.collection("mentors").doc(uid).get(),
  ]);

  // Mentors first: a deactivated mentor must not keep access through an old
  // host assignment, and an active one only reaches their own subjects/batches.
  if (mentorSnap.exists) {
    const mentor = mentorSnap.data() as Record<string, any>;
    if (mentor.active !== true) return { kind: "denied", reason: "Your mentor account is deactivated." };
    if (!mentorCoversClass(mentor, cls)) {
      return { kind: "denied", reason: "This class is not assigned to you." };
    }
    // Same room access as the admin, including hearing the students.
    return { kind: "host" };
  }

  const userDoc = userSnap.data() as Record<string, any> | undefined;
  const adminDoc = adminSnap.data() as Record<string, any> | undefined;
  // Check explicit host / co-host assignment on the live class first
  if ((cls.hostUids || []).includes(uid)) return { kind: "host" };
  if ((cls.coHostUids || []).includes(uid)) return { kind: "co-host" };

  // Mirror firestore.rules isAdmin(): users.role OR admins profile OR cohost profile.
  const isStaffCaller =
    userDoc?.role === "admin" ||
    adminDoc?.role === "admin" ||
    userDoc?.role === "cohost" ||
    adminDoc?.role === "cohost" ||
    userDoc?.adminKind === "cohost" ||
    adminDoc?.adminKind === "cohost" ||
    userDoc?.kind === "cohost" ||
    adminDoc?.kind === "cohost";

  if (isStaffCaller) {
    return { kind: "admin" };
  }

  const studentRecordId = userDoc?.studentRecordId as string | undefined;
  if (!studentRecordId) {
    return { kind: "denied", reason: "This account is not registered as a student." };
  }

  const studentSnap = await db.collection("students").doc(studentRecordId).get();
  const student = studentSnap.data() as Record<string, any> | undefined;
  if (!student || student.status !== "active") {
    return { kind: "denied", reason: "Your student account is not active." };
  }

  const studentBatchIds: string[] = student.batchIds?.length
    ? student.batchIds
    : student.batchId
      ? [student.batchId]
      : [];
  const classBatchIds: string[] = cls.batchIds?.length
    ? cls.batchIds
    : cls.batchId
      ? [cls.batchId]
      : [];
  const enrolled = studentBatchIds.some((b) => classBatchIds.includes(b));
  if (!enrolled) {
    return { kind: "denied", reason: "You are not enrolled in this class." };
  }

  return { kind: "student", studentRecordId };
}
