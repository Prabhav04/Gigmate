// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { browserLocalPersistence, getAuth, setPersistence } from "firebase/auth";

// Web app's Firebase configuration (public project identifiers, not secrets).
// Access control is enforced by Firebase Auth custom tokens + Firestore Security Rules.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyCQqOEFAX3FfPqqqYhdiRAHObOJ3_w3cN0",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "gigmate-9931b.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "gigmate-9931b",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "gigmate-9931b.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "441436365582",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:441436365582:web:687c316e189e90d98bed5f",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-6BRTRRB7Y7"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const analytics = getAnalytics(app);
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn("Could not configure auth persistence:", err);
});
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});
