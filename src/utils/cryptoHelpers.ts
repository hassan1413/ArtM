export async function sha256Hex(input: string): Promise<string> {
  const normalized = input.trim().toLowerCase();
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function sanitizeStr(value: string | undefined | null, maxLen: number): string {
  if (!value) return '';
  return value.trim().slice(0, maxLen);
}

export function generateDocId(prefix: string): string {
  const rand = crypto.getRandomValues(new Uint32Array(2));
  return `${prefix}_${Date.now().toString(36)}_${rand[0].toString(36)}${rand[1].toString(36)}`;
}

export const INTERNAL_AUTH_DOMAIN = 'users.artmoment.sa';

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

export function isValidUsername(username: string): boolean {
  const cleaned = normalizeUsername(username);
  if (cleaned.length < 3 || cleaned.length > 40) return false;
  if (!/^[a-z0-9_.-]+$/.test(cleaned)) return false;
  if (cleaned.startsWith('.') || cleaned.endsWith('.') || cleaned.includes('..')) return false;
  return true;
}

export function usernameToAuthEmail(username: string): string {
  return `${normalizeUsername(username)}@${INTERNAL_AUTH_DOMAIN}`;
}

export function isInternalAuthEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  const lower = email.trim().toLowerCase();
  return lower.endsWith(`@${INTERNAL_AUTH_DOMAIN}`) || lower.endsWith('@artmoment.local');
}

export function resolveLoginAuthEmail(identifier: string): string {
  const cleaned = identifier.trim().toLowerCase();
  if (cleaned.includes('@')) return cleaned;
  return usernameToAuthEmail(cleaned);
}

