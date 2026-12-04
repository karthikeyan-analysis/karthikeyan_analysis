import { useMemo } from "react";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { resolveStudentPhotoDisplayUrl } from "./studentPhotoUrl";

/** Resolve profile photos from auth user and/or enrolled student record (by id or email). */
export function useStudentPhoto() {
  const { user } = useAuth();
  const { students } = useData();

  return useMemo(() => {
    if (!user || user.role !== "student") {
      return {
        photoURL: undefined as string | undefined,
        displaySrc: undefined as string | undefined,
      };
    }

    let photoURL: string | undefined;
    const cachedUserPhoto = user.photoURL?.trim() || undefined;

    if (user.studentRecordId) {
      const matched = students.find((s) => s.id === user.studentRecordId);
      if (matched) {
        const studentDocPhoto = matched.photoURL?.trim() || undefined;
        photoURL =
          studentDocPhoto ??
          (cachedUserPhoto && /googleusercontent\.com/i.test(cachedUserPhoto)
            ? cachedUserPhoto
            : undefined);
      } else if (students.length === 0) {
        photoURL = cachedUserPhoto;
      }
    }

    if (!photoURL && !user.studentRecordId) {
      const email = user.email?.trim().toLowerCase() || "";
      if (email) {
        const matches = students.filter(
          (s) => s.email?.trim().toLowerCase() === email,
        );
        if (matches.length === 1) {
          photoURL = matches[0]?.photoURL?.trim() || undefined;
        }
      }
      if (!photoURL) {
        photoURL = cachedUserPhoto;
      }
    }

    return {
      photoURL,
      displaySrc: resolveStudentPhotoDisplayUrl(photoURL),
    };
  }, [user, students]);
}

/** Look up a student's stored photo URL from the roster (admin / reports). */
export function resolveStudentPhotoFromRoster(
  students: { id: string; email?: string; photoURL?: string }[],
  studentRecordId?: string,
  email?: string,
): string | undefined {
  if (studentRecordId) {
    const byId = students
      .find((s) => s.id === studentRecordId)
      ?.photoURL?.trim();
    if (byId) return byId;
  }
  const normalizedEmail = email?.trim().toLowerCase();
  if (normalizedEmail) {
    return students
      .find((s) => s.email?.trim().toLowerCase() === normalizedEmail)
      ?.photoURL?.trim();
  }
  return undefined;
}
