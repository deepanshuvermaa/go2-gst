import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, linkWithCredential, EmailAuthProvider, type Auth } from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

let _app: FirebaseApp | null = null;
let _auth: Auth | null = null;

export function getFirebaseAuth(): Auth {
  if (_auth) return _auth;
  _app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
  _auth = getAuth(_app);
  return _auth;
}

// Adds an email and password to the phone account signed in on this device,
// so the next sign-in can skip the SMS. The phone OTP always keeps working.
export async function linkEmailPassword(email: string, password: string) {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw Object.assign(new Error(), { code: "auth/requires-recent-login" });
  await linkWithCredential(user, EmailAuthProvider.credential(email, password));
}

// Firebase reports codes like "auth/invalid-verification-code"; say what to do instead.
export function authMessage(error: unknown, fallback: string) {
  const code = (error as { code?: string })?.code ?? "";
  if (code.includes("invalid-phone-number")) return "Enter a valid 10-digit mobile number.";
  if (code.includes("too-many-requests")) return "Too many attempts. Wait a few minutes and try again.";
  if (code.includes("invalid-verification-code")) return "That OTP is not correct. Check the SMS and try again.";
  if (code.includes("code-expired")) return "That OTP has expired. Send a new one.";
  if (code.includes("quota-exceeded")) return "We could not send an SMS right now. Try again shortly.";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) return "That email and password do not match. Try again, or sign in with OTP.";
  if (code.includes("invalid-email")) return "Enter a valid email address.";
  if (code.includes("weak-password")) return "Use a password with at least 8 characters.";
  if (code.includes("email-already-in-use") || code.includes("credential-already-in-use")) return "That email is already used by another account. Use a different email.";
  if (code.includes("provider-already-linked")) return "This account already has a password. Use Forgot password to change it.";
  if (code.includes("requires-recent-login")) return "Sign out, sign in again with your phone OTP, then add a password.";
  if (code.includes("operation-not-allowed")) return "Email sign-in is not switched on yet. Use your phone OTP for now.";
  return error instanceof Error && !code ? error.message : fallback;
}
