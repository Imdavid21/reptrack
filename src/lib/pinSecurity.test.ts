import { describe, expect, it } from 'vitest';
import { hashPin, isWeakPin, lockMinutesFor, verifyPin } from '../../supabase/functions/_shared/pin';

describe('PIN security', () => {
  it('rejects weak and malformed PINs', () => {
    for (const pin of ['000000', '111111', '123456', '654321', '121212', '123123', '12345', '1234567', 'abcdef', '']) expect(isWeakPin(pin)).toBe(true);
    for (const pin of ['482916', '730154']) expect(isWeakPin(pin)).toBe(false);
  });
  it('escalates lockouts after 5 failures and caps at a day', () => {
    expect(lockMinutesFor(4)).toBe(0);
    expect(lockMinutesFor(5)).toBe(15);
    expect(lockMinutesFor(10)).toBe(30);
    expect(lockMinutesFor(15)).toBe(60);
    expect(lockMinutesFor(500)).toBe(1440);
  });
  it('hashes with a pepper and verifies only the right PIN and pepper', async () => {
    const stored = await hashPin('482916', 'pepper-a');
    expect(stored.startsWith('pbkdf2$')).toBe(true);
    expect(stored).not.toContain('482916');
    expect(await verifyPin('482916', stored, 'pepper-a')).toBe(true);
    expect(await verifyPin('482917', stored, 'pepper-a')).toBe(false);
    expect(await verifyPin('482916', stored, 'pepper-b')).toBe(false);
    expect(await hashPin('482916', 'pepper-a')).not.toBe(stored);
  });
  it('fails closed without a pepper', async () => {
    await expect(hashPin('482916', '')).rejects.toThrow();
    await expect(verifyPin('482916', 'pbkdf2$1$a$b', '')).rejects.toThrow();
  });
});
