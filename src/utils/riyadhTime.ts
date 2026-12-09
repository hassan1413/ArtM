import { auth } from '../firebase';

export interface ServerRiyadhTime {
  date: string;
  time: string;
  timeWithSeconds: string;
  display: string;
  iso: string;
  timezone: string;
  signature?: string;
}

export function getLocalRiyadhNow(): ServerRiyadhTime {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  const date = `${map.year}-${map.month}-${map.day}`;
  const time = `${hour}:${map.minute}`;
  const timeWithSeconds = `${hour}:${map.minute}:${map.second}`;

  return {
    date,
    time,
    timeWithSeconds,
    display: `${date} · ${timeWithSeconds}`,
    iso: now.toISOString(),
    timezone: 'Asia/Riyadh',
  };
}

/**
 * Fetches authoritative server time in Asia/Riyadh using the authenticated Firebase ID token.
 * Throws if the user is not authenticated or server verification fails.
 */
export async function fetchAuthoritativeRiyadhTime(): Promise<ServerRiyadhTime> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('المستخدم غير مسجل الدخول');
  }
  const token = await currentUser.getIdToken();
  const response = await fetch('/api/time/riyadh', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error('تعذر جلب التوقيت المعتمد من الخادم');
  }
  return (await response.json()) as ServerRiyadhTime;
}

/**
 * Computes deadline comparison in Asia/Riyadh (+03:00).
 */
export function getDeadlineState(
  dueDate: string,
  dueTime: string,
  isCompleted: boolean
): 'completed' | 'overdue' | 'due_soon' | 'normal' {
  if (isCompleted) return 'completed';
  if (!dueDate) return 'normal';

  const normalizedTime = dueTime && dueTime.length >= 5 ? dueTime.slice(0, 5) : '23:59';
  const targetMs = Date.parse(`${dueDate}T${normalizedTime}:00+03:00`);
  if (Number.isNaN(targetMs)) return 'normal';

  const nowMs = Date.now();
  const diffHours = (targetMs - nowMs) / (1000 * 60 * 60);

  if (diffHours < 0) return 'overdue';
  if (diffHours <= 48) return 'due_soon';
  return 'normal';
}

export function formatSAR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(safe)} ر.س`;
}

export function formatRiyadhDateAr(dateStr?: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T12:00:00+03:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('ar-SA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed);
}
