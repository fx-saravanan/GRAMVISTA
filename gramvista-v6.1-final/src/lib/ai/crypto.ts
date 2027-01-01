import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// AES-256-GCM encryption for AI provider keys stored in the database.
// The key is derived from APP_SECRET. Plaintext keys never leave the server.

function key(): Buffer {
  const secret = process.env.APP_SECRET || 'gramvista-insecure-development-secret-change-me';
  return createHash('sha256').update(secret).digest();
}

export function appSecretWeak(): boolean {
  const s = process.env.APP_SECRET;
  return !s || s.length < 32 || /change-me/i.test(s);
}

export function encryptSecret(plain: string): string {
  if (!plain) return '';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${enc.toString('base64url')}`;
}

export function decryptSecret(stored: string | null | undefined): string {
  if (!stored) return '';
  try {
    const [v, ivB64, tagB64, dataB64] = stored.split(':');
    if (v !== 'v1' || !ivB64 || !tagB64 || !dataB64) return '';
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function maskKey(k: string): string {
  if (!k) return '';
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 3)}••••••••${k.slice(-4)}`;
}
