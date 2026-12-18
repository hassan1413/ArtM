import React from 'react';
import { Calendar } from 'lucide-react';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';

interface CalendarModeToggleProps {
  compact?: boolean;
}

export function CalendarModeToggle({ compact = false }: CalendarModeToggleProps) {
  const { calendarMode, setCalendarMode } = useCalendarPreference();

  return (
    <div
      className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F6F7F9] border border-[#E4E7EC] no-print"
      role="group"
      aria-label="اختيار نوع التقويم"
    >
      {!compact && (
        <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-semibold text-slate-500">
          <Calendar className="w-3.5 h-3.5 text-[#9B7732]" />
          <span className="hidden sm:inline">التاريخ:</span>
        </span>
      )}
      <button
        type="button"
        onClick={() => setCalendarMode('gregorian')}
        aria-pressed={calendarMode === 'gregorian'}
        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
          calendarMode === 'gregorian'
            ? 'bg-[#0B132B] text-[#DFC388] shadow-sm'
            : 'text-slate-600 hover:text-[#0B132B]'
        }`}
      >
        ميلادي
      </button>
      <button
        type="button"
        onClick={() => setCalendarMode('hijri')}
        aria-pressed={calendarMode === 'hijri'}
        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
          calendarMode === 'hijri'
            ? 'bg-[#0B132B] text-[#DFC388] shadow-sm'
            : 'text-slate-600 hover:text-[#0B132B]'
        }`}
      >
        هجري
      </button>
    </div>
  );
}
