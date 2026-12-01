import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

initializeApp();

export const adminAuth = getAuth();
export const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true });
