import React, {
  createContext,
  useContext,
  useState,
  ReactNode,
  useEffect,
} from "react";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInAnonymously,
  signInWithCustomToken,
  User as FirebaseUser,
} from "firebase/auth";
import { getFunctions, httpsCallable } from "firebase/functions";
import { auth, db } from "../../config/firebase";
import { saveGuestProfile } from "../features/exams/examApi";
import {
  normalizeStudentBatchIds,
  resolveActiveBatchId,
  writeStoredActiveBatch,
  clearStoredActiveBatch,
} from "../features/students/studentBatchUtils";
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { mentorLoginEmail } from "../features/mentors/mentorApi";
import {
  isPortalAccount,
  isTempBatchAccount,
  resumeRegisteredDevice,
  signInStudentWithServer,
} from "../features/auth/studentAccount";
import { clearDeviceBinding, readDeviceBinding } from "../features/auth/deviceLogin";
import { verifyStudentAccessOnServer } from "../features/security/accessSecurityApi";

export type UserRole = "admin" | "student" | "mentor";

// ── Single-device session ─────────────────────────────────────────────────────
const STUDENT_SESSION_KEY = "ka_student_session";

function generateSessionToken(): string {
  try {
    const arr = new Uint8Array(18);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    // Fallback for older browsers / non-secure contexts where Web Crypto is unavailable.
    return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
  }
}

/** Prefer redirect on devices where popups are unreliable. */
function shouldPreferGoogleRedirect(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isMobile = /iPhone|iPad|iPod|Android/i.test(ua);
  const isInAppBrowser =
    /FBAN|FBAV|Instagram|Line\/|WhatsApp|MicroMessenger/i.test(ua);
  const isOldOrStrictSafari =
    /Safari/i.test(ua) && !/Chrome|CriOS|Edg|Chromium|Android/i.test(ua);
  return isMobile || isInAppBrowser || isOldOrStrictSafari;
}

const GOOGLE_LOGIN_ERROR_KEY = "ka_google_login_error";

export function consumeGoogleLoginError(): string | null {
  try {
    const msg = sessionStorage.getItem(GOOGLE_LOGIN_ERROR_KEY);
    if (msg) sessionStorage.removeItem(GOOGLE_LOGIN_ERROR_KEY);
    return msg;
  } catch {
    return null;
  }
}

function storeGoogleLoginError(message: string) {
  try {
    sessionStorage.setItem(GOOGLE_LOGIN_ERROR_KEY, message);
  } catch {
    /* ignore */
  }
}

function getDeviceInfo(): string {
  const ua = navigator.userAgent;
  let browser = "Browser";
  if (ua.includes("Firefox")) browser = "Firefox";
  else if (ua.includes("Edg")) browser = "Edge";
  else if (ua.includes("Chrome")) browser = "Chrome";
  else if (ua.includes("Safari")) browser = "Safari";

  let os = "Unknown OS";
  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Mac")) os = "macOS";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
  else if (ua.includes("Linux")) os = "Linux";

  return `${browser} on ${os}`;
}

async function writeStudentSession(studentRecordId: string): Promise<string> {
  const sessionToken = generateSessionToken();
  localStorage.setItem(
    STUDENT_SESSION_KEY,
    JSON.stringify({ studentRecordId, sessionToken }),
  );
  try {
    await updateDoc(doc(db, "students", studentRecordId), {
      activeSessionToken: sessionToken,
      activeDevice: getDeviceInfo(),
      activeDeviceLoginAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Error updating active session in Firestore:", err);
  }
  return sessionToken;
}

/** Admin utility: clears the active device lock so the student can log in fresh. */
export async function resetStudentDevice(studentDocId: string): Promise<void> {
  await updateDoc(doc(db, "students", studentDocId), {
    activeSessionToken: deleteField(),
    activeDevice: deleteField(),
    activeDeviceLoginAt: deleteField(),
    // The phone app keeps its own lock (so phone + laptop can be signed in together).
    activeMobileSessionToken: deleteField(),
    activeMobileDevice: deleteField(),
    activeMobileLoginAt: deleteField(),
  } as any);
}
// ─────────────────────────────────────────────────────────────────────────────

interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  /**
   * Full portal admins omit this (or "full"). Co-hosts created via Co-Host
   * Management have "cohost" and only get Live Classes access.
   */
  adminKind?: "full" | "cohost";
  studentId?: string;
  /** Active batch for media/tests (switcher). */
  batchId?: string;
  /** All enrolled batches. */
  batchIds?: string[];
  studentRecordId?: string;
  photoURL?: string;
  isGuestExamParticipant?: boolean;
  guestExamTestId?: string;
  /** Temporary shared-batch login session metadata. */
  isTempBatchUser?: boolean;
  tempBatchId?: string;
  tempSessionId?: string;
  /** Mentors only: what the admin assigned to them. */
  mentorSubjects?: string[];
  mentorBatchIds?: string[];
}

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string, role: UserRole) => Promise<boolean>;
  loginStudentWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  /** Username + password login for students who cannot use Google Sign-In. */
  loginStudentWithUsername: (
    username: string,
    password: string,
  ) => Promise<{ success: boolean; error?: string }>;
  /** Back into the account this browser was registered to by a one-time login. */
  continueOnThisDevice: () => Promise<{ success: boolean; error?: string }>;
  loginGuestForExam: (params: {
    name: string;
    email: string;
    testId: string;
  }) => Promise<{ success: boolean; error?: string }>;
  signupAdmin: (
    name: string,
    email: string,
    password: string,
  ) => Promise<{ success: boolean; error?: string }>;
  /** Switch active batch for multi-batch students. */
  setActiveBatch: (batchId: string) => Promise<void>;
  logout: () => Promise<void>;
  isAuthenticated: boolean;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const isLoggingInRef = React.useRef(false);

  const fetchUserData = async (
    firebaseUser: FirebaseUser,
    options?: { isFreshLogin?: boolean; targetRole?: UserRole },
  ): Promise<User | null> => {
    try {
      const userDocRef = doc(db, "users", firebaseUser.uid);
      const userDocSnap = await getDoc(userDocRef);

      let userData = userDocSnap.exists() ? userDocSnap.data() : null;

      // Mentors are resolved first: they must never pass through the admin
      // self-healing below, whichever login page they used.
      if (userData?.role === "mentor") {
        const mentorSnap = await getDoc(doc(db, "mentors", firebaseUser.uid));
        const mentor = mentorSnap.data();
        if (!mentor || mentor.active !== true) {
          await signOut(auth);
          return null;
        }
        return {
          id: firebaseUser.uid,
          email: firebaseUser.email || "",
          name: String(mentor.name || userData.name || "Mentor"),
          role: "mentor",
          mentorSubjects: Array.isArray(mentor.subjects) ? mentor.subjects : [],
          mentorBatchIds: Array.isArray(mentor.batchIds) ? mentor.batchIds : [],
        };
      }

      // Check if user is registered in admins collection
      let isDocInAdmins = false;
      let adminDocData: any = null;
      if (firebaseUser.email) {
        try {
          const adminSnap = await getDoc(doc(db, "admins", firebaseUser.uid));
          if (adminSnap.exists()) {
            isDocInAdmins = true;
            adminDocData = adminSnap.data();
          } else {
            const adminQuery = query(
              collection(db, "admins"),
              where("email", "==", firebaseUser.email.trim().toLowerCase()),
            );
            const qSnap = await getDocs(adminQuery);
            if (!qSnap.empty) {
              isDocInAdmins = true;
              adminDocData = qSnap.docs[0].data();
            }
          }
        } catch (e) {
          console.warn("[AUTH] Error checking admins collection:", e);
        }
      }

      // Determine active role based on targetRole login intent or presence in admins collection
      let role: UserRole = "student";
      if (options?.targetRole === "admin" || isDocInAdmins) {
        role = "admin";
      } else if (userData?.role === "admin") {
        role = "admin";
      } else {
        role = (userData?.role as UserRole) || "student";
      }

      // Self-healing / Promotion: If users/{uid} does not exist OR had role "student" but logging in as admin
      const adminName =
        adminDocData?.name ||
        firebaseUser.displayName ||
        (typeof userData?.name === "string" &&
        userData.name.trim() &&
        userData.role === "admin"
          ? userData.name.trim()
          : undefined) ||
        (firebaseUser.email ? firebaseUser.email.split("@")[0] : "Admin");
      const adminKind =
        adminDocData?.kind === "cohost" ||
        adminDocData?.adminKind === "cohost" ||
        userData?.adminKind === "cohost"
          ? "cohost"
          : "full";

      // Only heal for real admins. A brand-new student/guest uid also has no users
      // doc for a moment (the login flow writes it right after sign-in), and
      // provisioning here used to stamp role "admin" onto those student accounts.
      const hasPoisonedAdminStudentFields = Boolean(
        userData &&
          (userData.studentRecordId ||
            userData.studentId ||
            userData.batchId ||
            (Array.isArray(userData.batchIds) && userData.batchIds.length > 0)),
      );

      if (
        role === "admin" &&
        (!userData ||
          userData.role !== "admin" ||
          (adminDocData?.name && userData.name !== adminDocData.name) ||
          hasPoisonedAdminStudentFields)
      ) {
        console.warn(
          "[AUTH] Auto-provisioning/healing admin doc for UID:",
          firebaseUser.uid,
          "Email:",
          firebaseUser.email,
          "Name:",
          adminName,
        );

        const cleanedUserData = { ...(userData || {}) };
        delete cleanedUserData.studentRecordId;
        delete cleanedUserData.studentId;
        delete cleanedUserData.batchId;
        delete cleanedUserData.batchIds;
        if (hasPoisonedAdminStudentFields) {
          delete cleanedUserData.photoURL;
        }

        userData = {
          ...cleanedUserData,
          role: "admin",
          name: adminName,
          email: firebaseUser.email || "",
          adminKind,
        };

        await setDoc(
          userDocRef,
          {
            role: "admin",
            name: adminName,
            email: firebaseUser.email || "",
            adminKind,
            studentRecordId: deleteField(),
            studentId: deleteField(),
            batchId: deleteField(),
            batchIds: deleteField(),
            ...(hasPoisonedAdminStudentFields ? { photoURL: deleteField() } : {}),
            updatedAt: new Date().toISOString(),
          },
          { merge: true },
        );
        console.log(
          "[AUTH] Auto-healed and saved users/{uid} doc with role 'admin' and name:",
          adminName,
          "for:",
          firebaseUser.uid,
        );
      }

      if (userData) {
        let name =
          (role === "admin" && adminDocData?.name) ||
          (typeof userData.name === "string" && userData.name.trim()) ||
          firebaseUser.displayName ||
          "";
        // Admin accounts never inherit student profile photos or student record links.
        let photoURL: string | undefined =
          role === "student" &&
          typeof userData.photoURL === "string" &&
          userData.photoURL.trim()
            ? userData.photoURL.trim()
            : undefined;
        let studentRecordId =
          role === "student" && typeof userData.studentRecordId === "string"
            ? userData.studentRecordId
            : undefined;
        let studentId =
          role === "student" && typeof userData.studentId === "string"
            ? userData.studentId
            : undefined;
        let batchId =
          role === "student" && typeof userData.batchId === "string"
            ? userData.batchId
            : undefined;
        let batchIds: string[] =
          role === "student" && Array.isArray(userData.batchIds)
            ? (userData.batchIds as unknown[])
                .map((id) => String(id || "").trim())
                .filter(Boolean)
            : [];

        if (role === "student") {
          const email = (
            firebaseUser.email ||
            (typeof userData.email === "string" ? userData.email : "")
          )
            .trim()
            .toLowerCase();

          type StudentDoc = {
            name?: string;
            email?: string;
            photoURL?: string;
            studentId?: string;
            batchId?: string;
            batchIds?: string[];
            activeSessionToken?: string;
          };

          let studentData: StudentDoc | null = null;

          if (studentRecordId) {
            const stSnap = await getDoc(doc(db, "students", studentRecordId));
            if (stSnap.exists()) {
              const candidate = stSnap.data() as StudentDoc;
              const candidateEmail = (candidate.email || "").trim().toLowerCase();
              // For non-anonymous email sign-ins, never bind a record belonging to another email.
              if (
                !firebaseUser.isAnonymous &&
                !isPortalAccount(firebaseUser.uid) &&
                email &&
                candidateEmail &&
                candidateEmail !== email
              ) {
                studentRecordId = undefined;
              } else {
                studentData = candidate;
              }
            } else {
              studentRecordId = undefined;
            }
          }

          if (!studentData && email) {
            const studentQuery = query(
              collection(db, "students"),
              where("email", "==", email),
            );
            const studentSnap = await getDocs(studentQuery);
            if (!studentSnap.empty) {
              studentRecordId = studentSnap.docs[0].id;
              studentData = studentSnap.docs[0].data() as StudentDoc;
            }
          }

          if (studentData && studentRecordId) {
            if (studentData.name?.trim()) name = studentData.name.trim();
            const docPhoto =
              typeof studentData.photoURL === "string" &&
              studentData.photoURL.trim()
                ? studentData.photoURL.trim()
                : undefined;
            // Treat the student record photo as truth (only falling back to Google avatar if cleared).
            photoURL = docPhoto ?? firebaseUser.photoURL ?? undefined;
            if (studentData.studentId) studentId = studentData.studentId;

            batchIds = normalizeStudentBatchIds(studentData);
            batchId = resolveActiveBatchId({
              batchIds,
              studentRecordId,
              preferredFromUserDoc: batchId,
            });

            void setDoc(
              userDocRef,
              {
                studentRecordId,
                studentId: studentId ?? null,
                batchId: batchId ?? null,
                batchIds,
                photoURL: photoURL ?? deleteField(),
                updatedAt: new Date().toISOString(),
              },
              { merge: true },
            );
          }

          // ── Single-device enforcement (skip for anonymous/guest users and fresh login flows) ──
          if (
            studentRecordId &&
            !firebaseUser.isAnonymous &&
            !isPortalAccount(firebaseUser.uid) &&
            !options?.isFreshLogin &&
            !isLoggingInRef.current
          ) {
            const localRaw = localStorage.getItem(STUDENT_SESSION_KEY);
            if (localRaw) {
              try {
                const { studentRecordId: localId, sessionToken: localToken } =
                  JSON.parse(localRaw) as {
                    studentRecordId: string;
                    sessionToken: string;
                  };
                if (localId === studentRecordId) {
                  const firestoreToken = studentData?.activeSessionToken;
                  if (firestoreToken && localToken !== firestoreToken) {
                    localStorage.removeItem(STUDENT_SESSION_KEY);
                    sessionStorage.setItem("ka_kicked_reason", "other_device");
                    await signOut(auth);
                    return null;
                  }
                }
              } catch {
                /* malformed localStorage — ignore */
              }
            }
          }
          // ────────────────────────────────────────────────────────────────
        } else if (
          role === "admin" &&
          typeof userData.name === "string" &&
          userData.name.trim()
        ) {
          name = userData.name.trim();
        }

        if (role === "student" && !photoURL && firebaseUser.photoURL) {
          photoURL = firebaseUser.photoURL;
        }

        const resolvedAdminKind: "full" | "cohost" | undefined =
          role === "admin" ? adminKind : undefined;

        return {
          id: firebaseUser.uid,
          email: firebaseUser.email || userData.email || "",
          name,
          role,
          adminKind: resolvedAdminKind,
          studentId,
          batchId,
          batchIds: batchIds.length ? batchIds : undefined,
          studentRecordId,
          photoURL,
          isGuestExamParticipant: userData.isGuestExamParticipant === true,
          guestExamTestId:
            typeof userData.guestExamTestId === "string"
              ? userData.guestExamTestId
              : undefined,
          isTempBatchUser:
            userData.isTempBatchUser === true || isTempBatchAccount(firebaseUser.uid),
          tempBatchId:
            typeof userData.tempBatchId === "string"
              ? userData.tempBatchId
              : undefined,
          tempSessionId:
            typeof userData.tempSessionId === "string"
              ? userData.tempSessionId
              : isTempBatchAccount(firebaseUser.uid)
                ? firebaseUser.uid.slice(5)
                : undefined,
        };
      }
      return null;
    } catch (error) {
      console.error("Error fetching user data:", error);
      return null;
    }
  };

  useEffect(() => {
    let cancelled = false;

    // ── Mutable coordination flags (plain vars — no stale-closure risk) ──────
    // True once getRedirectResult processing (+ any completeStudentGoogleSignIn)
    // has fully resolved. The onAuthStateChanged handler buffers its first
    // emission until this flips so we never override a redirect-built user.
    let redirectProcessingComplete = false;
    // The auth state payload received while redirect was still in-flight.
    // `undefined` means onAuthStateChanged hasn't fired yet.
    let bufferedAuthUser: FirebaseUser | null | undefined = undefined;
    // Set to true when the redirect path itself built and set the user.
    // Prevents the subsequent onAuthStateChanged emission from calling
    // fetchUserData again (which can return null due to write-consistency lag).
    let userWasSetByRedirect = false;

    const resolveAuthUser = async (firebaseUser: FirebaseUser | null) => {
      // An explicit login flow is running and will setUser itself once it has
      // written users/{uid}; resolving here would race it with a half-built profile.
      if (isLoggingInRef.current) {
        if (!cancelled) setLoading(false);
        return;
      }
      if (firebaseUser) {
        const userData = await fetchUserData(firebaseUser);
        if (!cancelled) setUser(userData);
      } else if (!cancelled) {
        setUser(null);
      }
      if (!cancelled) setLoading(false);
    };

    // ── 1. Subscribe IMMEDIATELY — never miss the first auth state emission ──
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (cancelled) return;

      if (!redirectProcessingComplete) {
        // Redirect processing is still in-flight; buffer this emission.
        // boot()'s finally block will handle it once the result is known.
        bufferedAuthUser = firebaseUser;
        return;
      }

      // The redirect path already built the correct user — skip the extra
      // fetchUserData round-trip that could race with write-consistency lag.
      if (userWasSetByRedirect) {
        userWasSetByRedirect = false; // allow future auth changes to process normally
        if (!cancelled) setLoading(false);
        return;
      }

      await resolveAuthUser(firebaseUser);
    });

    // ── 2. Process redirect result in parallel with the listener ─────────────
    const boot = async () => {
      try {
        // getRedirectResult can hang when the browser blocks third-party
        // storage for the auth domain; never let it keep the app "loading".
        const redirectResult = await Promise.race([
          getRedirectResult(auth),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 10000)),
        ]);

        if (redirectResult?.user && !cancelled) {
          const completed = await completeStudentGoogleSignIn(
            redirectResult.user,
          );
          if (!cancelled) {
            if (!completed.success) {
              storeGoogleLoginError(
                completed.error || "Google sign-in failed.",
              );
              setUser(null);
            } else {
              setUser(completed.user || null);
              userWasSetByRedirect = true;
            }
            // Explicitly resolve loading here — don't wait for onAuthStateChanged.
            setLoading(false);
          }
        }
      } catch (error) {
        console.error("Google redirect login error:", error);
        if (!cancelled) {
          storeGoogleLoginError("Google sign-in failed. Please try again.");
          setUser(null);
        }
      } finally {
        if (cancelled) return;

        // Unlock the auth state handler for all future emissions.
        redirectProcessingComplete = true;

        if (!userWasSetByRedirect) {
          if (bufferedAuthUser !== undefined) {
            // An auth state arrived while we were processing the redirect;
            // handle it now that we know there was no (or a failed) redirect.
            await resolveAuthUser(bufferedAuthUser);
          }
          // If bufferedAuthUser is still undefined, onAuthStateChanged hasn't
          // fired yet. It will fire naturally now that the flag is true and
          // will call resolveAuthUser directly.
        }
        // If userWasSetByRedirect=true, loading was already set above.
      }
    };

    boot();

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  async function completeStudentGoogleSignIn(
    firebaseUser: FirebaseUser,
  ): Promise<{ success: boolean; error?: string; user?: User | null }> {
    const signedInEmail = (firebaseUser.email || "").trim().toLowerCase();

    console.log(
      "[STUDENT_AUTH] completeStudentGoogleSignIn called for email:",
      signedInEmail,
      "UID:",
      firebaseUser.uid,
    );

    if (!signedInEmail) {
      console.error("[STUDENT_AUTH] No email associated with Google Account!");
      await signOut(auth);
      return {
        success: false,
        error: "Google account email not found. Please try another account.",
      };
    }

    let studentSnap = await getDocs(
      query(collection(db, "students"), where("email", "==", signedInEmail)),
    );
    console.log(
      "[STUDENT_AUTH] Direct Firestore student query result count:",
      studentSnap.docs.length,
    );

    // Fallback: search for legacy records with un-trimmed or un-lowercased email
    if (studentSnap.empty) {
      console.warn(
        "[STUDENT_AUTH] Direct email query returned 0 matches. Executing fallback scan over 'students' collection...",
      );
      try {
        const allStudentsSnap = await getDocs(collection(db, "students"));
        const matchDoc = allStudentsSnap.docs.find(
          (docSnap) =>
            String(docSnap.data().email || "")
              .trim()
              .toLowerCase() === signedInEmail,
        );
        if (matchDoc) {
          console.log(
            "[STUDENT_AUTH] Fallback search matched student doc ID:",
            matchDoc.id,
          );
          studentSnap = {
            empty: false,
            docs: [matchDoc],
          } as any;
        } else {
          console.error(
            "[STUDENT_AUTH] Fallback search found no student with email matching:",
            signedInEmail,
          );
        }
      } catch (fallbackErr) {
        console.error("[STUDENT_AUTH] Fallback search error:", fallbackErr);
      }
    }

    if (studentSnap.empty) {
      // Check if candidate registered via batch enrollment form and is pending admin approval
      try {
        const enrollQuery = query(
          collection(db, "enrollmentForms"),
          where("submittedBy", "==", signedInEmail),
        );
        const enrollSnap = await getDocs(enrollQuery);
        if (!enrollSnap.empty) {
          const enrollData = enrollSnap.docs[0].data();
          if (
            enrollData.approvalStatus === "pending" ||
            (!enrollData.approvalStatus && enrollData.status === "submitted")
          ) {
            await signOut(auth);
            return {
              success: false,
              error:
                "Your enrollment is pending admin approval. Once approved by the administrator, your student account will be activated.",
            };
          }
        }
      } catch (enrollErr) {
        console.warn(
          "[STUDENT_AUTH] Error checking pending enrollment forms:",
          enrollErr,
        );
      }

      console.error(
        "[STUDENT_AUTH] Google sign-in REJECTED: No student record found in Firestore for email:",
        signedInEmail,
      );
      await signOut(auth);
      return {
        success: false,
        error: `This Google account (${signedInEmail}) is not registered as a student. Contact your admin or try username & password.`,
      };
    }

    const studentDocRef = studentSnap.docs[0];
    const studentRecord = studentDocRef.data() as {
      name?: string;
      email?: string;
      studentId?: string;
      batchId?: string;
      batchIds?: string[];
      photoURL?: string;
      status?: string;
      approvalStatus?: string;
    };
    const studentRecordId = studentDocRef.id;

    if (studentRecord.approvalStatus === "rejected") {
      await signOut(auth);
      return {
        success: false,
        error:
          "Your enrollment application was rejected. Please contact the administrator.",
      };
    }

    if (
      studentRecord.approvalStatus === "pending" ||
      studentRecord.status === "pending_approval"
    ) {
      await signOut(auth);
      return {
        success: false,
        error:
          "Your enrollment is pending admin approval. Once approved by the administrator, your student account will be activated.",
      };
    }

    if (studentRecord.status === "inactive") {
      await signOut(auth);
      return {
        success: false,
        error: "Your student account is inactive. Please contact your admin.",
      };
    }
    // Enforce server-side per-student IP blocking / allowlisting on Google Sign-In
    const ipCheck = await verifyStudentAccessOnServer({
      source: "google",
      studentRecordId,
    }).catch(() => ({ allowed: true as const }));
    if (!ipCheck.allowed) {
      await signOut(auth);
      return {
        success: false,
        error:
          ipCheck.message ||
          "Access from your IP address is blocked by the administrator.",
      };
    }

    const batchIds = normalizeStudentBatchIds(studentRecord);
    const activeBatchId = resolveActiveBatchId({
      batchIds,
      studentRecordId,
      preferredFromUserDoc: studentRecord.batchId,
    });

    if (activeBatchId) {
      writeStoredActiveBatch(studentRecordId, activeBatchId);
    }

    const userName =
      studentRecord.name?.trim() || firebaseUser.displayName || "Student";
    const photoURL: string | undefined =
      (typeof studentRecord.photoURL === "string" &&
      studentRecord.photoURL.trim()
        ? studentRecord.photoURL.trim()
        : undefined) ??
      firebaseUser.photoURL ??
      undefined;

    await setDoc(
      doc(db, "users", firebaseUser.uid),
      {
        role: "student",
        name: userName,
        email: signedInEmail,
        studentId: studentRecord.studentId,
        batchId: activeBatchId ?? null,
        batchIds,
        studentRecordId,
        isGuestExamParticipant: false,
        guestExamTestId: null,
        photoURL: photoURL ?? deleteField(),
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );

    await writeStudentSession(studentRecordId);

    // Build the User object directly from the data we already hold in memory.
    // Calling fetchUserData here would add an extra Firestore read that can
    // return null due to write-consistency lag on the doc we just wrote —
    // which was the root cause of "success: true but user: null" after redirects.
    const studentUser: User = {
      id: firebaseUser.uid,
      email: signedInEmail,
      name: userName,
      role: "student",
      studentId: studentRecord.studentId,
      batchId: activeBatchId ?? undefined,
      batchIds: batchIds.length ? batchIds : undefined,
      studentRecordId,
      photoURL,
      isGuestExamParticipant: false,
    };

    return { success: true, user: studentUser };
  }

  const login = async (
    emailInput: string,
    passwordInput: string,
    role: UserRole,
  ): Promise<boolean> => {
    isLoggingInRef.current = true;
    const cleanEmail =
      role === "mentor" ? mentorLoginEmail(emailInput) : emailInput.trim().toLowerCase();
    const cleanPassword = passwordInput.trim();
    console.log(
      `[AUTH_LOGIN] Attempting login for email: "${cleanEmail}" with role: "${role}"`,
    );

    try {
      const result = await signInWithEmailAndPassword(
        auth,
        cleanEmail,
        cleanPassword,
      );
      console.log(
        `[AUTH_LOGIN] Firebase Auth signInWithEmailAndPassword SUCCESS! UID: ${result.user.uid}`,
      );
      const userData = await fetchUserData(result.user, {
        isFreshLogin: true,
        targetRole: role,
      });
      console.log("[AUTH_LOGIN] fetchUserData returned:", userData);

      if (userData && userData.role === role) {
        // Register this device as the active session for students
        if (role === "student" && userData.studentRecordId) {
          await writeStudentSession(userData.studentRecordId);
        }
        setUser(userData);
        console.log(
          `[AUTH_LOGIN] Login SUCCESS for ${userData.name} (${userData.email}) as ${userData.role}`,
        );
        return true;
      }
      console.warn(
        `[AUTH_LOGIN] Role mismatch or missing userData! Fetched role: "${userData?.role}", Expected role: "${role}"`,
      );
      await signOut(auth);
      setUser(null);
      return false;
    } catch (error: any) {
      console.error(
        "[AUTH_LOGIN] Firebase Auth login failed:",
        error?.code,
        error?.message || error,
      );
      return false;
    } finally {
      isLoggingInRef.current = false;
    }
  };

  const loginStudentWithGoogle = async (): Promise<{
    success: boolean;
    error?: string;
  }> => {
    isLoggingInRef.current = true;
    console.log("[STUDENT_AUTH] loginStudentWithGoogle triggered");
    const provider = new GoogleAuthProvider();
    // Force account-picker even when the user already has a session.
    provider.setCustomParameters({ prompt: "select_account" });

    const startRedirect = async () => {
      console.log("[STUDENT_AUTH] Starting Google Redirect sign-in flow...");
      await signInWithRedirect(auth, provider);
      // Navigation leaves this page; callers should keep a "redirecting" state.
      return { success: true as const };
    };

    try {
      if (shouldPreferGoogleRedirect()) {
        console.log(
          "[STUDENT_AUTH] Device prefers redirect. Initiating redirect...",
        );
        return await startRedirect();
      }

      let result;
      try {
        console.log("[STUDENT_AUTH] Attempting signInWithPopup...");
        result = await signInWithPopup(auth, provider);
        console.log(
          "[STUDENT_AUTH] signInWithPopup succeeded. User:",
          result.user.email,
          "UID:",
          result.user.uid,
        );
      } catch (popupError: any) {
        console.warn(
          "[STUDENT_AUTH] Popup failed. Code:",
          popupError?.code,
          "Error:",
          popupError,
        );
        // Popups fail often on older browsers, Safari, and in-app webviews.
        if (
          popupError?.code === "auth/popup-blocked" ||
          popupError?.code === "auth/cancelled-popup-request" ||
          popupError?.code ===
            "auth/operation-not-supported-in-this-environment"
        ) {
          return await startRedirect();
        }
        if (popupError?.code === "auth/popup-closed-by-user") {
          return {
            success: false,
            error: "Sign-in was cancelled. Please try again.",
          };
        }
        // Network / unknown popup failures: try redirect once more before giving up.
        if (
          typeof popupError?.code === "string" &&
          popupError.code.startsWith("auth/")
        ) {
          try {
            return await startRedirect();
          } catch {
            throw popupError;
          }
        }
        throw popupError;
      }

      const completed = await completeStudentGoogleSignIn(result.user);
      if (!completed.success) {
        console.error(
          "[STUDENT_AUTH] completeStudentGoogleSignIn returned error:",
          completed.error,
        );
        return { success: false, error: completed.error };
      }
      console.log(
        "[STUDENT_AUTH] Student Google login SUCCESS! Setting user state.",
      );
      setUser(completed.user || null);
      return { success: true };
    } catch (error: any) {
      console.error(
        "[STUDENT_AUTH] Student Google login caught exception:",
        error,
      );
      return {
        success: false,
        error:
          error?.message || "Could not sign in with Google. Please try again.",
      };
    } finally {
      isLoggingInRef.current = false;
    }
  };

  /**
   * Sign in a student using username/email/studentId + password.
   * Verified server-side by the `studentPortalLogin` Cloud Function (scrypt hash,
   * approval status check for pending/rejected/approved, and custom auth token).
   */
  const loginStudentWithUsername = async (
    usernameInput: string,
    passwordInput: string,
  ): Promise<{ success: boolean; error?: string }> => {
    const rawInput = usernameInput.trim();
    const password = passwordInput.trim();

    if (!rawInput || !password) {
      return {
        success: false,
        error: "Please enter both username and password.",
      };
    }
    isLoggingInRef.current = true;

    try {
      const result = await signInStudentWithServer(rawInput, password);
      if (!result.success) {
        return { success: false, error: result.error };
      }

      // Temporary shared batch credential login (unique UID per login, scoped to batch)
      if (result.sessionType === "temp") {
        const tempUser: User = {
          id: result.user.uid,
          email: "",
          name: result.displayName,
          role: "student",
          studentId: result.studentId,
          batchId: result.tempBatchId,
          batchIds: [result.tempBatchId],
          isGuestExamParticipant: false,
          isTempBatchUser: true,
          tempBatchId: result.tempBatchId,
          tempSessionId: result.tempSessionId,
        };
        setUser(tempUser);
        return { success: true };
      }

      const { user: currentAuthUser, studentRecordId } = result;
      const studentSnap = await getDoc(doc(db, "students", studentRecordId));
      if (!studentSnap.exists()) {
        await signOut(auth);
        return {
          success: false,
          error: "Student record not found. Please contact your admin.",
        };
      }

      const studentData = studentSnap.data() as {
        name?: string;
        email?: string;
        studentId?: string;
        batchId?: string;
        batchIds?: string[];
        photoURL?: string;
      };

      const signedInEmail = (studentData.email || "").trim().toLowerCase();
      const batchIds = normalizeStudentBatchIds(studentData);
      const activeBatchId = resolveActiveBatchId({
        batchIds,
        studentRecordId,
        preferredFromUserDoc: studentData.batchId,
      });

      if (activeBatchId) {
        writeStoredActiveBatch(studentRecordId, activeBatchId);
      }

      const userName = studentData.name?.trim() || "Student";
      const photoURL =
        typeof studentData.photoURL === "string" && studentData.photoURL.trim()
          ? studentData.photoURL.trim()
          : undefined;

      await setDoc(
        doc(db, "users", currentAuthUser.uid),
        {
          role: "student",
          name: userName,
          email: signedInEmail,
          studentId: studentData.studentId,
          batchId: activeBatchId ?? null,
          batchIds,
          studentRecordId,
          isGuestExamParticipant: false,
          guestExamTestId: null,
          photoURL: photoURL ?? deleteField(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      );

      // A registered browser is already the only one; the old lock is for passwords.
      if (!result.registeredDevice) await writeStudentSession(studentRecordId);

      const studentUser: User = {
        id: currentAuthUser.uid,
        email: signedInEmail,
        name: userName,
        role: "student",
        studentId: studentData.studentId,
        batchId: activeBatchId ?? undefined,
        batchIds: batchIds.length ? batchIds : undefined,
        studentRecordId,
        photoURL,
        isGuestExamParticipant: false,
      };

      setUser(studentUser);
      return { success: true };
    } catch (error: any) {
      console.error("[STUDENT_AUTH] Server username login error:", error);
      return {
        success: false,
        error: error?.message || "Login failed. Please try again.",
      };
    } finally {
      isLoggingInRef.current = false;
    }
  };

  const continueOnThisDevice = async (): Promise<{ success: boolean; error?: string }> => {
    isLoggingInRef.current = true;
    try {
      const result = await resumeRegisteredDevice();
      if (!result.success) return result;
      const resumed = await fetchUserData(result.user, { isFreshLogin: true });
      if (!resumed) {
        await signOut(auth);
        return { success: false, error: "Could not open your account. Try again." };
      }
      setUser(resumed);
      return { success: true };
    } finally {
      isLoggingInRef.current = false;
    }
  };

  const loginGuestForExam = async (params: {
    name: string;
    email: string;
    testId: string;
  }): Promise<{ success: boolean; error?: string }> => {
    const name = params.name.trim();
    const email = params.email.trim().toLowerCase();
    if (!name) return { success: false, error: "Please enter your name." };
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, error: "Please enter a valid email address." };
    }
    if (!params.testId) return { success: false, error: "Test not found." };

    isLoggingInRef.current = true;
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }

      const cred = await signInAnonymously(auth);
      const uid = cred.user.uid;

      const guestStudentSnap = await getDocs(
        query(collection(db, "students"), where("email", "==", email)),
      );
      const guestStudent = guestStudentSnap.empty
        ? null
        : guestStudentSnap.docs[0];
      const guestBatchIds = guestStudent
        ? normalizeStudentBatchIds(guestStudent.data() as any)
        : [];

      await setDoc(
        doc(db, "users", uid),
        {
          role: "student",
          name: guestStudent?.data()?.name?.trim() || name,
          email,
          isGuestExamParticipant: true,
          guestExamTestId: params.testId,
          ...(guestStudent
            ? {
                studentRecordId: guestStudent.id,
                studentId: guestStudent.data()?.studentId ?? null,
                batchId:
                  guestBatchIds[0] ?? guestStudent.data()?.batchId ?? null,
                batchIds: guestBatchIds,
                ...(guestStudent.data()?.photoURL
                  ? { photoURL: guestStudent.data()?.photoURL }
                  : {}),
              }
            : {}),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      );

      await saveGuestProfile({ testId: params.testId, uid, name, email });

      const guestUser = await fetchUserData(cred.user);
      setUser(guestUser);
      return { success: true };
    } catch (error: any) {
      console.error("Guest exam login error:", error);
      if (error?.code === "auth/operation-not-allowed") {
        return {
          success: false,
          error:
            "Anonymous sign-in is disabled in Firebase. Enable it under Authentication → Sign-in method → Anonymous.",
        };
      }
      return {
        success: false,
        error: "Could not start guest session. Please try again.",
      };
    } finally {
      isLoggingInRef.current = false;
    }
  };

  const signupAdmin = async (
    name: string,
    email: string,
    password: string,
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const result = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );

      await updateProfile(result.user, { displayName: name });

      await setDoc(doc(db, "users", result.user.uid), {
        role: "admin",
        name,
        email,
        createdAt: new Date().toISOString(),
      });

      await setDoc(doc(db, "admins", result.user.uid), {
        uid: result.user.uid,
        name,
        email,
        role: "admin",
        createdAt: new Date().toISOString(),
      });

      const createdUser = await fetchUserData(result.user);
      setUser(createdUser);

      return { success: true };
    } catch (error: any) {
      console.error("Admin signup error:", error);
      return {
        success: false,
        error:
          error?.code === "auth/email-already-in-use"
            ? "This email is already registered. Please use another email."
            : error?.code === "auth/weak-password"
              ? "Password should be at least 6 characters long."
              : "Unable to create admin account. Please try again.",
      };
    }
  };

  const setActiveBatch = async (batchId: string) => {
    const nextId = batchId.trim();
    if (!user || user.role !== "student" || !user.studentRecordId) {
      throw new Error("Not signed in as a student.");
    }
    const enrolled = user.batchIds?.length
      ? user.batchIds
      : user.batchId
        ? [user.batchId]
        : [];
    if (!nextId || !enrolled.includes(nextId)) {
      throw new Error("You are not enrolled in that batch.");
    }

    writeStoredActiveBatch(user.studentRecordId, nextId);
    await setDoc(
      doc(db, "users", user.id),
      {
        batchId: nextId,
        batchIds: enrolled,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
    setUser({ ...user, batchId: nextId, batchIds: enrolled });
  };

  // Real-time force-logout listener for temporary shared-batch sessions.
  // When admin clicks "Revoke & Log Out All" or "Kick", the student is signed out immediately.
  useEffect(() => {
    if (!user?.isTempBatchUser || !user.tempSessionId) return;
    const unsub = onSnapshot(
      doc(db, "tempBatchSessions", user.tempSessionId),
      (snap) => {
        if (!snap.exists() || snap.data()?.status !== "active") {
          sessionStorage.setItem("ka_kicked_reason", "temp_revoked");
          void signOut(auth).then(() => setUser(null));
        }
      },
      () => {},
    );
    return () => unsub();
  }, [user?.isTempBatchUser, user?.tempSessionId]);

  // A session from a one-time login ends as soon as the admin removes the device.
  useEffect(() => {
    if (!user || user.role !== "student" || !user.studentRecordId) return;
    const current = auth.currentUser;
    if (!current) return;
    let unsubscribe = () => {};
    let cancelled = false;
    void current.getIdTokenResult().then(({ claims }) => {
      const bindingId = typeof claims.bindingId === "string" ? claims.bindingId : "";
      if (cancelled || !bindingId) return;
      unsubscribe = onSnapshot(
        doc(db, "studentDevices", `${user.studentRecordId}_${claims.deviceType}`),
        (snap) => {
          const record = snap.data();
          if (record && record.status === "active" && record.bindingId === bindingId) return;
          // A cached copy can be out of date, so act only on the server's answer.
          if (snap.metadata.fromCache) return;
          if (readDeviceBinding()?.bindingId === bindingId) clearDeviceBinding();
          sessionStorage.setItem("ka_kicked_reason", "device_removed");
          void signOut(auth).then(() => setUser(null));
        },
        () => {},
      );
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [user?.id, user?.role, user?.studentRecordId]);

  // Verify server-side IP policy / temp session status on session restore for students.
  useEffect(() => {
    if (!user || user.role !== "student" || user.isGuestExamParticipant) return;
    if (isLoggingInRef.current) return;
    let cancelled = false;
    verifyStudentAccessOnServer({
      source: "session",
      studentRecordId: user.studentRecordId,
    })
      .then((res) => {
        if (!cancelled && !res.allowed) {
          if (res.reason === "device_removed") clearDeviceBinding();
          sessionStorage.setItem(
            "ka_kicked_reason",
            res.reason || "access_blocked",
          );
          void signOut(auth).then(() => setUser(null));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.role, user?.studentRecordId, user?.isGuestExamParticipant]);

  const logout = async () => {
    try {
      // Clear student device session from Firestore + localStorage
      const localRaw = localStorage.getItem(STUDENT_SESSION_KEY);
      if (localRaw) {
        try {
          const { studentRecordId } = JSON.parse(localRaw) as {
            studentRecordId: string;
          };
          if (studentRecordId) {
            await updateDoc(doc(db, "students", studentRecordId), {
              activeSessionToken: deleteField(),
              activeDevice: deleteField(),
              activeDeviceLoginAt: deleteField(),
            } as any);
            clearStoredActiveBatch(studentRecordId);
          }
        } catch {
          /* ignore Firestore errors on logout */
        }
        localStorage.removeItem(STUDENT_SESSION_KEY);
      }
      await signOut(auth);
      setUser(null);
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        loginStudentWithGoogle,
        loginStudentWithUsername,
        continueOnThisDevice,
        loginGuestForExam,
        signupAdmin,
        setActiveBatch,
        logout,
        isAuthenticated: !!user,
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
