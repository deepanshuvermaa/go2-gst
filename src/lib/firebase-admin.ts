import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

export function getAdminApp() {
  return getApps().find((app) => app.name === "go2gst") ?? initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID!,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  }, "go2gst");
}

export function getAdminAuth() {
  const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (emulator && (process.env.FIREBASE_PROJECT_ID !== "demo-go2gst" || !/^127\.0\.0\.1:\d{1,5}$/.test(emulator))) {
    throw new Error("Firebase Auth emulator requires the local demo project");
  }
  return getAuth(getAdminApp());
}
