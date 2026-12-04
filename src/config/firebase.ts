import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { initializeFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
// Initialize Firebase Authentication and get a reference to the services
export const auth = getAuth(app);
// Auto-detect long polling so blocked/stalled WebChannel streams don't hang loading states.
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});
// Initialize Firebase Storage
export const storage = getStorage(app);
// Cloud Functions (callables: submitExamAttempt, getRecordingUploadUrl, getRecordingPlaybackUrl, ...)
// HTTP: realtimeProxy (Cloudflare Realtime / partytracks)
export const functions = getFunctions(app);
export default app;
