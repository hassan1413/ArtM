import React, { useState } from 'react';
import { CheckCircle2, RotateCcw, Clock } from 'lucide-react';
import { ProductionTask, UserAccount } from '../types/models';
import { formatSAR, getDeadlineState } from '../utils/riyadhTime';
import { adminApproveTaskDelivery, adminRequestTaskRevision } from '../services/artMomentService';
import { TaskStatusLabel } from './StatusText';

interface AdminTasksReviewViewProps {
  tasks: ProductionTask[];
  actor: UserAccount;
  onOpenOrder: (orderId: string) => void;
}

export function AdminTasksReviewView({
  tasks,
  actor,
  onOpenOrder,
}: AdminTasksReviewViewProps) {
  const [filter, setFilter] = useState<string>('awaiting_review');
  const [reviewTask, setReviewTask] = useState<ProductionTask | null>(null);
  const [mode, setMode] = useState<'approve' | 'revise'>('approve');
  const [notes, setNotes] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newDueTime, setNewDueTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const pendingReviewsCount = tasks.filter((t) => t.status === 'awaiting_review').length;

  const filtered = tasks.filter((t) => {
    if (filter === 'all') return true;
    if (filter === 'overdue') {
      return getDeadlineState(t.dueDate, t.dueTime, t.status === 'approved') === 'overdue';
    }
    return t.status === filter;
  });

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTask) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'approve') {
        await adminApproveTaskDelivery(reviewTask, notes, actor);
        setFeedback(`تم اعتماد تسليم مهمة "${reviewTask.taskType}" بنجاح.`);
      } else {
        await adminRequestTaskRevision(
          reviewTask,
          notes,
          newDueDate || reviewTask.dueDate,
          newDueTime || reviewTask.dueTime,
          actor
        );
        setFeedback(`تم إرجاع المهمة للتعديل إلى ${reviewTask.assigneeName}.`);
      }
      setReviewTask(null);
      setNotes('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Filter Segmented Bar */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-2 flex flex-wrap items-center gap-1.5">
        {[
          { id: 'awaiting_review', label: `بانتظار الاعتماد (${pendingReviewsCount})` },
          { id: 'all', label: `كل المهام (${tasks.length})` },
          { id: 'new', label: 'جديدة' },
          { id: 'in_progress', label: 'قيد التنفيذ' },
          { id: 'needs_revision', label: 'تحتاج تعديل' },
          { id: 'approved', label: 'معتمدة' },
          { id: 'overdue', label: 'متأخرة' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              filter === item.id
                ? 'bg-[#0B132B] text-white'
                : 'text-slate-600 hover:bg-[#F6F7F9]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tasks Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <Clock className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            لا توجد مهام ضمن هذا التصنيف حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                <tr>
                  <th className="py-3 px-4 font-semibold">الطلب</th>
                  <th className="py-3 px-4 font-semibold">المهمة</th>
                  <th className="py-3 px-4 font-semibold">المسؤول</th>
                  <th className="py-3 px-4 font-semibold">الموعد المطلوب</th>
                  <th className="py-3 px-4 font-semibold">التسليم الفعلي</th>
                  <th className="py-3 px-4 font-semibold">المستحق</th>
                  <th className="py-3 px-4 font-semibold">الحالة</th>
                  <th className="py-3 px-4 font-semibold">مراجعة المدير</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {filtered.map((task) => {
                  const isOverdue =
                    getDeadlineState(task.dueDate, task.dueTime, task.status === 'approved') ===
                    'overdue';
                  return (
                    <tr key={task.id} className="hover:bg-[#F6F7F9]/60">
                      <td
                        onClick={() => onOpenOrder(task.orderId)}
                        className="py-3 px-4 cursor-pointer"
                      >
                        <div className="font-mono-tabular font-bold text-[#0B132B]">
                          {task.orderNumber}
                        </div>
                        <div className="text-xs text-slate-500">{task.groomName}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#0B132B]">{task.taskType}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <div>{task.assigneeName}</div>
                        <div className="text-slate-400">
                          {task.assigneeRole === 'employee' ? 'موظف' : 'متعاون'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs">
                        {task.dueDate} · {task.dueTime}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-blue-700">
                        {task.actualDeliveryDate
                          ? `${task.actualDeliveryDate} · ${task.actualDeliveryTime}`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs font-semibold">
                        {formatSAR(task.agreedAmount)}
                      </td>
                      <td className="py-3 px-4">
                        <TaskStatusLabel status={task.status} overdue={isOverdue} />
                      </td>
                      <td className="py-3 px-4">
                        {task.status === 'awaiting_review' ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setReviewTask(task);
                                setMode('approve');
                                setNotes('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              اعتماد
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewTask(task);
                                setMode('revise');
                                setNotes('');
                                setNewDueDate(task.dueDate);
                                setNewDueTime(task.dueTime);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              تعديل
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenOrder(task.orderId)}
                            className="text-xs font-semibold text-[#9B7732] hover:text-[#0B132B]"
                          >
                            عرض الطلب
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {reviewTask && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirm}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#0B132B]">
              {mode === 'approve'
                ? `اعتماد تسليم مهمة: ${reviewTask.taskType}`
                : `طلب تعديل مهمة: ${reviewTask.taskType}`}
            </h3>
            <div className="text-xs text-slate-600">
              الطلب: <strong className="font-mono-tabular">{reviewTask.orderNumber}</strong> ·
              المسؤول: <strong>{reviewTask.assigneeName}</strong>
              {reviewTask.assigneeNotes && (
                <div className="mt-2 p-2.5 rounded-lg bg-[#F6F7F9]">
                  ملاحظة الموظف: {reviewTask.assigneeNotes}
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {mode === 'approve' ? 'ملاحظات المدير (اختياري)' : 'تفاصيل التعديل المطلوب *'}
              </label>
              <textarea
                rows={3}
                required={mode === 'revise'}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              />
            </div>
            {mode === 'revise' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الموعد النهائي الجديد
                  </label>
                  <input
                    type="date"
                    required
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">الوقت الجديد</label>
                  <input
                    type="time"
                    required
                    value={newDueTime}
                    onChange={(e) => setNewDueTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewTask(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold ${
                  mode === 'approve' ? 'bg-emerald-700' : 'bg-red-700'
                }`}
              >
                {busy ? 'جاري التنفيذ...' : mode === 'approve' ? 'اعتماد المهمة' : 'طلب التعديل'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
