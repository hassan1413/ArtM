import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  RotateCcw,
  Clock,
  Pencil,
  Trash2,
  Save,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  DEFAULT_TASK_SEGMENTS,
  DELIVERY_REFERENCE_LABELS,
  DueDateMode,
  ProductionTask,
  ROLE_LABELS,
  SystemSettings,
  UserAccount,
} from '../types/models';
import { calculateAutoDueDateTime, formatSAR, getDeadlineState } from '../utils/riyadhTime';
import {
  adminApproveTaskDelivery,
  adminRequestTaskRevision,
  deleteProductionTask,
  updateProductionTask,
} from '../services/artMomentService';
import { TaskStatusLabel } from './StatusText';

interface AdminTasksReviewViewProps {
  tasks: ProductionTask[];
  staff: UserAccount[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  actor: UserAccount;
  onOpenOrder: (orderId: string) => void;
}

export function AdminTasksReviewView({
  tasks,
  staff,
  settings,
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
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Edit Task Modal State
  const [editTask, setEditTask] = useState<ProductionTask | null>(null);
  const [editTaskType, setEditTaskType] = useState('');
  const [editAssigneeId, setEditAssigneeId] = useState('');
  const [editSegments, setEditSegments] = useState<string[]>([]);
  const [editCustomSeg, setEditCustomSeg] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAssignedDate, setEditAssignedDate] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editDueDateMode, setEditDueDateMode] = useState<DueDateMode>('manual');
  const [editDueDate, setEditDueDate] = useState('');
  const [editDueTime, setEditDueTime] = useState('');
  const [editAgreedAmount, setEditAgreedAmount] = useState('0');
  const [editAdminNotes, setEditAdminNotes] = useState('');

  // Delete Task Confirmation
  const [deleteTarget, setDeleteTarget] = useState<ProductionTask | null>(null);

  const assignableStaff = staff.filter(
    (s) => (s.role === 'employee' || s.role === 'freelancer') && s.status === 'active'
  );
  const availableSegments =
    settings.taskSegments && settings.taskSegments.length > 0
      ? settings.taskSegments
      : DEFAULT_TASK_SEGMENTS;

  const pendingReviewsCount = tasks.filter((t) => t.status === 'awaiting_review').length;

  const filtered = tasks.filter((t) => {
    if (filter === 'all') return true;
    if (filter === 'overdue') {
      return getDeadlineState(t.dueDate, t.dueTime, t.status === 'approved') === 'overdue';
    }
    return t.status === filter;
  });

  useEffect(() => {
    if (!editTask || editDueDateMode !== 'auto') return;
    const calc = calculateAutoDueDateTime({
      taskType: editTaskType,
      rules: settings.taskDeliveryRules,
      weddingDate: editTask.weddingDate,
      startDate: editStartDate,
      assignedDate: editAssignedDate,
      fallbackDate: editTask.dueDate,
    });
    setEditDueDate(calc.dueDate);
    setEditDueTime(calc.dueTime);
  }, [
    editTask,
    editDueDateMode,
    editTaskType,
    settings.taskDeliveryRules,
    editStartDate,
    editAssignedDate,
  ]);

  const openEditModal = (t: ProductionTask) => {
    setEditTask(t);
    setEditTaskType(t.taskType);
    setEditAssigneeId(t.assigneeId);
    setEditSegments(t.segments ? [...t.segments] : []);
    setEditCustomSeg('');
    setEditDesc(t.description || '');
    setEditAssignedDate(t.assignedDate);
    setEditStartDate(t.startDate);
    setEditDueDateMode(t.dueDateMode === 'auto' ? 'auto' : 'manual');
    setEditDueDate(t.dueDate);
    setEditDueTime(t.dueTime);
    setEditAgreedAmount(String(t.agreedAmount));
    setEditAdminNotes(t.adminNotes || '');
  };

  const toggleEditSegment = (seg: string) => {
    setEditSegments((prev) =>
      prev.includes(seg) ? prev.filter((item) => item !== seg) : [...prev, seg]
    );
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTask) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'approve') {
        await adminApproveTaskDelivery(reviewTask, notes, actor);
        setFeedback({
          type: 'ok',
          text: `تم اعتماد تسليم مهمة "${reviewTask.taskType}" بنجاح.`,
        });
      } else {
        await adminRequestTaskRevision(
          reviewTask,
          notes,
          newDueDate || reviewTask.dueDate,
          newDueTime || reviewTask.dueTime,
          actor
        );
        setFeedback({
          type: 'ok',
          text: `تم إرجاع المهمة للتعديل إلى ${reviewTask.assigneeName}.`,
        });
      }
      setReviewTask(null);
      setNotes('');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تنفيذ المراجعة.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTaskEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTask) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateProductionTask(editTask.id, {
        taskType: editTaskType,
        assigneeId: editAssigneeId,
        segments: editSegments,
        description: editDesc,
        assignedDate: editAssignedDate,
        startDate: editStartDate,
        dueDate: editDueDate,
        dueTime: editDueTime,
        dueDateMode: editDueDateMode,
        agreedAmount: Number(editAgreedAmount) || 0,
        adminNotes: editAdminNotes,
      });
      setFeedback({ type: 'ok', text: `تم تعديل مهمة "${editTaskType}" بنجاح.` });
      setEditTask(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تعديل المهمة.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deleteProductionTask(deleteTarget.id);
      setFeedback({
        type: 'ok',
        text: `تم حذف مهمة "${deleteTarget.taskType}" (${deleteTarget.assigneeName}) بنجاح.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر حذف المهمة.',
      });
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const allEditSegs = Array.from(new Set([...availableSegments, ...editSegments]));
  const editAutoRuleInfo = editTask
    ? calculateAutoDueDateTime({
        taskType: editTaskType,
        rules: settings.taskDeliveryRules,
        weddingDate: editTask.weddingDate,
        startDate: editStartDate,
        assignedDate: editAssignedDate,
        fallbackDate: editTask.dueDate,
      })
    : null;

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline">
            إغلاق
          </button>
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
                  <th className="py-3 px-4 font-semibold">المهمة والفقرات</th>
                  <th className="py-3 px-4 font-semibold">المسؤول</th>
                  <th className="py-3 px-4 font-semibold">الموعد المطلوب</th>
                  <th className="py-3 px-4 font-semibold">التسليم الفعلي</th>
                  <th className="py-3 px-4 font-semibold">المستحق</th>
                  <th className="py-3 px-4 font-semibold">الحالة</th>
                  <th className="py-3 px-4 font-semibold">الإجراءات</th>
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
                      <td className="py-3 px-4 font-semibold text-[#0B132B]">
                        <div>{task.taskType}</div>
                        {task.segments && task.segments.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {task.segments.map((seg) => (
                              <span
                                key={seg}
                                className="px-1.5 py-0.5 rounded-md bg-[#0B132B]/5 border border-[#C5A059]/40 text-[10px] font-semibold text-[#0B132B]"
                              >
                                {seg}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <div>{task.assigneeName}</div>
                        <div className="text-slate-400">
                          {task.assigneeRole === 'employee' ? 'موظف' : 'متعاون'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs whitespace-nowrap">
                        <div>{task.dueDate} · {task.dueTime}</div>
                        <div className="text-[10px] text-slate-400">
                          {task.dueDateMode === 'auto' ? 'تلقائي' : 'يدوي'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-blue-700 whitespace-nowrap">
                        {task.actualDeliveryDate
                          ? `${task.actualDeliveryDate} · ${task.actualDeliveryTime}`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs font-semibold whitespace-nowrap">
                        {formatSAR(task.agreedAmount)}
                      </td>
                      <td className="py-3 px-4">
                        <TaskStatusLabel status={task.status} overdue={isOverdue} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {task.status === 'awaiting_review' && (
                            <>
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
                                إرجاع للتعديل
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(task)}
                            title="تعديل المهمة"
                            className="p-1.5 rounded-lg border border-[#E4E7EC] text-slate-700 hover:bg-[#F6F7F9]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(task)}
                            title="حذف المهمة"
                            className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenOrder(task.orderId)}
                            className="text-xs font-semibold text-[#9B7732] hover:text-[#0B132B] px-1"
                          >
                            الطلب
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review Modal */}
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

      {/* Edit Task Modal */}
      {editTask && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTaskEdits}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <h3 className="text-base font-bold text-[#0B132B]">
                تعديل المهمة ({editTask.orderNumber} · {editTask.groomName})
              </h3>
              <button
                type="button"
                onClick={() => setEditTask(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-[#F6F7F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">نوع المهمة *</label>
                <select
                  value={editTaskType}
                  onChange={(e) => setEditTaskType(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                >
                  {Array.from(new Set([...settings.taskTypes, editTaskType])).map((tt) => (
                    <option key={tt} value={tt}>
                      {tt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">المسؤول *</label>
                <select
                  value={editAssigneeId}
                  onChange={(e) => setEditAssigneeId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                >
                  {assignableStaff.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.fullName} — {ROLE_LABELS[s.role]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المستحق المالي (ر.س) *
                </label>
                <input
                  type="number"
                  min={editTask.paidAmount}
                  step="0.01"
                  required
                  value={editAgreedAmount}
                  onChange={(e) => setEditAgreedAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الإسناد</label>
                <input
                  type="date"
                  required
                  value={editAssignedDate}
                  onChange={(e) => setEditAssignedDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ البدء</label>
                <input
                  type="date"
                  required
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-[#E4E7EC] bg-[#F6F7F9]/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#0B132B]">
                  وقت تسليم المواد ({editTaskType})
                </label>
                <div className="inline-flex rounded-lg border border-[#E4E7EC] bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setEditDueDateMode('auto')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                      editDueDateMode === 'auto'
                        ? 'bg-[#0B132B] text-[#DFC388]'
                        : 'text-slate-600 hover:text-[#0B132B]'
                    }`}
                  >
                    تلقائي (حسب نوع التغطية)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditDueDateMode('manual')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                      editDueDateMode === 'manual'
                        ? 'bg-[#0B132B] text-[#DFC388]'
                        : 'text-slate-600 hover:text-[#0B132B]'
                    }`}
                  >
                    يدوي
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ التسليم</label>
                  <input
                    type="date"
                    required
                    readOnly={editDueDateMode === 'auto'}
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className={`w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular ${
                      editDueDateMode === 'auto' ? 'bg-slate-100 text-[#0B132B] cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">الوقت</label>
                  <input
                    type="time"
                    required
                    readOnly={editDueDateMode === 'auto'}
                    value={editDueTime}
                    onChange={(e) => setEditDueTime(e.target.value)}
                    className={`w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular ${
                      editDueDateMode === 'auto' ? 'bg-slate-100 text-[#0B132B] cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                </div>
              </div>
              {editDueDateMode === 'auto' && editAutoRuleInfo && (
                <p className="text-[11px] text-slate-500">
                  تلقائي: +{editAutoRuleInfo.rule.daysOffset} يوم من{' '}
                  {DELIVERY_REFERENCE_LABELS[editAutoRuleInfo.rule.referenceBase]} (
                  <span className="font-mono-tabular">{editAutoRuleInfo.baseDateUsed}</span>).
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-lg border border-[#E4E7EC] bg-[#F6F7F9]/60 space-y-2.5">
              <label className="block text-xs font-bold text-[#0B132B]">
                تحديد الفقرات (اختيار متعدد)
              </label>
              <div className="flex flex-wrap gap-2">
                {allEditSegs.map((seg) => {
                  const checked = editSegments.includes(seg);
                  return (
                    <label
                      key={seg}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer select-none ${
                        checked
                          ? 'bg-[#0B132B] text-[#DFC388] border-[#0B132B]'
                          : 'bg-white text-slate-700 border-[#E4E7EC]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEditSegment(seg)}
                        className="accent-[#C5A059] w-3.5 h-3.5"
                      />
                      <span>{seg}</span>
                    </label>
                  );
                })}
              </div>
              <div className="flex gap-2 max-w-xs">
                <input
                  type="text"
                  value={editCustomSeg}
                  onChange={(e) => setEditCustomSeg(e.target.value)}
                  placeholder="إضافة فقرة..."
                  className="flex-1 px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = editCustomSeg.trim();
                    if (clean && !editSegments.includes(clean)) {
                      setEditSegments((prev) => [...prev, clean]);
                    }
                    setEditCustomSeg('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#E4E7EC] bg-white text-xs font-semibold text-[#0B132B]"
                >
                  إضافة
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">وصف المهمة</label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات المدير</label>
                <input
                  type="text"
                  value={editAdminNotes}
                  onChange={(e) => setEditAdminNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTask(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold"
              >
                <Save className="w-3.5 h-3.5 text-[#DFC388]" />
                {busy ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Task Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-red-50 text-red-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#0B132B]">تأكيد حذف المهمة</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  هل تريد حذف مهمة <strong>{deleteTarget.taskType}</strong> للطلب{' '}
                  <strong className="font-mono-tabular">{deleteTarget.orderNumber}</strong> المسندة
                  إلى <strong>{deleteTarget.assigneeName}</strong>؟ (لا يمكن حذف مهمة صُرفت عليها
                  دفعات مالية).
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
              >
                {busy ? 'جاري الحذف...' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
