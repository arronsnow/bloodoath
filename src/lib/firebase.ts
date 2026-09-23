import { initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, connectAuthEmulator, type Auth } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, type Firestore } from "firebase/firestore";
import { getFunctions, connectFunctionsEmulator, type Functions } from "firebase/functions";

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

/**
 * The public site has to render with no Firebase config at all — the marketing
 * pages predate the project and must not break while it is being set up. Every
 * auth-dependent screen checks this first.
 */
export const firebaseEnabled = Boolean(cfg.apiKey && cfg.projectId && cfg.appId);

let app: FirebaseApp | undefined;
let authInstance: Auth | undefined;
let dbInstance: Firestore | undefined;
let fnInstance: Functions | undefined;

function ensure() {
  if (!firebaseEnabled) throw new Error("Firebase is not configured. See .env.example.");
  if (app) return;

  app = initializeApp(cfg);
  authInstance = getAuth(app);
  dbInstance = getFirestore(app);
  fnInstance = getFunctions(app, "us-central1");

  if (import.meta.env.VITE_USE_EMULATORS === "true") {
    connectAuthEmulator(authInstance, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(dbInstance, "127.0.0.1", 8080);
    connectFunctionsEmulator(fnInstance, "127.0.0.1", 5001);
  }
}

export const firebaseAuth = (): Auth => {
  ensure();
  return authInstance!;
};

export const firestore = (): Firestore => {
  ensure();
  return dbInstance!;
};

export const functions = (): Functions => {
  ensure();
  return fnInstance!;
};
