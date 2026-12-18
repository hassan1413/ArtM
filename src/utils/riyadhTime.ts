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

export type CalendarMode = 'gregorian' | 'hijri';

const CALENDAR_PREF_KEY = 'art_moment_calendar_type';

export function getCalendarPreference(): CalendarMode {
  try {
    const saved = window.localStorage.getItem(CALENDAR_PREF_KEY);
    return saved === 'hijri' ? 'hijri' : 'gregorian';
  } catch {
    return 'gregorian';
  }
}

export function saveCalendarPreference(mode: CalendarMode): void {
  try {
    window.localStorage.setItem(CALENDAR_PREF_KEY, mode);
  } catch {
    // Ignore storage quota/privacy errors
  }
}

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicDigits(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)]);
}

export function formatNumberAr(value: number, options?: Intl.NumberFormatOptions): string {
  const safe = Number.isFinite(value) ? value : 0;
  try {
    return new Intl.NumberFormat('ar-SA-u-nu-arab', options).format(safe);
  } catch {
    return toArabicDigits(new Intl.NumberFormat('en-US', options).format(safe));
  }
}

function getDateLocale(calendarMode: CalendarMode): string {
  return calendarMode === 'hijri'
    ? 'ar-SA-u-ca-islamic-umalqura-nu-arab'
    : 'ar-SA-u-ca-gregory-nu-arab';
}

function createSafeDateFormatter(
  calendarMode: CalendarMode,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const preferred = getDateLocale(calendarMode);
  try {
    return new Intl.DateTimeFormat(preferred, options);
  } catch {
    const fallback =
      calendarMode === 'hijri' ? 'ar-SA-u-ca-islamic-nu-arab' : 'ar-SA-u-nu-arab';
    return new Intl.DateTimeFormat(fallback, options);
  }
}

export function formatSAR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${formatNumberAr(safe, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ر.س`;
}

export function formatRiyadhDateAr(
  dateStr?: string,
  calendarMode: CalendarMode = 'gregorian',
  options?: { style?: 'short' | 'long' | 'numeric' }
): string {
  if (!dateStr) return '—';
  const trimmed = dateStr.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  const parsed = isoMatch
    ? new Date(`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}T12:00:00+03:00`)
    : new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return toArabicDigits(trimmed);

  const style = options?.style || 'short';
  const fmt = createSafeDateFormatter(calendarMode, {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: style === 'long' ? 'long' : style === 'numeric' ? '2-digit' : 'short',
    day: style === 'numeric' ? '2-digit' : 'numeric',
  });
  return toArabicDigits(fmt.format(parsed));
}

export function formatRiyadhMonthAr(
  ymStr?: string,
  calendarMode: CalendarMode = 'gregorian'
): string {
  if (!ymStr) return '—';
  const match = /^(\d{4})-(\d{2})$/.exec(ymStr.trim());
  if (!match) return toArabicDigits(ymStr);
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (calendarMode === 'gregorian') {
    const dt = new Date(`${match[1]}-${match[2]}-15T12:00:00+03:00`);
    const fmt = createSafeDateFormatter('gregorian', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: 'long',
    });
    return toArabicDigits(fmt.format(dt));
  }
  return formatCalendarMonthTitle(new Date(year, month - 1, 15), 'hijri');
}

export function formatRiyadhDateTimeAr(
  value?: string,
  calendarMode: CalendarMode = 'gregorian'
): string {
  if (!value) return '—';
  const trimmed = value.trim();
  const match = /^(\d{4}-\d{2}-\d{2})(?:\s*[·•T,\-]\s*|\s+)(\d{1,2}:\d{2}(?::\d{2})?)/.exec(trimmed);
  if (match) {
    const datePart = formatRiyadhDateAr(match[1], calendarMode, { style: 'short' });
    return `${datePart} · ${toArabicDigits(match[2])}`;
  }
  const dateOnlyMatch = /^(\d{4}-\d{2}-\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    return formatRiyadhDateAr(dateOnlyMatch[1], calendarMode, { style: 'short' });
  }
  return toArabicDigits(trimmed);
}

export function getCalendarDayParts(
  date: Date,
  calendarMode: CalendarMode
): { dayText: string; dayNumber: number; monthLabel: string; isFirstOfMonth: boolean } {
  const fmt = createSafeDateFormatter(calendarMode, {
    timeZone: 'Asia/Riyadh',
    day: 'numeric',
    month: 'long',
  });
  const parts = fmt.formatToParts(date);
  let rawDay = '';
  let monthLabel = '';
  for (const part of parts) {
    if (part.type === 'day') rawDay = part.value;
    if (part.type === 'month') monthLabel = part.value;
  }
  const asciiDay = rawDay.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  const dayNumber = Number(asciiDay) || date.getDate();
  return {
    dayText: toArabicDigits(dayNumber),
    dayNumber,
    monthLabel,
    isFirstOfMonth: dayNumber === 1,
  };
}

export function formatCalendarDayNumber(date: Date, calendarMode: CalendarMode): string {
  return getCalendarDayParts(date, calendarMode).dayText;
}

export function formatCalendarMonthTitle(date: Date, calendarMode: CalendarMode): string {
  if (calendarMode === 'gregorian') {
    const fmt = createSafeDateFormatter('gregorian', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: 'long',
    });
    return toArabicDigits(fmt.format(date));
  }

  const year = date.getFullYear();
  const month = date.getMonth();
  const start = new Date(year, month, 1, 12, 0, 0);
  const end = new Date(year, month + 1, 0, 12, 0, 0);

  const fullFmt = createSafeDateFormatter('hijri', {
    timeZone: 'Asia/Riyadh',
    month: 'long',
    year: 'numeric',
  });
  const monthFmt = createSafeDateFormatter('hijri', {
    timeZone: 'Asia/Riyadh',
    month: 'long',
  });
  const yearFmt = createSafeDateFormatter('hijri', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
  });

  const startMonth = monthFmt.format(start);
  const endMonth = monthFmt.format(end);
  const startYear = yearFmt.format(start);
  const endYear = yearFmt.format(end);

  if (startMonth === endMonth && startYear === endYear) {
    return toArabicDigits(fullFmt.format(start));
  }
  if (startYear === endYear) {
    return toArabicDigits(`${startMonth} / ${endMonth} ${endYear}`);
  }
  return toArabicDigits(`${startMonth} ${startYear} / ${endMonth} ${endYear}`);
}

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

export const GREGORIAN_MONTH_NAMES = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export const HIJRI_MONTH_NAMES = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
];

function createSafeLatinHijriFormatter(): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
  } catch {
    return new Intl.DateTimeFormat('en-u-ca-islamic-nu-latn', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
  }
}

let cachedLatinHijriFormatter: Intl.DateTimeFormat | null = null;
function getLatinHijriFormatter(): Intl.DateTimeFormat {
  if (!cachedLatinHijriFormatter) {
    cachedLatinHijriFormatter = createSafeLatinHijriFormatter();
  }
  return cachedLatinHijriFormatter;
}

function partsToIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getGregorianMonthLength(year: number, month: number): number {
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return 31;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function gregorianIsoToParts(isoDate?: string): DateParts | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > getGregorianMonthLength(year, month)) {
    return null;
  }
  return { year, month, day };
}

export function gregorianIsoToHijriParts(isoDate?: string): DateParts | null {
  const gParts = gregorianIsoToParts(isoDate);
  if (!gParts) return null;
  const dt = new Date(Date.UTC(gParts.year, gParts.month - 1, gParts.day, 12, 0, 0));
  const formattedParts = getLatinHijriFormatter().formatToParts(dt);
  let year = 0;
  let month = 0;
  let day = 0;
  for (const part of formattedParts) {
    const clean = part.value.replace(/\D/g, '');
    if (!clean) continue;
    if (part.type === 'year') year = Number(clean);
    else if (part.type === 'month') month = Number(clean);
    else if (part.type === 'day') day = Number(clean);
  }
  if (!year || month < 1 || month > 12 || day < 1 || day > 30) return null;
  return { year, month, day };
}

export function hijriToGregorianIso(hYear: number, hMonth: number, hDay: number): string | null {
  if (
    !Number.isInteger(hYear) ||
    !Number.isInteger(hMonth) ||
    !Number.isInteger(hDay) ||
    hYear < 1300 ||
    hYear > 1600 ||
    hMonth < 1 ||
    hMonth > 12 ||
    hDay < 1 ||
    hDay > 30
  ) {
    return null;
  }

  const approxDays = (hYear - 1) * 354.36707 + (hMonth - 1) * 29.53059 + (hDay - 1);
  const baseDayMs = Math.round((Date.UTC(622, 6, 16) + approxDays * 86400000) / 86400000) * 86400000;

  for (let offset = -10; offset <= 10; offset++) {
    const candidateDt = new Date(baseDayMs + offset * 86400000);
    const candidateIso = partsToIsoDate(
      candidateDt.getUTCFullYear(),
      candidateDt.getUTCMonth() + 1,
      candidateDt.getUTCDate()
    );
    const hParts = gregorianIsoToHijriParts(candidateIso);
    if (hParts && hParts.year === hYear && hParts.month === hMonth && hParts.day === hDay) {
      return candidateIso;
    }
  }
  return null;
}

export function getHijriMonthLength(hYear: number, hMonth: number): number {
  return hijriToGregorianIso(hYear, hMonth, 30) ? 30 : 29;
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
