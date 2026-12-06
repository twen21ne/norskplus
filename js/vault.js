// Private content (the course book + its audio) is stored encrypted in the public repo.
// The learner unlocks it once with a code; the derived key stays on this device.
const KEY = 'norskplus.vault';
let key = null;

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function importRaw(raw) {
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']);
}

export async function vaultKey() {
  if (key) return key;
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try { key = await importRaw(unb64(raw)); } catch { key = null; }
  return key;
}
export const isUnlocked = () => !!localStorage.getItem(KEY);

// file layout: [16 salt][12 iv][ciphertext]
export async function unlock(code, bookBuf) {
  const salt = bookBuf.slice(0, 16);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.trim()), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, 256);
  const k = await importRaw(bits);
  // throws if the code is wrong
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bookBuf.slice(16, 28) }, k, bookBuf.slice(28));
  localStorage.setItem(KEY, b64(bits));
  key = k;
  return plain;
}

export async function openBook(bookBuf) {
  const k = await vaultKey();
  if (!k) return null;
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bookBuf.slice(16, 28) }, k, bookBuf.slice(28));
}

// audio files: [12 iv][ciphertext]
export async function openBlob(buf) {
  const k = await vaultKey();
  if (!k) throw new Error('locked');
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, k, buf.slice(12));
}

export function lock() { localStorage.removeItem(KEY); key = null; }
