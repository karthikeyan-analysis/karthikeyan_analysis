// Restores backups/enrollmentForms-backup.json into the `enrollmentForms` collection (same document IDs).
import fs from "node:fs";
import path from "node:path";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, collection, doc, getDocs, writeBatch } from "firebase/firestore";

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
const app = initializeApp({
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID,
});
await signInWithEmailAndPassword(getAuth(app), ADMIN_EMAIL, ADMIN_PASSWORD);
const db = getFirestore(app);

const rows = JSON.parse(fs.readFileSync(path.resolve("backups", "enrollmentForms-backup.json"), "utf8"));
for (let i = 0; i < rows.length; i += 400) {
  const batch = writeBatch(db);
  rows.slice(i, i + 400).forEach((r) => batch.set(doc(db, "enrollmentForms", r.id), r.data));
  await batch.commit();
}
const count = (await getDocs(collection(db, "enrollmentForms"))).size;
console.log(`Restored ${rows.length} documents. enrollmentForms now has ${count}.`);
process.exit(0);
