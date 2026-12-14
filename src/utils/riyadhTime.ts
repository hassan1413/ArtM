import { DEFAULT_TASK_DELIVERY_RULES, TaskDeliveryRule } from '../types/models';
import { apiRequest } from './apiClient';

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
 * Fetches authoritative server time in Asia/Riyadh using the authenticated Bearer token.
 * Throws if the user is not authenticated or server verification fails.
 */
export async function fetchAuthoritativeRiyadhTime(): Promise<ServerRiyadhTime> {
  return apiRequest<ServerRiyadhTime>('/api/time/riyadh', { method: 'GET' });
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

export function addDaysToIsoDate(dateStr: string, daysOffset: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  const safeDays = Math.max(0, Math.min(365, Math.round(Number(daysOffset) || 0)));
  if (!match) {
    const today = getLocalRiyadhNow().date;
    return addDaysToIsoDate(today, safeDays);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + safeDays);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveRuleForTaskType(
  taskType: string,
  rules?: Record<string, TaskDeliveryRule>
): TaskDeliveryRule {
  const custom = rules && rules[taskType];
  const fallback = DEFAULT_TASK_DELIVERY_RULES[taskType] || {
    daysOffset: 7,
    defaultTime: '18:00',
    referenceBase: 'wedding_date' as const,
  };
  if (!custom) return fallback;
  const daysOffset = Math.max(0, Math.min(365, Math.round(Number(custom.daysOffset) || 0)));
  const defaultTime = /^\d{2}:\d{2}$/.test(custom.defaultTime || '')
    ? custom.defaultTime
    : fallback.defaultTime;
  const referenceBase =
    custom.referenceBase === 'wedding_date' ||
    custom.referenceBase === 'start_date' ||
    custom.referenceBase === 'assigned_date'
      ? custom.referenceBase
      : fallback.referenceBase;
  return { daysOffset, defaultTime, referenceBase };
}

export function calculateAutoDueDateTime(params: {
  taskType: string;
  rules?: Record<string, TaskDeliveryRule>;
  weddingDate?: string;
  startDate?: string;
  assignedDate?: string;
  fallbackDate?: string;
}): {
  dueDate: string;
  dueTime: string;
  rule: TaskDeliveryRule;
  baseDateUsed: string;
} {
  const rule = resolveRuleForTaskType(params.taskType, params.rules);
  const fallback = params.fallbackDate || getLocalRiyadhNow().date;
  let baseDateUsed = fallback;
  if (rule.referenceBase === 'wedding_date') {
    baseDateUsed = params.weddingDate || params.startDate || params.assignedDate || fallback;
  } else if (rule.referenceBase === 'start_date') {
    baseDateUsed = params.startDate || params.assignedDate || params.weddingDate || fallback;
  } else {
    baseDateUsed = params.assignedDate || params.startDate || params.weddingDate || fallback;
  }

  return {
    dueDate: addDaysToIsoDate(baseDateUsed, rule.daysOffset),
    dueTime: rule.defaultTime,
    rule,
    baseDateUsed,
  };
}
