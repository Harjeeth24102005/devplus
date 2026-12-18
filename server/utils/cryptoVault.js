const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';

/**
 * Derive a deterministic 32-byte encryption key from CREDENTIALS_ENCRYPTION_KEY or JWT_SECRET.
 */
const getEncryptionKey = () => {
  const secret = process.env.CREDENTIALS_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('CREDENTIALS_ENCRYPTION_KEY or JWT_SECRET is required for credential encryption');
  }
  return crypto.createHash('sha256').update(String(secret)).digest();
};

/**
 * Encrypt a plaintext secret string using AES-256-GCM.
 */
const encryptSecret = (plaintext) => {
  if (!plaintext) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
};

/**
 * Decrypt an AES-256-GCM encrypted secret string.
 */
const decryptSecret = (payload) => {
  if (!payload || !String(payload).includes(':')) return '';
  const parts = String(payload).split(':');
  if (parts.length !== 3) return '';
  const [ivHex, tagHex, dataHex] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
};

/**
 * Produce a masked preview of a secret without ever revealing the stored credential.
 */
const maskSecret = (plaintext) => {
  if (!plaintext) return '';
  const str = String(plaintext);
  if (str.length <= 4) return '****';
  return `••••••••${str.slice(-4)}`;
};

module.exports = {
  encryptSecret,
  decryptSecret,
  maskSecret,
};
