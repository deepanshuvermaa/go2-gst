import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";

function getFirebaseStorage() {
  if (getApps().length === 0) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID!,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      }),
      storageBucket: `${process.env.FIREBASE_PROJECT_ID}.firebasestorage.app`,
    });
  }
  return getStorage().bucket();
}

export async function uploadFile(buffer: Buffer, fileName: string, contentType: string): Promise<string> {
  const bucket = getFirebaseStorage();
  const path = `uploads/${Date.now()}_${fileName}`;
  const file = bucket.file(path);

  await file.save(buffer, { metadata: { contentType }, public: true });
  await file.makePublic();

  return `https://storage.googleapis.com/${bucket.name}/${path}`;
}
