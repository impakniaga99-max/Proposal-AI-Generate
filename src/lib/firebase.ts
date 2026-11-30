import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported, logEvent, type Analytics } from 'firebase/analytics';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import type {
  BrandingSettings,
  ProposalStatus,
  SavedProposalDraft,
  TrainerProfile,
} from '../types/proposal';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDz6abHKMTZWsliurvzSGCvdb-l3JzxH98',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'proposal-ai-generator.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'proposal-ai-generator',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'proposal-ai-generator.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '1043228118889',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID || '1:1043228118889:web:c82e7fe49da4ec1d31b7f8',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-ZDYH6NJCLN',
};

export const firebaseApp: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

export const db: Firestore = getFirestore(firebaseApp);

let analyticsPromise: Promise<Analytics | null> | null = null;

export function getFirebaseAnalytics(): Promise<Analytics | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!analyticsPromise) {
    analyticsPromise = isSupported()
      .then((supported) => (supported ? getAnalytics(firebaseApp) : null))
      .catch(() => null);
  }
  return analyticsPromise;
}

export async function trackFirebaseEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): Promise<void> {
  try {
    const analytics = await getFirebaseAnalytics();
    if (analytics) {
      logEvent(analytics, eventName, params);
    }
  } catch {
    // Ignore analytics blockers or unsupported browser contexts
  }
}

const PROPOSALS_COLLECTION = 'proposals';
const SETTINGS_COLLECTION = 'workspaceSettings';
const DEFAULT_SETTINGS_DOC_ID = 'impak_niaga_default';

export async function fetchDraftsFromFirestore(): Promise<SavedProposalDraft[] | null> {
  try {
    const q = query(
      collection(db, PROPOSALS_COLLECTION),
      orderBy('updatedAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SavedProposalDraft);
  } catch (err) {
    console.warn('Firestore fetchDrafts skipped (using local storage):', err);
    return null;
  }
}

export async function syncDraftToFirestore(draft: SavedProposalDraft): Promise<boolean> {
  try {
    const cleanPayload = JSON.parse(JSON.stringify(draft)) as SavedProposalDraft;
    await setDoc(doc(db, PROPOSALS_COLLECTION, draft.id), cleanPayload, { merge: true });
    return true;
  } catch (err) {
    console.warn('Firestore syncDraft skipped (saved locally):', err);
    return false;
  }
}

export async function updateDraftStatusInFirestore(
  id: string,
  status: ProposalStatus
): Promise<boolean> {
  try {
    await updateDoc(doc(db, PROPOSALS_COLLECTION, id), {
      status,
      updatedAt: new Date().toISOString(),
    });
    return true;
  } catch (err) {
    console.warn('Firestore updateDraftStatus skipped:', err);
    return false;
  }
}

export async function deleteDraftFromFirestore(id: string): Promise<boolean> {
  try {
    await deleteDoc(doc(db, PROPOSALS_COLLECTION, id));
    return true;
  } catch (err) {
    console.warn('Firestore deleteDraft skipped:', err);
    return false;
  }
}

export async function fetchSettingsFromFirestore(): Promise<{
  branding?: BrandingSettings;
  trainerProfile?: TrainerProfile;
} | null> {
  try {
    const snap = await getDoc(doc(db, SETTINGS_COLLECTION, DEFAULT_SETTINGS_DOC_ID));
    if (!snap.exists()) return null;
    return snap.data() as {
      branding?: BrandingSettings;
      trainerProfile?: TrainerProfile;
    };
  } catch (err) {
    console.warn('Firestore fetchSettings skipped:', err);
    return null;
  }
}

export async function syncSettingsToFirestore(
  branding: BrandingSettings,
  trainerProfile: TrainerProfile
): Promise<boolean> {
  try {
    const payload = JSON.parse(
      JSON.stringify({
        branding,
        trainerProfile,
        updatedAt: new Date().toISOString(),
      })
    );
    await setDoc(doc(db, SETTINGS_COLLECTION, DEFAULT_SETTINGS_DOC_ID), payload, {
      merge: true,
    });
    return true;
  } catch (err) {
    console.warn('Firestore syncSettings skipped:', err);
    return false;
  }
}
