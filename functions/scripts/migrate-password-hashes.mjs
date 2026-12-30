/**
 * One-time migration: convert plaintext `portalPassword` fields in `students`
 * and `enrollmentForms` to scrypt `portalPasswordHash`, remove plaintext, and
 * backfill `usernames/{portalUsername}` reservations.
 *
 * SAFETY:
 *   - Defaults to DRY RUN (no writes). Pass `--apply` to write changes.
 *   - For emulator testing: set FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 and GCLOUD_PROJECT=demo-ka.
 *   - NEVER run against production without explicit approval and a backup.
 *
 * Usage:
 *   node scripts/migrate-password-hashes.mjs            # dry run
 *   node scripts/migrate-password-hashes.mjs --apply    # write changes
 */
import crypto from "crypto";
import admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

const APPLY = process.argv.includes("--apply");
const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || "demo-ka";

admin.initializeApp({ projectId });
const db = admin.firestore();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password).trim(), salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

async function migrateCollection(name) {
  const snap = await db.collection(name).get();
  let scanned = 0;
  let migrated = 0;
  let reserved = 0;

  for (const docSnap of snap.docs) {
    scanned++;
    const data = docSnap.data() || {};
    const updates = {};

    const hasPlain = typeof data.portalPassword === "string" && data.portalPassword.trim().length > 0;
    const hasHash = typeof data.portalPasswordHash === "string" && data.portalPasswordHash.startsWith("scrypt$");

    if (hasPlain) {
      if (!hasHash) {
        updates.portalPasswordHash = hashPassword(data.portalPassword);
      }
      updates.portalPassword = FieldValue.delete();
    }

    if (Object.keys(updates).length > 0) {
      migrated++;
      if (APPLY) {
        await docSnap.ref.update(updates);
      }
    }

    const username = typeof data.portalUsername === "string" ? data.portalUsername.trim().toLowerCase() : "";
    if (username) {
      const uRef = db.collection("usernames").doc(username);
      const uSnap = await uRef.get();
      if (!uSnap.exists) {
        reserved++;
        if (APPLY) {
          await uRef.set({
            username,
            ...(name === "students" ? { studentDocId: docSnap.id } : { formId: docSnap.id }),
            studentId: data.studentId || "",
            migratedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }
  }

  console.log(
    `[${name}] scanned=${scanned}, ${APPLY ? "migrated" : "wouldMigrate"}=${migrated}, ${APPLY ? "reservedUsernames" : "wouldReserveUsernames"}=${reserved}`,
  );
}

async function main() {
  console.log(
    `Starting password-hash migration (${APPLY ? "APPLY MODE" : "DRY RUN"}) on project="${projectId}" emulator=${process.env.FIRESTORE_EMULATOR_HOST || "NONE (LIVE!)"}`,
  );
  await migrateCollection("enrollmentForms");
  await migrateCollection("students");
  console.log("Done.");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
