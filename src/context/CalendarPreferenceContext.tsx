import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  CalendarMode,
  formatCalendarDayNumber,
  formatCalendarMonthTitle,
  formatNumberAr,
  formatRiyadhDateAr,
  formatRiyadhDateTimeAr,
  formatRiyadhMonthAr,
  getCalendarPreference,
  saveCalendarPreference,
  toArabicDigits,
} from '../utils/riyadhTime';

interface CalendarPreferenceContextValue {
  calendarMode: CalendarMode;
  setCalendarMode: (mode: CalendarMode) => void;
  formatDate: (dateStr?: string, options?: { style?: 'short' | 'long' | 'numeric' }) => string;
  formatMonth: (ymStr?: string) => string;
  formatDateTime: (value?: string) => string;
  formatDayNumber: (date: Date) => string;
  formatMonthTitle: (date: Date) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  toArabicDigits: (value: string | number | null | undefined) => string;
}

const CalendarPreferenceContext = createContext<CalendarPreferenceContextValue | null>(null);

export function CalendarPreferenceProvider({ children }: { children: React.ReactNode }) {
  const [calendarMode, setCalendarModeState] = useState<CalendarMode>(() => getCalendarPreference());

  const setCalendarMode = useCallback((mode: CalendarMode) => {
    setCalendarModeState(mode);
    saveCalendarPreference(mode);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'art_moment_calendar_type') {
        setCalendarModeState(event.newValue === 'hijri' ? 'hijri' : 'gregorian');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo<CalendarPreferenceContextValue>(
    () => ({
      calendarMode,
      setCalendarMode,
      formatDate: (dateStr, options) => formatRiyadhDateAr(dateStr, calendarMode, options),
      formatMonth: (ymStr) => formatRiyadhMonthAr(ymStr, calendarMode),
      formatDateTime: (val) => formatRiyadhDateTimeAr(val, calendarMode),
      formatDayNumber: (date) => formatCalendarDayNumber(date, calendarMode),
      formatMonthTitle: (date) => formatCalendarMonthTitle(date, calendarMode),
      formatNumber: (val, options) => formatNumberAr(val, options),
      toArabicDigits,
    }),
    [calendarMode, setCalendarMode]
  );

  return (
    <CalendarPreferenceContext.Provider value={value}>
      {children}
    </CalendarPreferenceContext.Provider>
  );
}

export function useCalendarPreference(): CalendarPreferenceContextValue {
  const ctx = useContext(CalendarPreferenceContext);
  if (!ctx) {
    throw new Error('useCalendarPreference must be used inside CalendarPreferenceProvider');
  }
  return ctx;
}

export function DateConversionHint({ date }: { date?: string }) {
  const { calendarMode, formatDate } = useCalendarPreference();
  if (!date || calendarMode !== 'hijri') return null;
  const converted = formatDate(date, { style: 'long' });
  if (!converted || converted === '—') return null;
  return (
    <p className="text-[11px] text-[#9B7732] mt-1 font-medium">
      الموافق هجرياً: {converted}
    </p>
  );
}
