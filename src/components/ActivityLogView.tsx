import React, { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { ActivityLog, ROLE_LABELS } from '../types/models';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';

const ACTION_LABELS: Record<string, string> = {
  order_created: 'إنشاء طلب',
  order_updated: 'تعديل طلب',
  task_assigned: 'إسناد مهمة',
  task_received: 'استلام مهمة',
  task_started: 'بدء التنفيذ',
  task_note_added: 'إضافة ملاحظة',
  delivery_submitted: 'تسجيل تسليم',
  task_approved: 'اعتماد المدير',
  revision_requested: 'طلب تعديل',
  payment_disbursed: 'تسجيل صرف',
  payment_reversed: 'تسوية / عكس مالي',
  compensation_updated: 'تعديل مستحقات',
  client_delivery_updated: 'تسليم نهائي للعميل',
  staff_created: 'إنشاء حساب',
  staff_invited: 'دعوة عضو',
  staff_status_changed: 'تغيير حالة حساب',
};

export function ActivityLogView({ logs }: { logs: ActivityLog[] }) {
  const { formatDateTime } = useCalendarPreference();
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'all' && l.actionType !== actionFilter) return false;
      if (q) {
        const hay = `${l.actorName} ${l.orderNumber || ''} ${l.taskTitle || ''} ${l.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, search, actionFilter]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالمستخدم، رقم الطلب، المهمة..."
            className="w-full pr-9 pl-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
        >
          <option value="all">جميع أنواع العمليات</option>
          {Object.entries(ACTION_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E7EC] flex items-center gap-2">
          <History className="w-4 h-4 text-[#9B7732]" />
          <h2 className="text-base font-bold text-[#0B132B]">
            سجل العمليات الرقابي ({filtered.length})
          </h2>
        </div>
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">لا توجد عمليات مسجلة.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                <tr>
                  <th className="py-3 px-4 font-semibold">التاريخ والوقت (الرياض)</th>
                  <th className="py-3 px-4 font-semibold">المستخدم</th>
                  <th className="py-3 px-4 font-semibold">نوع العملية</th>
                  <th className="py-3 px-4 font-semibold">الطلب / المهمة</th>
                  <th className="py-3 px-4 font-semibold">التفاصيل</th>
                  <th className="py-3 px-4 font-semibold">القيم السابقة / الجديدة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F6F7F9]/50">
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTime(log.riyadhTimestamp)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-bold text-[#0B132B]">{log.actorName}</div>
                      <div className="text-slate-500">{ROLE_LABELS[log.actorRole]}</div>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-[#0B132B] whitespace-nowrap">
                      {ACTION_LABELS[log.actionType] || log.actionType}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-mono-tabular font-bold text-[#9B7732]">
                        {log.orderNumber || '—'}
                      </span>
                      {log.taskTitle && <div className="text-slate-600">{log.taskTitle}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{log.summary}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {log.previousValues && <div>سابقاً: {log.previousValues}</div>}
                      {log.newValues && <div className="text-[#0B132B]">جديد: {log.newValues}</div>}
                      {!log.previousValues && !log.newValues && '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
