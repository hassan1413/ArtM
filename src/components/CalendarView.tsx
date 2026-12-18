import React, { useMemo, useState } from 'react';
import { ChevronRight, ChevronLeft } from 'lucide-react';
import { ProductionTask, WeddingOrder } from '../types/models';
import {
  getCalendarDayParts,
  getDeadlineState,
  getLocalRiyadhNow,
  toArabicDigits,
} from '../utils/riyadhTime';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';
import { CalendarModeToggle } from './CalendarModeToggle';

interface CalendarViewProps {
  orders: WeddingOrder[];
  tasks: ProductionTask[];
  onOpenOrder: (orderId: string) => void;
}

interface CalendarEvent {
  id: string;
  orderId: string;
  date: string;
  title: string;
  subtitle: string;
  kind: 'wedding' | 'client_delivery' | 'task_due';
  colorClass: string;
}

export function CalendarView({ orders, tasks, onOpenOrder }: CalendarViewProps) {
  const { calendarMode, formatMonthTitle } = useCalendarPreference();
  const todayStr = getLocalRiyadhNow().date;
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [anchorDate, setAnchorDate] = useState(() => new Date(`${todayStr}T12:00:00+03:00`));

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    const add = (ev: CalendarEvent) => {
      if (!ev.date) return;
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    };

    for (const order of orders) {
      add({
        id: `w_${order.id}`,
        orderId: order.id,
        date: order.weddingDate,
        title: `زواج: ${order.groomName}`,
        subtitle: order.orderNumber,
        kind: 'wedding',
        colorClass: 'text-[#0B132B] bg-[#DFC388]/30 border-[#C5A059]/40',
      });

      const orderState = getDeadlineState(
        order.agreedDeliveryDate,
        order.agreedDeliveryTime,
        order.orderStatus === 'completed'
      );
      const clientColor =
        orderState === 'completed'
          ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
          : orderState === 'overdue'
            ? 'text-red-800 bg-red-50 border-red-200'
            : orderState === 'due_soon'
              ? 'text-amber-900 bg-amber-50 border-amber-200'
              : 'text-blue-800 bg-blue-50 border-blue-200';

      add({
        id: `c_${order.id}`,
        orderId: order.id,
        date: order.agreedDeliveryDate,
        title: `تسليم عميل: ${order.orderNumber}`,
        subtitle: order.customerName,
        kind: 'client_delivery',
        colorClass: clientColor,
      });
    }

    for (const task of tasks) {
      const state = getDeadlineState(task.dueDate, task.dueTime, task.status === 'approved');
      let colorClass = 'text-slate-700 bg-slate-100 border-slate-200';
      if (state === 'completed') colorClass = 'text-emerald-800 bg-emerald-50 border-emerald-200';
      else if (state === 'overdue') colorClass = 'text-red-800 bg-red-50 border-red-200';
      else if (state === 'due_soon') colorClass = 'text-amber-900 bg-amber-50 border-amber-200';
      else if (task.status === 'in_progress' || task.status === 'received' || task.status === 'awaiting_review') {
        colorClass = 'text-blue-800 bg-blue-50 border-blue-200';
      }

      add({
        id: `t_${task.id}`,
        orderId: task.orderId,
        date: task.dueDate,
        title: `${task.taskType} (${task.assigneeName})`,
        subtitle: `${task.orderNumber} · ${toArabicDigits(task.dueTime)}`,
        kind: 'task_due',
        colorClass,
      });
    }

    return map;
  }, [orders, tasks]);

  const days = useMemo(() => {
    const year = anchorDate.getFullYear();
    const month = anchorDate.getMonth();

    if (viewMode === 'week') {
      const start = new Date(anchorDate);
      start.setDate(anchorDate.getDate() - anchorDate.getDay());
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }

    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const startGrid = new Date(year, month, 1 - startOffset);
    return Array.from({ length: 35 }, (_, i) => {
      const d = new Date(startGrid);
      d.setDate(startGrid.getDate() + i);
      return d;
    });
  }, [anchorDate, viewMode]);

  const stepPeriod = (dir: -1 | 1) => {
    const next = new Date(anchorDate);
    if (viewMode === 'month') next.setMonth(next.getMonth() + dir);
    else next.setDate(next.getDate() + dir * 7);
    setAnchorDate(next);
  };

  const monthTitle = formatMonthTitle(anchorDate);

  const dayNames = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => stepPeriod(-1)}
            className="p-2 rounded-lg border border-[#E4E7EC] hover:bg-[#F6F7F9]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <span className="text-base font-bold text-[#0B132B] min-w-[140px] text-center">
            {monthTitle}
          </span>
          <button
            type="button"
            onClick={() => stepPeriod(1)}
            className="p-2 rounded-lg border border-[#E4E7EC] hover:bg-[#F6F7F9]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Color Key */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="text-emerald-700 font-semibold">أخضر: معتمد/مكتمل</span>
          <span className="text-amber-700 font-semibold">أصفر: قريب الموعد</span>
          <span className="text-red-700 font-semibold">أحمر: متأخر</span>
          <span className="text-blue-700 font-semibold">أزرق: قيد التنفيذ</span>
          <span className="text-slate-500 font-semibold">رمادي: جديد</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CalendarModeToggle compact />
          <div className="flex items-center gap-1 p-1 bg-[#F6F7F9] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                viewMode === 'month' ? 'bg-white text-[#0B132B] shadow-sm' : 'text-slate-600'
              }`}
            >
              شهري
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                viewMode === 'week' ? 'bg-white text-[#0B132B] shadow-sm' : 'text-slate-600'
              }`}
            >
              أسبوعي
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="grid grid-cols-7 bg-[#F6F7F9] border-b border-[#E4E7EC]">
          {dayNames.map((dn) => (
            <div key={dn} className="py-2.5 px-2 text-center text-xs font-bold text-slate-600">
              {dn}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-x-reverse divide-y divide-[#E4E7EC]">
          {days.map((d) => {
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            const dateStr = `${yyyy}-${mm}-${dd}`;
            const isToday = dateStr === todayStr;
            const dayEvents = eventsByDate.get(dateStr) || [];
            const dayParts = getCalendarDayParts(d, calendarMode);
            const showMonthName = dayParts.isFirstOfMonth || viewMode === 'week';

            return (
              <div
                key={dateStr}
                className={`min-h-[110px] p-2 space-y-1.5 ${
                  d.getMonth() !== anchorDate.getMonth() && viewMode === 'month'
                    ? 'bg-slate-50/60'
                    : 'bg-white'
                }`}
              >
                <div
                  className={`text-xs font-mono-tabular font-bold ${
                    isToday ? 'text-[#9B7732]' : 'text-slate-600'
                  }`}
                >
                  {dayParts.dayText}
                  {showMonthName ? ` ${dayParts.monthLabel}` : ''}
                  {isToday ? ' · اليوم' : ''}
                </div>
                <div className="space-y-1">
                  {dayEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onOpenOrder(ev.orderId)}
                      className={`w-full text-right px-1.5 py-1 rounded border text-[11px] leading-tight block truncate ${ev.colorClass}`}
                      title={`${ev.title} - ${ev.subtitle}`}
                    >
                      {ev.title}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
