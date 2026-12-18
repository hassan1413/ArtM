import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, X } from 'lucide-react';
import {
  CalendarMode,
  GREGORIAN_MONTH_NAMES,
  HIJRI_MONTH_NAMES,
  formatRiyadhDateAr,
  getGregorianMonthLength,
  getHijriMonthLength,
  getLocalRiyadhNow,
  gregorianIsoToHijriParts,
  gregorianIsoToParts,
  hijriToGregorianIso,
  toArabicDigits,
} from '../utils/riyadhTime';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';

export interface DualDateInputProps {
  value: string;
  onChange: (isoDate: string) => void;
  label?: string;
  required?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  allowClear?: boolean;
  compact?: boolean;
  showOppositeHint?: boolean;
  className?: string;
  labelClassName?: string;
  title?: string;
}

interface DraftParts {
  year: number | '';
  month: number | '';
  day: number | '';
}

function toIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function DualDateInput({
  value,
  onChange,
  label,
  required = false,
  readOnly = false,
  disabled = false,
  allowClear = false,
  compact = false,
  showOppositeHint = true,
  className = '',
  labelClassName = 'text-xs font-semibold text-slate-700',
  title,
}: DualDateInputProps) {
  const { calendarMode: globalCalendarMode } = useCalendarPreference();
  const [inputMode, setInputMode] = useState<CalendarMode>(globalCalendarMode);
  const [draft, setDraft] = useState<DraftParts>({ year: '', month: '', day: '' });

  // Follow the global display calendar preference when it changes
  useEffect(() => {
    setInputMode(globalCalendarMode);
  }, [globalCalendarMode]);

  const parsedParts = useMemo(() => {
    if (!value) return null;
    return inputMode === 'hijri'
      ? gregorianIsoToHijriParts(value)
      : gregorianIsoToParts(value);
  }, [value, inputMode]);

  // Clear local draft whenever a valid external value arrives
  useEffect(() => {
    if (value && parsedParts) {
      setDraft({ year: parsedParts.year, month: parsedParts.month, day: parsedParts.day });
    } else if (!value && !allowClear) {
      setDraft({ year: '', month: '', day: '' });
    }
  }, [value, parsedParts, allowClear]);

  const activeParts: DraftParts = value && parsedParts ? parsedParts : draft;

  const todayIso = useMemo(() => getLocalRiyadhNow().date, []);
  const todayBase = useMemo(() => {
    return inputMode === 'hijri'
      ? gregorianIsoToHijriParts(todayIso) || { year: 1448, month: 1, day: 1 }
      : gregorianIsoToParts(todayIso) || { year: 2026, month: 1, day: 1 };
  }, [inputMode, todayIso]);

  const yearOptions = useMemo(() => {
    const start = todayBase.year - 10;
    const end = todayBase.year + 10;
    const set = new Set<number>();
    for (let y = start; y <= end; y++) {
      set.add(y);
    }
    if (typeof activeParts.year === 'number') {
      set.add(activeParts.year);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [todayBase.year, activeParts.year]);

  const maxDay = useMemo(() => {
    const refYear = typeof activeParts.year === 'number' ? activeParts.year : todayBase.year;
    const refMonth = typeof activeParts.month === 'number' ? activeParts.month : todayBase.month;
    return inputMode === 'hijri'
      ? getHijriMonthLength(refYear, refMonth)
      : getGregorianMonthLength(refYear, refMonth);
  }, [activeParts.year, activeParts.month, todayBase.year, todayBase.month, inputMode]);

  const monthNames = inputMode === 'hijri' ? HIJRI_MONTH_NAMES : GREGORIAN_MONTH_NAMES;

  const handleModeSwitch = (nextMode: CalendarMode) => {
    if (nextMode === inputMode) return;
    setInputMode(nextMode);
    if (value) {
      const converted =
        nextMode === 'hijri' ? gregorianIsoToHijriParts(value) : gregorianIsoToParts(value);
      if (converted) {
        setDraft({ year: converted.year, month: converted.month, day: converted.day });
      }
    } else {
      setDraft({ year: '', month: '', day: '' });
    }
  };

  const emitFromParts = (next: DraftParts) => {
    if (next.year === '' || next.month === '' || next.day === '') {
      setDraft(next);
      return;
    }
    const maxAllowed =
      inputMode === 'hijri'
        ? getHijriMonthLength(next.year, next.month)
        : getGregorianMonthLength(next.year, next.month);
    const clampedDay = Math.min(next.day, maxAllowed);
    const finalParts = { year: next.year, month: next.month, day: clampedDay };
    setDraft(finalParts);

    if (inputMode === 'hijri') {
      const iso = hijriToGregorianIso(finalParts.year, finalParts.month, finalParts.day);
      if (iso) {
        onChange(iso);
      }
    } else {
      onChange(toIso(finalParts.year, finalParts.month, finalParts.day));
    }
  };

  const handlePartChange = (part: 'day' | 'month' | 'year', rawVal: string) => {
    if (!rawVal) {
      if (allowClear) {
        const next: DraftParts = { ...activeParts, [part]: '' };
        setDraft(next);
        if (value) {
          onChange('');
        }
      }
      return;
    }
    const numeric = Number(rawVal);
    if (!Number.isInteger(numeric)) return;

    const next: DraftParts = { ...activeParts, [part]: numeric };
    if (!allowClear) {
      if (next.year === '') next.year = todayBase.year;
      if (next.month === '') next.month = todayBase.month;
      if (next.day === '') next.day = 1;
    }
    emitFromParts(next);
  };

  const handleClear = () => {
    setDraft({ year: '', month: '', day: '' });
    onChange('');
  };

  const hasAnyDraft =
    activeParts.year !== '' || activeParts.month !== '' || activeParts.day !== '';

  const oppositeMode: CalendarMode = inputMode === 'hijri' ? 'gregorian' : 'hijri';
  const oppositeHintLabel = inputMode === 'hijri' ? 'الموافق ميلادياً' : 'الموافق هجرياً';

  const selectSizeClass = compact ? 'px-1.5 py-1.5 text-xs' : 'px-2 py-2 text-xs';
  const modeButtonClass = (mode: CalendarMode) =>
    `px-2 py-0.5 rounded text-[10px] font-bold transition-colors leading-tight ${
      inputMode === mode
        ? 'bg-[#0B132B] text-[#DFC388]'
        : 'text-slate-600 hover:text-[#0B132B]'
    }`;

  const renderToggle = () => (
    <div
      className="inline-flex items-center rounded-md border border-[#E4E7EC] bg-[#F6F7F9] p-0.5 shrink-0"
      role="group"
      aria-label="اختيار نوع التقويم للإدخال"
    >
      <button
        type="button"
        onClick={() => handleModeSwitch('gregorian')}
        className={modeButtonClass('gregorian')}
      >
        ميلادي
      </button>
      <button
        type="button"
        onClick={() => handleModeSwitch('hijri')}
        className={modeButtonClass('hijri')}
      >
        هجري
      </button>
    </div>
  );

  return (
    <div className={`space-y-1 ${className}`} title={title}>
      {label && (
        <div className="flex items-center justify-between gap-2 mb-1">
          <label className={`block ${labelClassName}`}>
            {label}
          </label>
          {renderToggle()}
        </div>
      )}

      {!label && (
        <div className="flex items-center justify-between gap-2">
          {renderToggle()}
          {allowClear && (value || hasAnyDraft) && !readOnly && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-500 hover:text-red-600"
              title="مسح التاريخ"
            >
              <X className="w-3 h-3" />
              مسح
            </button>
          )}
        </div>
      )}

      {readOnly ? (
        <div className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-slate-100 text-[#0B132B] cursor-not-allowed flex items-center justify-between gap-2">
          <span className="font-semibold">
            {value ? formatRiyadhDateAr(value, inputMode, { style: 'long' }) : '—'}
          </span>
          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </div>
      ) : (
        <div
          className={
            compact
              ? 'flex flex-wrap sm:flex-nowrap items-center gap-1.5'
              : 'grid grid-cols-[minmax(54px,0.75fr)_minmax(96px,1.5fr)_minmax(72px,1.05fr)] items-center gap-1.5'
          }
        >
          <select
            aria-label="اليوم"
            disabled={disabled}
            value={activeParts.day}
            onChange={(e) => handlePartChange('day', e.target.value)}
            className={`${compact ? 'w-[60px]' : 'w-full'} ${selectSizeClass} border border-[#E4E7EC] rounded-lg bg-white text-[#0B132B] focus:outline-none focus:ring-1 focus:ring-[#C5A059] disabled:bg-slate-100 disabled:text-slate-500`}
          >
            {allowClear && <option value="">اليوم</option>}
            {Array.from({ length: maxDay }, (_, idx) => idx + 1).map((d) => (
              <option key={d} value={d}>
                {toArabicDigits(d)}
              </option>
            ))}
          </select>

          <select
            aria-label="الشهر"
            disabled={disabled}
            value={activeParts.month}
            onChange={(e) => handlePartChange('month', e.target.value)}
            className={`${compact ? 'w-[116px]' : 'w-full'} ${selectSizeClass} border border-[#E4E7EC] rounded-lg bg-white text-[#0B132B] focus:outline-none focus:ring-1 focus:ring-[#C5A059] disabled:bg-slate-100 disabled:text-slate-500`}
          >
            {allowClear && <option value="">الشهر</option>}
            {monthNames.map((mName, idx) => (
              <option key={idx + 1} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>

          <select
            aria-label="السنة"
            disabled={disabled}
            value={activeParts.year}
            onChange={(e) => handlePartChange('year', e.target.value)}
            className={`${compact ? 'w-[78px]' : 'w-full'} ${selectSizeClass} border border-[#E4E7EC] rounded-lg bg-white text-[#0B132B] focus:outline-none focus:ring-1 focus:ring-[#C5A059] disabled:bg-slate-100 disabled:text-slate-500`}
          >
            {allowClear && <option value="">السنة</option>}
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {toArabicDigits(y)}
                {inputMode === 'hijri' && !compact ? ' هـ' : ''}
              </option>
            ))}
          </select>

          {label && allowClear && (value || hasAnyDraft) && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 text-slate-400 hover:text-red-600 rounded shrink-0"
              title="مسح التاريخ"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {required && !readOnly && !disabled && (
        <input
          type="text"
          required
          value={value}
          onChange={() => {}}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only pointer-events-none"
        />
      )}

      {showOppositeHint && value && (
        <p className="text-[10px] text-slate-500 leading-tight">
          {oppositeHintLabel}:{' '}
          <span className="font-semibold text-[#0B132B]">
            {formatRiyadhDateAr(value, oppositeMode, { style: 'long' })}
          </span>
        </p>
      )}
    </div>
  );
}
