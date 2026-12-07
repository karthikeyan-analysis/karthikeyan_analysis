// One-off: back up, then delete, every document in the `enrollmentForms` collection.
//
//   Step 1 (safe, read-only):  node --env-file=.env scripts/clear-enrollment-forms.mjs backup
//   Step 2 (PERMANENT):        node --env-file=.env scripts/clear-enrollment-forms.mjs delete
//
// Sign in as an admin by setting ADMIN_EMAIL and ADMIN_PASSWORD in the shell first.
// `delete` refuses to run unless backups/enrollmentForms-backup.json exists and
// holds exactly the documents currently in the collection.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, collection, getDocs, writeBatch } from "firebase/firestore";

const COLLECTION = process.argv[3] || "enrollmentForms";
const BACKUP_FILE = path.resolve("backups", `${COLLECTION}-backup.json`);
const mode = process.argv[2];
if (!["backup", "delete"].includes(mode)) {
  console.error("Usage: clear-enrollment-forms.mjs backup | delete");
  process.exit(1);
}

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD (an admin account) first.");
  process.exit(1);
}

const app = initializeApp({
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID,
});
await signInWithEmailAndPassword(getAuth(app), ADMIN_EMAIL, ADMIN_PASSWORD);
const db = getFirestore(app);

const snap = await getDocs(collection(db, COLLECTION));
console.log(`Project ${process.env.VITE_FIREBASE_PROJECT_ID}: ${snap.size} documents in ${COLLECTION}`);

if (mode === "backup") {
  fs.mkdirSync(path.dirname(BACKUP_FILE), { recursive: true });
  const data = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  fs.writeFileSync(BACKUP_FILE, JSON.stringify(data, null, 2));
  console.log(`Backup written: ${BACKUP_FILE} (${data.length} documents).`);
  console.log("Open it and check it, then run the `delete` step.");
  process.exit(0);
}

// mode === "delete"
if (!fs.existsSync(BACKUP_FILE)) {
  console.error("No backup found. Run the `backup` step first.");
  process.exit(1);
}
const backedUp = new Set(JSON.parse(fs.readFileSync(BACKUP_FILE, "utf8")).map((d) => d.id));
const missing = snap.docs.filter((d) => !backedUp.has(d.id));
if (missing.length > 0) {
  console.error(`${missing.length} documents are not in the backup (new submissions?). Re-run the \`backup\` step.`);
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`Type DELETE ${snap.size} to permanently delete all ${snap.size} documents: `);
rl.close();
if (answer.trim() !== `DELETE ${snap.size}`) {
  console.log("Cancelled. Nothing was deleted.");
  process.exit(0);
}

for (let i = 0; i < snap.docs.length; i += 400) {
  const batch = writeBatch(db);
  snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
  await batch.commit();
  console.log(`Deleted ${Math.min(i + 400, snap.docs.length)} / ${snap.docs.length}`);
}
const left = (await getDocs(collection(db, COLLECTION))).size;
console.log(`Done. ${left} documents remain in ${COLLECTION}.`);
process.exit(0);
