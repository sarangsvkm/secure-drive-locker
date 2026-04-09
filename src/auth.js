import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';

const AUTH_FILE = 'locker-auth.json';

function getAuthFilePath() {
  return path.join(app.getPath('userData'), AUTH_FILE);
}

function readAuthStore() {
  const filePath = getAuthFilePath();

  if (!fs.existsSync(filePath)) {
    return {};
  }

  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return {};
  }
}

function writeAuthStore(nextStore) {
  const filePath = getAuthFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(nextStore, null, 2), 'utf8');
}

function hashPin(pin, salt) {
  return crypto.scryptSync(pin, salt, 64).toString('hex');
}

function encryptSecret(secret, pin) {
  if (safeStorage.isEncryptionAvailable()) {
    return {
      method: 'safeStorage',
      value: safeStorage.encryptString(secret).toString('base64'),
    };
  }

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(pin, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    method: 'pin',
    value: Buffer.concat([salt, iv, tag, encrypted]).toString('base64'),
  };
}

function decryptSecret(payload, pin) {
  if (!payload?.value) {
    throw new Error('No stored secret is available.');
  }

  if (payload.method === 'safeStorage') {
    return safeStorage.decryptString(Buffer.from(payload.value, 'base64'));
  }

  if (payload.method === 'pin') {
    const source = Buffer.from(payload.value, 'base64');
    const salt = source.subarray(0, 16);
    const iv = source.subarray(16, 28);
    const tag = source.subarray(28, 44);
    const encrypted = source.subarray(44);
    const key = crypto.scryptSync(pin, salt, 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return `${decipher.update(encrypted)}${decipher.final()}`;
  }

  throw new Error('Stored secret format is not supported.');
}

function assertPin(pin) {
  if (!/^\d{4,8}$/.test(pin)) {
    throw new Error('PIN must be 4 to 8 digits.');
  }
}

export function getAuthState() {
  const store = readAuthStore();

  return {
    hasPin: Boolean(store.pinHash && store.pinSalt),
    hasStoredPassword: Boolean(store.secret?.value),
    helloCredentialId: store.helloCredentialId || null,
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    supportsHelloUnlock: store.secret?.method === 'safeStorage',
  };
}

export function storeQuickUnlock(pin, password) {
  assertPin(pin);

  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('A VeraCrypt password is required to enable quick unlock.');
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const nextStore = {
    ...readAuthStore(),
    pinSalt: salt,
    pinHash: hashPin(pin, salt),
    secret: encryptSecret(password, pin),
  };

  writeAuthStore(nextStore);
  return getAuthState();
}

export function unlockSecretWithPin(pin) {
  const store = readAuthStore();
  assertPin(pin);

  if (!store.pinHash || !store.pinSalt || !store.secret) {
    throw new Error('Quick unlock is not configured yet.');
  }

  if (hashPin(pin, store.pinSalt) !== store.pinHash) {
    throw new Error('Incorrect PIN.');
  }

  return decryptSecret(store.secret, pin);
}

export function unlockStoredSecret() {
  const store = readAuthStore();

  if (!store.secret) {
    throw new Error('Secure quick unlock is not configured yet.');
  }

  if (store.secret.method !== 'safeStorage') {
    throw new Error('Windows Hello unlock requires secure local encryption support.');
  }

  return decryptSecret(store.secret, '');
}

export function saveHelloCredential(credentialId) {
  if (typeof credentialId !== 'string' || credentialId.length === 0) {
    throw new Error('Windows Hello credential is invalid.');
  }

  const nextStore = {
    ...readAuthStore(),
    helloCredentialId: credentialId,
  };

  writeAuthStore(nextStore);
  return getAuthState();
}

export function clearQuickUnlock() {
  const store = readAuthStore();
  delete store.pinHash;
  delete store.pinSalt;
  delete store.secret;
  delete store.helloCredentialId;
  writeAuthStore(store);
  return getAuthState();
}
