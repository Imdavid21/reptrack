/**
 * PIN sign-in helpers. A 6-digit PIN has only 1,000,000 values, so a database
 * leak alone must not reveal it: the PIN is HMAC'd with a server-side pepper
 * (PIN_PEPPER, never stored in the database) before PBKDF2 hashing. Online
 * guessing is limited by escalating per-account lockouts plus a per-IP limit.
 */
export const PIN_PATTERN = /^\d{6}$/;
export const PBKDF2_ITERATIONS = 210_000;
export const LOCK_AFTER_FAILURES = 5;
export const BASE_LOCK_MINUTES = 15;
export const MAX_LOCK_MINUTES = 24 * 60;
export const IP_WINDOW_MINUTES = 10;
export const IP_MAX_ATTEMPTS = 20;
export const RECENT_SIGN_IN_MINUTES = 10;

const encoder = new TextEncoder();

export function isWeakPin(pin: string): boolean {
  if (!PIN_PATTERN.test(pin)) return true;
  if (/^(\d)\1{5}$/.test(pin)) return true; // 111111
  if (/^(\d\d)\1{2}$/.test(pin)) return true; // 121212
  if (/^(\d\d\d)\1$/.test(pin)) return true; // 123123
  const digits = pin.split('').map(Number);
  const step = (digits[1] - digits[0] + 10) % 10;
  if ((step === 1 || step === 9) && digits.every((d, i) => i === 0 || (d - digits[i - 1] + 10) % 10 === step)) return true; // 123456, 654321, 901234
  return ['000000', '696969', '112233', '123321', '654321', '010101', '202020', '080808'].includes(pin);
}

export function lockMinutesFor(failedAttempts: number): number {
  if (failedAttempts < LOCK_AFTER_FAILURES) return 0;
  const tier = Math.floor(failedAttempts / LOCK_AFTER_FAILURES) - 1;
  return Math.min(MAX_LOCK_MINUTES, BASE_LOCK_MINUTES * 2 ** tier);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}
function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function pepperedPin(pin: string, pepper: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(pin)));
}

async function derive(pin: string, pepper: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const material = await crypto.subtle.importKey('raw', (await pepperedPin(pin, pepper)) as BufferSource, 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, material, 256));
}

export async function hashPin(pin: string, pepper: string): Promise<string> {
  if (!pepper) throw new Error('PIN pepper is not configured');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, pepper, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function verifyPin(pin: string, stored: string, pepper: string): Promise<boolean> {
  if (!pepper) throw new Error('PIN pepper is not configured');
  const [scheme, iterations, salt, hash] = stored.split('$');
  if (scheme !== 'pbkdf2' || !iterations || !salt || !hash) return false;
  const candidate = await derive(pin, pepper, fromBase64(salt), Number(iterations));
  return constantTimeEqual(candidate, fromBase64(hash));
}

/** Burns the same CPU as a real check so unknown emails are not distinguishable by timing. */
export async function dummyVerify(pin: string, pepper: string): Promise<void> {
  await derive(pin, pepper, new Uint8Array(16), PBKDF2_ITERATIONS);
}

export const GENERIC_FAILURE = 'Invalid email or PIN. After several wrong attempts PIN sign-in is temporarily locked.';
