import { deleteApp, initializeApp } from "firebase/app";
import { createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword, signOut, updateProfile } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const envValue = (value: unknown) =>
  typeof value === "string" ? value.trim().replace(/^[\s"',]+|[\s"',]+$/g, "") : "";

const config = {
  apiKey: envValue(import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: envValue(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: envValue(import.meta.env.VITE_FIREBASE_PROJECT_ID),
  storageBucket: envValue(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: envValue(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
  appId: envValue(import.meta.env.VITE_FIREBASE_APP_ID)
};

const app = initializeApp(config);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export async function createSecondaryAuthUser(email: string, password: string, displayName: string): Promise<string> {
  const secondaryApp = initializeApp(config, `AdminCreator_${Date.now()}`);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    let user;
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
      user = cred.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === "auth/email-already-in-use") {
        try {
          const cred = await signInWithEmailAndPassword(secondaryAuth, email, password);
          user = cred.user;
        } catch {
          throw new Error("An account with this email already exists in Firebase Authentication. Please use a different email address (or remove the old user from Firebase Console → Authentication).");
        }
      } else {
        throw err;
      }
    }
    if (displayName) {
      await updateProfile(user, { displayName });
    }
    const uid = user.uid;
    await signOut(secondaryAuth);
    return uid;
  } finally {
    await deleteApp(secondaryApp).catch(() => undefined);
  }
}
