import {
  collection,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
  Timestamp,
  getDoc,
  onSnapshot,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../../../config/firebase";
import type {
  BatchEnrollmentConfig,
  EnrollmentForm,
  EnrollmentFormDTO,
  ScheduledEnrollmentForm,
  ShareableFormLink,
} from "./enrollment-types";

const ENROLLMENT_FORMS_COLLECTION = "enrollmentForms";
const SHAREABLE_LINKS_COLLECTION = "shareableFormLinks";
const BATCH_ENROLLMENT_CONFIGS_COLLECTION = "batchEnrollmentConfigs";
const SCHEDULED_FORMS_COLLECTION = "scheduledEnrollmentForms";

// ─────────────────────────────────────────────────────────────
// SCHEDULED ENROLLMENT FORMS (Create & Schedule Multiple Forms)
// ─────────────────────────────────────────────────────────────

export async function createScheduledEnrollmentForm(
  data: Omit<ScheduledEnrollmentForm, "id" | "createdAt" | "updatedAt">,
): Promise<ScheduledEnrollmentForm> {
  const now = Timestamp.now();
  const cleanPayload: Record<string, any> = {
    batchId: data.batchId || "",
    batchName: data.batchName || "",
    formTitle: data.formTitle || "Untitled Form",
    courseName: data.courseName || "",
    startingDate: data.startingDate || "",
    batchStartDate: data.batchStartDate || data.startingDate || "",
    batchEndDate: data.batchEndDate || data.duration || "",
    duration: data.duration || "",
    note: data.note || "",
    declarationTerms: data.declarationTerms || [],
    declarationText: data.declarationText || "",
    scheduleStart: data.scheduleStart || "",
    scheduleEnd: data.scheduleEnd || "",
    status: data.status || "active",
    isOpen: data.isOpen ?? true,
    createdAt: now,
    updatedAt: now,
  };

  const docRef = await addDoc(
    collection(db, SCHEDULED_FORMS_COLLECTION),
    cleanPayload,
  );
  return {
    id: docRef.id,
    ...cleanPayload,
  } as ScheduledEnrollmentForm;
}

export async function updateScheduledEnrollmentForm(
  id: string,
  updates: Partial<ScheduledEnrollmentForm>,
): Promise<void> {
  const docRef = doc(db, SCHEDULED_FORMS_COLLECTION, id);
  const cleanUpdates: Record<string, any> = {
    updatedAt: Timestamp.now(),
  };
  for (const [k, v] of Object.entries(updates)) {
    cleanUpdates[k] = v !== undefined ? v : "";
  }
  await updateDoc(docRef, cleanUpdates);
}

export async function deleteScheduledEnrollmentForm(id: string): Promise<void> {
  await deleteDoc(doc(db, SCHEDULED_FORMS_COLLECTION, id));
}

export async function getScheduledEnrollmentForms(
  batchId?: string,
): Promise<ScheduledEnrollmentForm[]> {
  try {
    const colRef = collection(db, SCHEDULED_FORMS_COLLECTION);
    const snap = await getDocs(colRef);
    let items = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    })) as ScheduledEnrollmentForm[];
    items.sort((a, b) => {
      const timeA =
        (a.createdAt as any)?.toMillis?.() ||
        (a.createdAt ? new Date(a.createdAt as any).getTime() : 0);
      const timeB =
        (b.createdAt as any)?.toMillis?.() ||
        (b.createdAt ? new Date(b.createdAt as any).getTime() : 0);
      return timeB - timeA;
    });
    if (batchId && batchId !== "all") {
      items = items.filter((f) => f.batchId === batchId);
    }
    return items;
  } catch (err) {
    console.error("Failed to get scheduled forms:", err);
    return [];
  }
}

export function subscribeToScheduledEnrollmentForms(
  callback: (forms: ScheduledEnrollmentForm[]) => void,
  batchId?: string,
): () => void {
  const colRef = collection(db, SCHEDULED_FORMS_COLLECTION);
  return onSnapshot(
    colRef,
    (snap) => {
      let items = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as ScheduledEnrollmentForm[];
      items.sort((a, b) => {
        const timeA =
          (a.createdAt as any)?.toMillis?.() ||
          (a.createdAt ? new Date(a.createdAt as any).getTime() : 0);
        const timeB =
          (b.createdAt as any)?.toMillis?.() ||
          (b.createdAt ? new Date(b.createdAt as any).getTime() : 0);
        return timeB - timeA;
      });
      if (batchId && batchId !== "all") {
        items = items.filter((f) => f.batchId === batchId);
      }
      callback(items);
    },
    (err) => {
      console.error("Error subscribing to scheduled forms:", err);
    },
  );
}

export async function getScheduledEnrollmentFormById(
  id: string,
): Promise<ScheduledEnrollmentForm | null> {
  try {
    const docRef = doc(db, SCHEDULED_FORMS_COLLECTION, id);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return {
        id: snap.id,
        ...snap.data(),
      } as ScheduledEnrollmentForm;
    }
  } catch (err) {
    console.error("Failed to get scheduled form by ID:", err);
  }
  return null;
}

export function computeScheduledFormStatus(form: ScheduledEnrollmentForm): {
  status: "active" | "scheduled" | "closed";
  message?: string;
} {
  if (form.isOpen === false) {
    return {
      status: "closed",
      message: "Admissions currently closed by administrator",
    };
  }

  const now = Date.now();
  if (form.scheduleStart) {
    const startMs = new Date(form.scheduleStart).getTime();
    if (!isNaN(startMs) && now < startMs) {
      return {
        status: "scheduled",
        message: `Admissions will open on ${new Date(startMs).toLocaleString()}`,
      };
    }
  }

  if (form.scheduleEnd) {
    const endMs = new Date(form.scheduleEnd).getTime();
    if (!isNaN(endMs) && now > endMs) {
      return {
        status: "closed",
        message: `Admissions closed on ${new Date(endMs).toLocaleString()}`,
      };
    }
  }

  return { status: "active" };
}

// ─────────────────────────────────────────────────────────────
// BATCH ENROLLMENT CONFIGURATION (Admin / Editable Box)
// ─────────────────────────────────────────────────────────────

export async function getBatchEnrollmentConfig(
  batchId: string,
): Promise<BatchEnrollmentConfig | null> {
  try {
    const docRef = doc(db, BATCH_ENROLLMENT_CONFIGS_COLLECTION, batchId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return {
        batchId: snap.id,
        ...snap.data(),
      } as BatchEnrollmentConfig;
    }
  } catch (err) {
    console.error("Failed to get batch enrollment config:", err);
  }
  return null;
}

export async function saveBatchEnrollmentConfig(
  config: BatchEnrollmentConfig,
): Promise<void> {
  const docRef = doc(db, BATCH_ENROLLMENT_CONFIGS_COLLECTION, config.batchId);
  await setDoc(
    docRef,
    {
      courseName: config.courseName || "",
      startingDate: config.startingDate || "",
      duration: config.duration || "",
      note: config.note || "",
      isOpen: config.isOpen ?? true,
      updatedAt: Timestamp.now(),
    },
    { merge: true },
  );
}

// ─────────────────────────────────────────────────────────────
// GLOBAL DEFAULT DECLARATION & TERMS (Admin-editable)
// Stored as a reserved doc in batchEnrollmentConfigs (public read, admin write).
// Used by direct batch links and as the starting text for new scheduled forms.
// ─────────────────────────────────────────────────────────────

// Not "__name__": Firestore reserves ids wrapped in double underscores.
const DEFAULT_DECLARATION_DOC_ID = "default_declaration";

export async function getDefaultDeclarationTerms(): Promise<string[] | null> {
  try {
    const snap = await getDoc(
      doc(db, BATCH_ENROLLMENT_CONFIGS_COLLECTION, DEFAULT_DECLARATION_DOC_ID),
    );
    const terms = snap.exists() ? snap.data().declarationTerms : null;
    return Array.isArray(terms) && terms.length > 0 ? terms : null;
  } catch (err) {
    console.error("Failed to get default declaration terms:", err);
    return null;
  }
}

export async function saveDefaultDeclarationTerms(
  terms: string[],
): Promise<void> {
  await setDoc(
    doc(db, BATCH_ENROLLMENT_CONFIGS_COLLECTION, DEFAULT_DECLARATION_DOC_ID),
    {
      declarationTerms: terms,
      declarationText: terms.join("\n\n"),
      updatedAt: Timestamp.now(),
    },
    { merge: true },
  );
}

// ─────────────────────────────────────────────────────────────
// CREDENTIAL GENERATION UTILITIES
// ─────────────────────────────────────────────────────────────

export function generatePortalCredentials(
  candidateName: string,
  initials: string,
): { username: string; password: string; studentId: string } {
  const year = new Date().getFullYear();
  const random4 = Math.floor(1000 + Math.random() * 9000);
  const randomAlpha = Math.random().toString(36).substring(2, 6).toUpperCase();

  // Clean first letters of name
  const cleanName = candidateName
    .replace(/[^a-zA-Z]/g, "")
    .substring(0, 4)
    .toUpperCase();
  const prefix = cleanName || "KA";

  // Username: KA-2026-XXXX or prefix-year-XXXX
  const username = `KA-${year}-${random4}`.toLowerCase();

  // Password: Clean, readable, secure passcode e.g. Pass@9281
  const password = `Pass@${random4}`;

  // Student ID: STU-2026-XXXX
  const studentId = `STU-${year}-${random4}`;

  return { username, password, studentId };
}

// ─────────────────────────────────────────────────────────────
// ENROLLMENT FORM OPERATIONS
// ─────────────────────────────────────────────────────────────

// Server-side enrollment submission/approval/rejection are defined at the bottom
// of this file as wrappers around Cloud Functions so expiry, one-time use,
// unique usernames, validation, and password hashing are enforced on the server.

/**
 * Create a new enrollment form submission (Legacy)
 */
export async function createEnrollmentForm(
  data: EnrollmentFormDTO,
  submittedBy: string,
  batchId: string,
): Promise<string> {
  const res = await submitBatchEnrollment({ ...data, batchId });
  return res.formId;
}

/**
 * Update an existing enrollment form
 */
export async function updateEnrollmentForm(
  formId: string,
  updates: Partial<EnrollmentFormDTO>,
): Promise<void> {
  const docRef = doc(db, ENROLLMENT_FORMS_COLLECTION, formId);
  await updateDoc(docRef, {
    ...updates,
    updatedAt: Timestamp.now(),
  });
}

/**
 * Get all enrollment forms for a batch
 */
export async function getEnrollmentFormsByBatch(
  batchId: string,
): Promise<EnrollmentForm[]> {
  const q = query(
    collection(db, ENROLLMENT_FORMS_COLLECTION),
    where("batchId", "==", batchId),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map(
    (doc) =>
      ({
        id: doc.id,
        ...doc.data(),
      }) as EnrollmentForm,
  );
}

/**
 * Get a single enrollment form by ID
 */
export async function getEnrollmentFormById(
  formId: string,
): Promise<EnrollmentForm | null> {
  const docRef = doc(db, ENROLLMENT_FORMS_COLLECTION, formId);
  const snapshot = await getDoc(docRef);
  if (!snapshot.exists()) return null;
  return {
    id: snapshot.id,
    ...snapshot.data(),
  } as EnrollmentForm;
}

/**
 * Delete an enrollment form
 */
export async function deleteEnrollmentForm(formId: string): Promise<void> {
  await deleteDoc(doc(db, ENROLLMENT_FORMS_COLLECTION, formId));
}

/**
 * Get all enrollment forms (admin only)
 */
export async function getAllEnrollmentForms(): Promise<EnrollmentForm[]> {
  const snapshot = await getDocs(collection(db, ENROLLMENT_FORMS_COLLECTION));
  const items = snapshot.docs.map(
    (doc) =>
      ({
        id: doc.id,
        ...doc.data(),
      }) as EnrollmentForm,
  );
  items.sort((a, b) => {
    const timeA =
      (a.submittedAt as any)?.toMillis?.() ||
      (a.submittedAt ? new Date(a.submittedAt as any).getTime() : 0);
    const timeB =
      (b.submittedAt as any)?.toMillis?.() ||
      (b.submittedAt ? new Date(b.submittedAt as any).getTime() : 0);
    return timeB - timeA;
  });
  return items;
}

export function subscribeToAllEnrollmentForms(
  callback: (forms: EnrollmentForm[]) => void,
): () => void {
  const colRef = collection(db, ENROLLMENT_FORMS_COLLECTION);
  return onSnapshot(
    colRef,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as EnrollmentForm[];
      items.sort((a, b) => {
        const timeA =
          (a.submittedAt as any)?.toMillis?.() ||
          (a.submittedAt ? new Date(a.submittedAt as any).getTime() : 0);
        const timeB =
          (b.submittedAt as any)?.toMillis?.() ||
          (b.submittedAt ? new Date(b.submittedAt as any).getTime() : 0);
        return timeB - timeA;
      });
      callback(items);
    },
    (err) => {
      console.error("Error subscribing to enrollment forms:", err);
    },
  );
}

// ─────────────────────────────────────────────────────────────
// SHAREABLE LINK OPERATIONS
// ─────────────────────────────────────────────────────────────

export function generateShareableToken(): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let token = "";
  for (let i = 0; i < 32; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
}

export async function createShareableLink(
  batchId: string,
  expirationDays?: number,
): Promise<ShareableFormLink> {
  const token = generateShareableToken();
  const now = Timestamp.now();
  let expiresAt: Timestamp | undefined;

  if (expirationDays) {
    const expireDate = new Date();
    expireDate.setDate(expireDate.getDate() + expirationDays);
    expiresAt = Timestamp.fromDate(expireDate);
  }

  const linkData: Omit<ShareableFormLink, "id"> = {
    formId: "",
    batchId,
    token,
    createdAt: now,
    expiresAt,
    clickCount: 0,
    status: "active",
  };

  const docRef = await addDoc(
    collection(db, SHAREABLE_LINKS_COLLECTION),
    linkData,
  );

  return {
    id: docRef.id,
    ...linkData,
  };
}

export async function getShareableLinkByToken(
  token: string,
): Promise<ShareableFormLink | null> {
  const q = query(
    collection(db, SHAREABLE_LINKS_COLLECTION),
    where("token", "==", token),
  );
  const snapshot = await getDocs(q);

  if (snapshot.empty) return null;

  const doc = snapshot.docs[0];
  const linkData = doc.data() as Omit<ShareableFormLink, "id">;

  if (linkData.expiresAt) {
    const now = new Date();
    const expiryDate = new Date(
      (linkData.expiresAt as Timestamp).toDate?.() ||
        (linkData.expiresAt as Date),
    );
    if (now > expiryDate) {
      return null;
    }
  }

  return {
    id: doc.id,
    ...linkData,
  };
}

export async function recordShareableLinkClick(linkId: string): Promise<void> {
  const docRef = doc(db, SHAREABLE_LINKS_COLLECTION, linkId);
  const currentDoc = await getDoc(docRef);
  const currentClickCount = currentDoc.data()?.clickCount || 0;
  await updateDoc(docRef, {
    clickCount: currentClickCount + 1,
    lastClickedAt: Timestamp.now(),
  });
}

export async function getShareableLinksByBatch(
  batchId: string,
): Promise<ShareableFormLink[]> {
  const q = query(
    collection(db, SHAREABLE_LINKS_COLLECTION),
    where("batchId", "==", batchId),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map(
    (doc) =>
      ({
        id: doc.id,
        ...doc.data(),
      }) as ShareableFormLink,
  );
}

export async function revokeShareableLink(linkId: string): Promise<void> {
  await updateDoc(doc(db, SHAREABLE_LINKS_COLLECTION, linkId), {
    status: "revoked",
  });
}

export async function getBatchById(batchId: string): Promise<{
  id: string;
  name: string;
  description?: string;
  schedule?: string;
  kind?: "course" | "test";
} | null> {
  const docRef = doc(db, "batches", batchId);
  const snapshot = await getDoc(docRef);
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  return {
    id: snapshot.id,
    name: data.name || "",
    description: data.description || "",
    schedule: data.schedule || "",
    kind: data.kind === "test" ? "test" : "course",
  };
}

export async function getOpenEnrollmentBatches(): Promise<
  Array<{ id: string; name: string; description?: string; schedule?: string; kind?: "course" | "test" }>
> {
  const [batchSnap, cfgSnap] = await Promise.all([
    getDocs(collection(db, "batches")),
    getDocs(collection(db, BATCH_ENROLLMENT_CONFIGS_COLLECTION)),
  ]);
  const closedSet = new Set<string>();
  cfgSnap.forEach((d) => {
    if (d.id !== DEFAULT_DECLARATION_DOC_ID && d.data()?.isOpen === false) {
      closedSet.add(d.id);
    }
  });
  return batchSnap.docs
    .filter((d) => !closedSet.has(d.id))
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || d.id),
        description: String(data.description || ""),
        schedule: String(data.schedule || ""),
        kind: data.kind === "test" ? "test" : "course",
      };
    });
}

/** Server-side: create a per-student one-time enrollment URL expiring in 10 minutes. */
export async function createEnrollmentInvite(params: {
  batchId?: string;
  scheduledFormId?: string;
  label?: string;
} = {}): Promise<{ token: string; batchId: string; expiresAtMs: number; url: string }> {
  const fn = httpsCallable<
    { batchId?: string; scheduledFormId?: string; label?: string },
    { token: string; batchId: string; expiresAtMs: number }
  >(functions, "createEnrollmentInvite");
  const { data } = await fn(params);
  return {
    ...data,
    url: buildShareableFormUrl(data.token),
  };
}

/** Server-side: validate a per-student/shareable enrollment link token. */
export async function validateEnrollmentLink(token: string): Promise<{
  valid: boolean;
  reason?: "expired" | "used" | "revoked" | "not_found";
  message?: string;
  batchId?: string;
  scheduledFormId?: string;
  oneTime?: boolean;
  expiresAtMs?: number | null;
}> {
  const fn = httpsCallable<{ token: string }, any>(functions, "validateEnrollmentLink");
  const { data } = await fn({ token });
  return data;
}

/** Server-side: submit enrollment application with full validation, one-time link & hashing. */
export async function submitBatchEnrollment(data: EnrollmentFormDTO): Promise<{
  formId: string;
  username: string;
  password: string;
  studentId: string;
  balanceDueDate?: string;
}> {
  const fn = httpsCallable<
    EnrollmentFormDTO,
    { formId: string; username: string; password: string; studentId: string; balanceDueDate?: string }
  >(functions, "submitEnrollmentApplication");
  const res = await fn(data);
  return res.data;
}

/** Server-side: approve enrollment application & populate student record for dashboard. */
export async function approveStudentEnrollment(
  formId: string,
  batchId?: string,
): Promise<{ studentDocId: string; status: string }> {
  const fn = httpsCallable<{ formId: string; batchId?: string }, { studentDocId: string; status: string }>(
    functions,
    "approveEnrollmentApplication",
  );
  const res = await fn({ formId, ...(batchId ? { batchId } : {}) });
  return res.data;
}

/** Server-side: reject enrollment application & block login. */
export async function rejectStudentEnrollment(
  formId: string,
  reason: string = "Application rejected by admin",
): Promise<void> {
  const fn = httpsCallable<{ formId: string; reason: string }, any>(
    functions,
    "rejectEnrollmentApplication",
  );
  await fn({ formId, reason });
}

/** Server-side: reset a student's portal username/password (hashed). */
export async function setStudentPortalCredentials(params: {
  studentDocId: string;
  username: string;
  password: string;
}): Promise<{ studentDocId: string; username: string }> {
  const fn = httpsCallable<
    { studentDocId: string; username: string; password: string },
    { studentDocId: string; username: string }
  >(functions, "setStudentPortalCredentials");
  const res = await fn(params);
  return res.data;
}

export function buildShareableFormUrl(token: string): string {
  const baseUrl = window.location.origin;
  return `${baseUrl}/enrollment-form/${token}`;
}

export function generateShareableUrl(token: string): string {
  return buildShareableFormUrl(token);
}

/**
 * Direct public enrollment URL for a batch
 */
export function getDirectBatchEnrollmentUrl(batchId: string): string {
  const baseUrl = window.location.origin;
  return `${baseUrl}/enroll/${batchId}`;
}
