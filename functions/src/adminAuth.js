import crypto from 'node:crypto';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, db } from './admin.js';
import { ADMIN_PASSWORD, ADMIN_USERNAME } from './config.js';

export const SUPER_ADMIN_UID = 'devsync-super-admin';
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const HMAC_KEY = crypto.randomBytes(32);

/**
 * Constant-time string comparison using fixed-length HMAC digests + crypto.timingSafeEqual
 * so neither string contents nor secret length is leaked via timing side channels.
 */
export function timingSafeStringEqual(candidate, expected) {
  if (typeof candidate !== 'string' || typeof expected !== 'string') return false;
  if (expected.length === 0) return false;
  const hashA = crypto.createHmac('sha256', HMAC_KEY).update(candidate, 'utf8').digest();
  const hashB = crypto.createHmac('sha256', HMAC_KEY).update(expected, 'utf8').digest();
  const digestsMatch = crypto.timingSafeEqual(hashA, hashB);
  return digestsMatch && candidate.length === expected.length;
}

export function verifyAdminCredentials({ username, password, expectedUsername, expectedPassword }) {
  const userOk = timingSafeStringEqual(String(username ?? '').trim(), String(expectedUsername ?? '').trim());
  const passOk = timingSafeStringEqual(String(password ?? ''), String(expectedPassword ?? ''));
  return userOk && passOk;
}

export function createMemoryRateLimiter({ maxAttempts = MAX_ATTEMPTS, windowMs = WINDOW_MS } = {}) {
  const buckets = new Map();

  function cleanBucket(key, now = Date.now()) {
    const entry = buckets.get(key);
    if (!entry) return null;
    if (now - entry.windowStart >= windowMs) {
      buckets.delete(key);
      return null;
    }
    return entry;
  }

  return {
    isBlocked(key, now = Date.now()) {
      const entry = cleanBucket(key, now);
      return Boolean(entry && entry.count >= maxAttempts);
    },
    recordFailure(key, now = Date.now()) {
      const entry = cleanBucket(key, now);
      if (!entry) {
        buckets.set(key, { count: 1, windowStart: now });
        return 1;
      }
      entry.count += 1;
      return entry.count;
    },
    reset(key) {
      buckets.delete(key);
    },
  };
}

const memoryLimiter = createMemoryRateLimiter();

function extractClientIpKey(request) {
  const forwarded = request.rawRequest?.headers?.['x-forwarded-for'];
  const rawIp =
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '') ||
    request.rawRequest?.ip ||
    'unknown';
  return crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 32);
}

async function assertRateLimit(ipKey) {
  const now = Date.now();
  if (memoryLimiter.isBlocked(ipKey, now)) {
    throw new HttpsError('resource-exhausted', 'Too many failed admin sign-in attempts. Please wait 15 minutes.');
  }
  const ref = db.doc(`_adminRateLimits/${ipKey}`);
  const snap = await ref.get().catch(() => null);
  if (snap?.exists) {
    const data = snap.data();
    const started = data?.windowStartMs || 0;
    if (now - started < WINDOW_MS && (data?.count || 0) >= MAX_ATTEMPTS) {
      throw new HttpsError('resource-exhausted', 'Too many failed admin sign-in attempts. Please wait 15 minutes.');
    }
  }
}

async function registerFailedAttempt(ipKey) {
  const now = Date.now();
  memoryLimiter.recordFailure(ipKey, now);
  const ref = db.doc(`_adminRateLimits/${ipKey}`);
  await db
    .runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists ? snap.data() : null;
      if (!data || now - (data.windowStartMs || 0) >= WINDOW_MS) {
        tx.set(ref, { count: 1, windowStartMs: now, updatedAt: FieldValue.serverTimestamp() });
      } else {
        tx.update(ref, { count: (data.count || 0) + 1, updatedAt: FieldValue.serverTimestamp() });
      }
    })
    .catch(() => {});
}

async function clearRateLimit(ipKey) {
  memoryLimiter.reset(ipKey);
  await db.doc(`_adminRateLimits/${ipKey}`).delete().catch(() => {});
}

export const adminLogin = onCall(
  { maxInstances: 5, enforceAppCheck: false, secrets: [ADMIN_PASSWORD] },
  async (request) => {
    const { username, password } = request.data || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      throw new HttpsError('invalid-argument', 'Username and password are required');
    }

    const expectedUsername = ADMIN_USERNAME.value() || process.env.ADMIN_USERNAME || '';
    const expectedPassword = ADMIN_PASSWORD.value() || process.env.ADMIN_PASSWORD || '';
    if (!expectedUsername || !expectedPassword) {
      throw new HttpsError(
        'failed-precondition',
        'Super Admin credentials are not configured on the server (set ADMIN_USERNAME and ADMIN_PASSWORD).',
      );
    }

    const ipKey = extractClientIpKey(request);
    await assertRateLimit(ipKey);

    const valid = verifyAdminCredentials({
      username,
      password,
      expectedUsername,
      expectedPassword,
    });

    if (!valid) {
      await registerFailedAttempt(ipKey);
      throw new HttpsError('permission-denied', 'Invalid admin username or password');
    }

    await clearRateLimit(ipKey);
    try {
      const token = await adminAuth.createCustomToken(SUPER_ADMIN_UID, { admin: true });
      return { token };
    } catch (err) {
      if (err?.code === 'auth/insufficient-permission') {
        throw new HttpsError(
          'failed-precondition',
          'Missing IAM permission iam.serviceAccounts.signBlob. Grant "Service Account Token Creator" to 35183856258-compute@developer.gserviceaccount.com in Google Cloud IAM.',
        );
      }
      throw err;
    }
  },
);
