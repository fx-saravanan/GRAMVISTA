import { describe, it, expect } from 'vitest';
import { hashToken, sessionExpiryDate, SESSION_HOURS, REMEMBER_ME_DAYS } from '@/lib/auth/session';

describe('v4 polish: auth & session security helpers', () => {
  it('hashes session and reset tokens deterministically with SHA-256 (64 hex chars)', () => {
    const h1 = hashToken('sample-token-abc');
    const h2 = hashToken('sample-token-abc');
    const h3 = hashToken('different-token-xyz');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
  });

  it('computes 12-hour default expiry and 7-day remember-me expiry', () => {
    const now = Date.now();
    const std = sessionExpiryDate(false).getTime() - now;
    const rem = sessionExpiryDate(true).getTime() - now;
    expect(Math.abs(std - SESSION_HOURS * 3600 * 1000)).toBeLessThan(5000);
    expect(Math.abs(rem - REMEMBER_ME_DAYS * 24 * 3600 * 1000)).toBeLessThan(5000);
  });
});
