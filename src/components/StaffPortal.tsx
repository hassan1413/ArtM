import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Send,
  MessageSquarePlus,
  Play,
  PackageCheck,
  X,
  AlertTriangle,
  CalendarDays,
  MapPin,
  Banknote,
} from 'lucide-react';
import {
  DeliveryRecord,
  PaymentTransaction,
  ProductionTask,
  ROLE_LABELS,
  UserAccount,
} from '../types/models';
import { formatNumberAr, formatSAR, getDeadlineState, toArabicDigits } from '../utils/riyadhTime';
import {
  staffAddTaskNote,
  staffReceiveTask,
  staffStartTask,
  staffSubmitTaskDelivery,
} from '../services/artMomentService';
import { PaymentStatusLabel, TaskStatusLabel } from './StatusText';
import { StaffTab } from './SidebarLayout';
import { useAuth } from '../context/AuthContext';
import { isInternalAuthEmail } from '../utils/cryptoHelpers';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';

interface StaffPortalProps {
  activeTab: StaffTab;
  profile: UserAccount;
  tasks: ProductionTask[];
  payments: PaymentTransaction[];
  deliveries: DeliveryRecord[];
  onSelectTab: (tab: StaffTab) => void;
}

export function StaffPortal({
  activeTab,
  profile,
  tasks,
  payments,
  deliveries,
  onSelectTab,
}: StaffPortalProps) {
  const { updateMyProfile, changeMyPassword } = useAuth();
  const { formatDate, formatDateTime } = useCalendarPreference();
  const [selectedTask, setSelectedTask] = useState<ProductionTask | null>(null);
  const [deliveryModalTask, setDeliveryModalTask] = useState<ProductionTask | null>(null);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // Account edit state
  const [editName, setEditName] = useState(profile.fullName);
  const [editPhone, setEditPhone] = useState(profile.phone);
  const [savingAccount, setSavingAccount] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const totalAssigned = tasks.length;
  const newTasks = tasks.filter((t) => t.status === 'new').length;
  const inProgressTasks = tasks.filter(
    (t) => t.status === 'received' || t.status === 'in_progress' || t.status === 'needs_revision'
  ).length;
  const completedTasks = tasks.filter((t) => t.status === 'approved').length;
  const awaitingReviewTasks = tasks.filter((t) => t.status === 'awaiting_review').length;
  const overdueTasks = tasks.filter(
    (t) => getDeadlineState(t.dueDate, t.dueTime, t.status === 'approved') === 'overdue'
  ).length;

  const totalAgreed = tasks.reduce((s, t) => s + (t.agreedAmount || 0), 0);
  const totalPaid = tasks.reduce((s, t) => s + (t.paidAmount || 0), 0);
  const totalRemaining = tasks.reduce((s, t) => s + (t.remainingAmount || 0), 0);

  const formatActionError = (err: unknown, fallback: string): string => {
    if (!(err instanceof Error)) return fallback;
    try {
      const parsed = JSON.parse(err.message) as { error?: string; operationType?: string; path?: string };
      if (parsed?.error) {
        if (parsed.error.includes('Missing or insufficient permissions')) {
          return `تعذر تنفيذ العملية بسبب رفض الصلاحيات (${parsed.operationType ?? 'update'} على ${parsed.path ?? ''}). يرجى إعادة تحميل الصفحة والمحاولة مرة أخرى.`;
        }
        return parsed.error;
      }
    } catch {
      // Plain error message
    }
    return err.message || fallback;
  };

  const handleAction = async (fn: () => Promise<void>, successMessage: string) => {
    setFeedback(null);
    setBusyId(selectedTask?.id || 'busy');
    try {
      await fn();
      setFeedback({ type: 'ok', text: successMessage });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: formatActionError(err, 'حدث خطأ أثناء تنفيذ العملية.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveryModalTask) return;
    setBusyId(deliveryModalTask.id);
    setFeedback(null);
    try {
      const serverStamp = await staffSubmitTaskDelivery(deliveryModalTask, deliveryNote, profile);
      setFeedback({
        type: 'ok',
        text: `تم تسجيل تسليم المواد بتوقيت السعودية المعتمد (${formatDate(serverStamp.date)} · ${toArabicDigits(serverStamp.time)}) وأصبحت المهمة بانتظار مراجعة المدير.`,
      });
      setDeliveryModalTask(null);
      setDeliveryNote('');
      setSelectedTask(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: formatActionError(err, 'تعذر تسجيل التسليم.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = editName.trim().slice(0, 120);
    const cleanPhone = editPhone.trim().slice(0, 30);
    if (cleanName.length < 2) {
      setFeedback({ type: 'err', text: 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.' });
      return;
    }
    if (cleanPhone.length < 5) {
      setFeedback({ type: 'err', text: 'يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.' });
      return;
    }
    setSavingAccount(true);
    setFeedback(null);
    try {
      await updateMyProfile(cleanName, cleanPhone);
      setFeedback({ type: 'ok', text: 'تم تحديث بيانات حسابك بنجاح.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: formatActionError(err, 'تعذر تحديث بيانات الحساب.'),
      });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!currentPassword) {
      setFeedback({ type: 'err', text: 'يرجى إدخال كلمة المرور الحالية.' });
      return;
    }
    if (newPassword.length < 6) {
      setFeedback({ type: 'err', text: 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'err', text: 'كلمتا المرور غير متطابقتين.' });
      return;
    }
    setSavingPassword(true);
    try {
      await changeMyPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'ok', text: 'تم تحديث كلمة المرور بنجاح.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تحديث كلمة المرور.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  // Unique order participations for Freelancer/Employee achievements history
  const filteredTasks = tasks.filter((t) => {
    if (filterStatus === 'all') return true;
    if (filterStatus === 'overdue') {
      return getDeadlineState(t.dueDate, t.dueTime, t.status === 'approved') === 'overdue';
    }
    return t.status === filterStatus;
  });

  // Always sync selectedTask from latest snapshot
  const liveSelectedTask = selectedTask
    ? tasks.find((t) => t.id === selectedTask.id) || selectedTask
    : null;

  const reversedPaymentIds = new Set(
    payments
      .filter((p) => p.entryType === 'reversal' && p.relatedPaymentId)
      .map((p) => p.relatedPaymentId as string)
  );
  const activeDisbursements = payments.filter(
    (p) => p.entryType === 'disbursement' && !reversedPaymentIds.has(p.id)
  );
  const deliveredPaymentTasks = tasks.filter((t) => t.paidAmount > 0);
  const liveTaskDisbursements = liveSelectedTask
    ? activeDisbursements.filter((p) => p.taskId === liveSelectedTask.id)
    : [];

  return (
    <div className="space-y-6">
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

      {/* HOME TAB */}
      {activeTab === 'home' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-4">
            {[
              { label: 'إجمالي المهام المسندة', value: formatNumberAr(totalAssigned) },
              { label: 'المهام الجديدة', value: formatNumberAr(newTasks) },
              { label: 'قيد التنفيذ / التعديل', value: formatNumberAr(inProgressTasks) },
              { label: 'بانتظار اعتماد المدير', value: formatNumberAr(awaitingReviewTasks) },
              { label: 'المهام المكتملة المعتمدة', value: formatNumberAr(completedTasks) },
              { label: 'المهام المتأخرة', value: formatNumberAr(overdueTasks), tone: 'red' },
              { label: 'إجمالي المستحقات', value: formatSAR(totalAgreed) },
              { label: 'إجمالي المصروف', value: formatSAR(totalPaid), tone: 'green' },
              { label: 'الرصيد المتبقي', value: formatSAR(totalRemaining), tone: 'gold' },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-white border border-[#E4E7EC] rounded-xl p-4 flex flex-col justify-between"
              >
                <span className="text-xs text-slate-500">{item.label}</span>
                <span
                  className={`text-xl font-bold mt-2 font-mono-tabular ${
                    item.tone === 'red'
                      ? 'text-red-700'
                      : item.tone === 'green'
                        ? 'text-emerald-700'
                        : item.tone === 'gold'
                          ? 'text-[#9B7732]'
                          : 'text-[#0B132B]'
                  }`}
                >
                  {item.value}
                </span>
              </div>
            ))}
          </div>

          {deliveredPaymentTasks.length > 0 && (
            <section className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <Banknote className="w-5 h-5 text-emerald-700 shrink-0" />
                  <span>إشعار مالي: تم تسليمك المبلغ</span>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTab('my_earnings')}
                  className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline"
                >
                  عرض سجل مستحقاتي
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {deliveredPaymentTasks.slice(0, 6).map((t) => {
                  const latestPay = activeDisbursements.find((p) => p.taskId === t.id);
                  return (
                    <div
                      key={t.id}
                      onClick={() => {
                        setSelectedTask(t);
                        setNoteInput(t.assigneeNotes || '');
                      }}
                      className="bg-white border border-emerald-200 rounded-lg p-3.5 cursor-pointer hover:border-emerald-400 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 text-xs">
                        <div className="font-bold text-emerald-900">
                          {t.paymentStatus === 'paid'
                            ? 'تم تسليمك المبلغ بالكامل'
                            : 'تم تسليمك دفعة من المبلغ'}
                        </div>
                        <div className="text-slate-700 font-semibold">
                          {t.taskType} ·{' '}
                          <span className="font-mono-tabular text-[#9B7732]">{t.orderNumber}</span>
                        </div>
                        {latestPay && (
                          <div className="text-[11px] text-slate-500 font-mono-tabular">
                            {latestPay.paymentMethod} · {formatDate(latestPay.paymentDate)} ·{' '}
                            {latestPay.receiptNumber}
                          </div>
                        )}
                      </div>
                      <div className="text-left shrink-0">
                        <div className="font-mono-tabular font-bold text-sm text-emerald-700">
                          {formatSAR(t.paidAmount)}
                        </div>
                        {t.remainingAmount > 0 && (
                          <div className="font-mono-tabular text-[11px] text-[#9B7732]">
                            متبقي: {formatSAR(t.remainingAmount)}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E7EC] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B132B]">المهام النشطة المطلوب إنجازها</h2>
              <button
                type="button"
                onClick={() => onSelectTab('my_tasks')}
                className="text-xs font-semibold text-[#9B7732] hover:text-[#0B132B]"
              >
                عرض جميع المهام
              </button>
            </div>
            {tasks.filter((t) => t.status !== 'approved').length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                لا توجد مهام غير معتمدة حالياً.
              </div>
            ) : (
              <div className="divide-y divide-[#E4E7EC]">
                {tasks
                  .filter((t) => t.status !== 'approved')
                  .slice(0, 6)
                  .map((task) => {
                    const isOverdue =
                      getDeadlineState(task.dueDate, task.dueTime, false) === 'overdue';
                    return (
                      <div
                        key={task.id}
                        onClick={() => {
                          setSelectedTask(task);
                          setNoteInput(task.assigneeNotes || '');
                        }}
                        className="p-4 hover:bg-[#F6F7F9]/70 cursor-pointer flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <div className="font-bold text-sm text-[#0B132B]">
                            {task.taskType} ·{' '}
                            <span className="font-mono-tabular text-[#9B7732]">
                              {task.orderNumber}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            العريس: {task.groomName} · الباقة: {task.packageType} · التسليم المطلوب:{' '}
                            <span className="font-mono-tabular">
                              {formatDate(task.dueDate)} {task.dueTime}
                            </span>
                          </div>
                          {task.segments && task.segments.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-1.5">
                              {task.segments.map((seg) => (
                                <span
                                  key={seg}
                                  className="px-2 py-0.5 rounded-md bg-[#0B132B]/5 border border-[#C5A059]/40 text-[11px] font-semibold text-[#0B132B]"
                                >
                                  {seg}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="text-xs font-mono-tabular font-semibold text-[#0B132B]">
                            {formatSAR(task.agreedAmount)}
                          </span>
                          <TaskStatusLabel status={task.status} overdue={isOverdue} />
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* MY TASKS TAB */}
      {activeTab === 'my_tasks' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[#E4E7EC] rounded-xl p-2">
            {[
              { id: 'all', label: 'الكل' },
              { id: 'new', label: 'جديدة' },
              { id: 'in_progress', label: 'قيد التنفيذ' },
              { id: 'needs_revision', label: 'تحتاج تعديل' },
              { id: 'awaiting_review', label: 'بانتظار المراجعة' },
              { id: 'approved', label: 'معتمدة' },
              { id: 'overdue', label: 'متأخرة' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterStatus(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  filterStatus === f.id
                    ? 'bg-[#0B132B] text-white'
                    : 'text-slate-600 hover:bg-[#F6F7F9]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            {filteredTasks.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                لا توجد مهام مطابقة للتصفية المحددة.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                    <tr>
                      <th className="py-3 px-4 font-semibold">رقم الطلب</th>
                      <th className="py-3 px-4 font-semibold">المهمة</th>
                      <th className="py-3 px-4 font-semibold">العريس / المناسبة</th>
                      <th className="py-3 px-4 font-semibold">موعد التسليم المطلوب</th>
                      <th className="py-3 px-4 font-semibold">المستحق</th>
                      <th className="py-3 px-4 font-semibold">الحالة</th>
                      <th className="py-3 px-4 font-semibold">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E7EC]">
                    {filteredTasks.map((task) => {
                      const isOverdue =
                        getDeadlineState(task.dueDate, task.dueTime, task.status === 'approved') ===
                        'overdue';
                      return (
                        <tr key={task.id} className="hover:bg-[#F6F7F9]/60">
                          <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0B132B]">
                            {task.orderNumber}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#0B132B]">
                            <div>{task.taskType}</div>
                            {task.segments && task.segments.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {task.segments.map((seg) => (
                                  <span
                                    key={seg}
                                    className="px-1.5 py-0.5 rounded-md bg-[#F6F7F9] border border-[#E4E7EC] text-[10px] font-semibold text-slate-700"
                                  >
                                    {seg}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            <div>{task.groomName}</div>
                            <div className="text-slate-400">{task.packageType}</div>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                            {formatDate(task.dueDate)} · {task.dueTime}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0B132B]">
                            <div>{formatSAR(task.agreedAmount)}</div>
                            {task.paymentStatus === 'paid' && task.agreedAmount > 0 ? (
                              <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                                تم تسليمك المبلغ
                              </div>
                            ) : task.paymentStatus === 'partial' && task.paidAmount > 0 ? (
                              <div className="text-[11px] font-semibold text-amber-700 mt-0.5">
                                تم تسليمك: {formatSAR(task.paidAmount)}
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4">
                            <TaskStatusLabel status={task.status} overdue={isOverdue} />
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTask(task);
                                setNoteInput(task.assigneeNotes || '');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246] whitespace-nowrap"
                            >
                              فتح المهمة
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DEADLINES TAB */}
      {activeTab === 'deadlines' && (
        <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E7EC]">
            <h2 className="text-base font-bold text-[#0B132B]">جدول المواعيد والتسليمات المطلوبة</h2>
          </div>
          {tasks.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">لا توجد مواعيد مسجلة.</div>
          ) : (
            <div className="divide-y divide-[#E4E7EC]">
              {tasks.map((task) => {
                const state = getDeadlineState(
                  task.dueDate,
                  task.dueTime,
                  task.status === 'approved'
                );
                return (
                  <div
                    key={task.id}
                    onClick={() => {
                      setSelectedTask(task);
                      setNoteInput(task.assigneeNotes || '');
                    }}
                    className="p-4 hover:bg-[#F6F7F9]/60 cursor-pointer flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="font-bold text-sm text-[#0B132B]">
                        {task.taskType} — {task.orderNumber} ({task.groomName})
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="w-3.5 h-3.5" />
                          الزواج: {formatDate(task.weddingDate)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          موعد تسليمك:{' '}
                          <span className="font-mono-tabular">
                            {formatDate(task.dueDate)} {task.dueTime}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {task.eventLocation}
                        </span>
                      </div>
                    </div>
                    <TaskStatusLabel status={task.status} overdue={state === 'overdue'} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ACHIEVEMENTS & PARTICIPATED ORDERS TAB */}
      {activeTab === 'achievements' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E7EC]">
              <h2 className="text-base font-bold text-[#0B132B]">
                سجل الطلبات التي شاركت فيها وإنجازاتك المعتمدة
              </h2>
            </div>
            {tasks.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                لم يتم إسناد طلبات لك بعد.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                    <tr>
                      <th className="py-3 px-4 font-semibold">رقم الطلب</th>
                      <th className="py-3 px-4 font-semibold">العريس</th>
                      <th className="py-3 px-4 font-semibold">الباقة</th>
                      <th className="py-3 px-4 font-semibold">تاريخ الزواج</th>
                      <th className="py-3 px-4 font-semibold">المهمة</th>
                      <th className="py-3 px-4 font-semibold">وقت التسليم الفعلي</th>
                      <th className="py-3 px-4 font-semibold">حالة الاعتماد</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E7EC]">
                    {tasks.map((task) => (
                      <tr key={task.id}>
                        <td className="py-3 px-4 font-mono-tabular font-semibold">{task.orderNumber}</td>
                        <td className="py-3 px-4">{task.groomName}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">{task.packageType}</td>
                        <td className="py-3 px-4 font-mono-tabular text-xs whitespace-nowrap">
                          {formatDate(task.weddingDate)}
                        </td>
                        <td className="py-3 px-4 font-medium">{task.taskType}</td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                          {task.actualDeliveryDate
                            ? `${formatDate(task.actualDeliveryDate)} · ${task.actualDeliveryTime}`
                            : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <TaskStatusLabel status={task.status} />
                          {task.paymentStatus === 'paid' && task.agreedAmount > 0 && (
                            <div className="text-[11px] font-semibold text-emerald-700 mt-1">
                              تم تسليمك المبلغ
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {deliveries.length > 0 && (
            <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E4E7EC]">
                <h3 className="text-sm font-bold text-[#0B132B]">سجل التسليمات والمراجعات</h3>
              </div>
              <div className="divide-y divide-[#E4E7EC]">
                {deliveries.map((d) => (
                  <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-bold text-[#0B132B]">{d.orderNumber}</span> · {d.taskType} ·{' '}
                      <span className="font-semibold">
                        {d.action === 'submitted'
                          ? 'تم رفع التسليم'
                          : d.action === 'approved'
                            ? 'اعتماد المدير'
                            : 'طلب تعديل'}
                      </span>
                      {d.notes && <div className="text-slate-500 mt-1">{d.notes}</div>}
                    </div>
                    <span className="font-mono-tabular text-slate-500">
                      {formatDateTime(d.riyadhTimestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MY EARNINGS TAB */}
      {activeTab === 'my_earnings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
              <div className="text-xs text-slate-500">إجمالي المستحقات المتفق عليها</div>
              <div className="text-2xl font-bold text-[#0B132B] font-mono-tabular mt-2">
                {formatSAR(totalAgreed)}
              </div>
            </div>
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
              <div className="text-xs text-slate-500">إجمالي المبالغ المصروفة</div>
              <div className="text-2xl font-bold text-emerald-700 font-mono-tabular mt-2">
                {formatSAR(totalPaid)}
              </div>
            </div>
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
              <div className="text-xs text-slate-500">الرصيد المتبقي لك</div>
              <div className="text-2xl font-bold text-[#9B7732] font-mono-tabular mt-2">
                {formatSAR(totalRemaining)}
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E7EC]">
              <h2 className="text-base font-bold text-[#0B132B]">مستحقاتي حسب كل طلب</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">رقم الطلب</th>
                    <th className="py-3 px-4 font-semibold">المهمة</th>
                    <th className="py-3 px-4 font-semibold">حالة الاعتماد</th>
                    <th className="py-3 px-4 font-semibold">المستحق</th>
                    <th className="py-3 px-4 font-semibold">المصروف</th>
                    <th className="py-3 px-4 font-semibold">المتبقي</th>
                    <th className="py-3 px-4 font-semibold">حالة الصرف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {tasks.map((t) => (
                    <tr key={t.id}>
                      <td className="py-3 px-4 font-mono-tabular font-semibold">{t.orderNumber}</td>
                      <td className="py-3 px-4">{t.taskType}</td>
                      <td className="py-3 px-4">
                        <TaskStatusLabel status={t.status} />
                      </td>
                      <td className="py-3 px-4 font-mono-tabular">{formatSAR(t.agreedAmount)}</td>
                      <td className="py-3 px-4 font-mono-tabular text-emerald-700">
                        {formatSAR(t.paidAmount)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#9B7732]">
                        {formatSAR(t.remainingAmount)}
                      </td>
                      <td className="py-3 px-4">
                        {t.paymentStatus === 'paid' && t.agreedAmount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            تم تسليمك المبلغ
                          </span>
                        ) : (
                          <PaymentStatusLabel status={t.paymentStatus} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E7EC]">
              <h2 className="text-base font-bold text-[#0B132B]">سجل الحوالات والدفعات المستلمة</h2>
            </div>
            {payments.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">لا توجد دفعات مصروفة بعد.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                    <tr>
                      <th className="py-3 px-4 font-semibold">رقم العملية</th>
                      <th className="py-3 px-4 font-semibold">الطلب</th>
                      <th className="py-3 px-4 font-semibold">المبلغ</th>
                      <th className="py-3 px-4 font-semibold">التاريخ والوقت</th>
                      <th className="py-3 px-4 font-semibold">طريقة الدفع</th>
                      <th className="py-3 px-4 font-semibold">المرجع</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E7EC]">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4 font-mono-tabular font-semibold">
                          {p.receiptNumber}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular">
                          {p.orderNumber} · {p.taskType}
                        </td>
                        <td
                          className={`py-3 px-4 font-mono-tabular font-bold ${
                            p.entryType === 'reversal' ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatSAR(p.amount)}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs whitespace-nowrap">
                          {formatDate(p.paymentDate)} · {p.paymentTime}
                        </td>
                        <td className="py-3 px-4 text-xs">{p.paymentMethod}</td>
                        <td className="py-3 px-4 text-xs text-slate-500">
                          {p.transferReference || p.notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MY ACCOUNT TAB */}
      {activeTab === 'my_account' && (
        <div className="space-y-6 max-w-xl">
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-[#0B132B]">بيانات حسابي</h2>
              <p className="text-xs text-slate-500 mt-1">
                نوع الحساب والتخصص واسم المستخدم تحددها الإدارة ولا يمكن تعديلها من حساب الموظف.
              </p>
            </div>
            <form onSubmit={handleSaveAccount} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم الكامل</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">رقم الجوال</label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={30}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">اسم المستخدم للدخول</label>
                  <input
                    type="text"
                    disabled
                    value={`@${profile.username}`}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-[#F6F7F9] text-slate-600 font-mono-tabular"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">نوع الحساب والتخصص</label>
                  <input
                    type="text"
                    disabled
                    value={`${ROLE_LABELS[profile.role]} · ${profile.specialty}`}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-[#F6F7F9] text-slate-500"
                  />
                </div>
                {!isInternalAuthEmail(profile.email) && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      البريد الإلكتروني للتواصل
                    </label>
                    <input
                      type="text"
                      disabled
                      value={profile.email}
                      className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-[#F6F7F9] text-slate-500"
                      dir="ltr"
                    />
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={savingAccount}
                className="px-5 py-2.5 rounded-lg bg-[#0B132B] text-white text-sm font-semibold hover:bg-[#162246] disabled:opacity-50"
              >
                {savingAccount ? 'جاري الحفظ...' : 'حفظ التغييرات'}
              </button>
            </form>
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#0B132B]">تغيير كلمة المرور</h3>
              <p className="text-xs text-slate-500 mt-1">
                يمكنك تحديث كلمة المرور الخاصة بحسابك في أي وقت.
              </p>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  كلمة المرور الحالية
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور الحالية"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  dir="ltr"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    كلمة المرور الجديدة
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="6 أحرف فأكثر"
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تأكيد كلمة المرور
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="أعد كتابة كلمة المرور"
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                    dir="ltr"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingPassword}
                className="px-5 py-2.5 rounded-lg border border-[#0B132B] text-[#0B132B] text-sm font-semibold hover:bg-[#F6F7F9] disabled:opacity-50"
              >
                {savingPassword ? 'جاري التحديث...' : 'تحديث كلمة المرور'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TASK DETAIL MODAL */}
      {liveSelectedTask && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E7EC] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EC] pb-4">
              <div>
                <div className="text-xs font-mono-tabular text-[#9B7732] font-semibold">
                  {liveSelectedTask.orderNumber}
                </div>
                <h3 className="text-lg font-bold text-[#0B132B] mt-0.5">
                  {liveSelectedTask.taskType}
                </h3>
                <div className="mt-1">
                  <TaskStatusLabel
                    status={liveSelectedTask.status}
                    overdue={
                      getDeadlineState(
                        liveSelectedTask.dueDate,
                        liveSelectedTask.dueTime,
                        liveSelectedTask.status === 'approved'
                      ) === 'overdue'
                    }
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-[#F6F7F9]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {liveSelectedTask.status === 'needs_revision' && liveSelectedTask.revisionNote && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-red-700" />
                  ملاحظة طلب التعديل من المدير ({formatDateTime(liveSelectedTask.revisionRequestedAtServer)})
                </div>
                <p>{liveSelectedTask.revisionNote}</p>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <div className="text-slate-500">اسم العريس</div>
                <div className="font-semibold text-[#0B132B] mt-0.5">{liveSelectedTask.groomName}</div>
              </div>
              <div>
                <div className="text-slate-500">نوع المناسبة</div>
                <div className="font-semibold text-[#0B132B] mt-0.5">{liveSelectedTask.eventType}</div>
              </div>
              <div>
                <div className="text-slate-500">نوع الباقة</div>
                <div className="font-semibold text-[#0B132B] mt-0.5">{liveSelectedTask.packageType}</div>
              </div>
              <div>
                <div className="text-slate-500">تاريخ المناسبة</div>
                <div className="font-mono-tabular font-semibold text-[#0B132B] mt-0.5">
                  {formatDate(liveSelectedTask.weddingDate)} · {liveSelectedTask.weddingTime}
                </div>
              </div>
              <div>
                <div className="text-slate-500">التسليم النهائي للعميل</div>
                <div className="font-mono-tabular font-semibold text-[#0B132B] mt-0.5">
                  {formatDate(liveSelectedTask.clientDeliveryDate)} · {liveSelectedTask.clientDeliveryTime}
                </div>
              </div>
              <div>
                <div className="text-slate-500">التسليم المطلوب منك</div>
                <div className="font-mono-tabular font-bold text-[#9B7732] mt-0.5">
                  {formatDate(liveSelectedTask.dueDate)} · {liveSelectedTask.dueTime}
                </div>
              </div>
            </div>

            {liveSelectedTask.segments && liveSelectedTask.segments.length > 0 && (
              <div className="p-3.5 rounded-lg bg-[#0B132B]/[0.03] border border-[#C5A059]/40 text-xs">
                <div className="font-bold text-[#0B132B] mb-2">الفقرات المحددة للتنفيذ:</div>
                <div className="flex flex-wrap gap-2">
                  {liveSelectedTask.segments.map((seg) => (
                    <span
                      key={seg}
                      className="px-2.5 py-1 rounded-md bg-white border border-[#C5A059]/60 font-semibold text-[#0B132B]"
                    >
                      {seg}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {liveSelectedTask.description && (
              <div className="p-3.5 rounded-lg bg-[#F6F7F9] text-xs text-slate-700 leading-relaxed">
                <div className="font-bold text-[#0B132B] mb-1">وصف المهمة:</div>
                {liveSelectedTask.description}
              </div>
            )}

            {liveSelectedTask.adminNotes && (
              <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200/80 text-xs text-amber-950 leading-relaxed">
                <div className="font-bold mb-1">ملاحظات المدير:</div>
                {liveSelectedTask.adminNotes}
              </div>
            )}

            {liveSelectedTask.status !== 'approved' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ملاحظاتك على المهمة
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="أضف ملاحظة تشغيلية للمدير..."
                      className="flex-1 px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={busyId === liveSelectedTask.id}
                      onClick={() =>
                        void handleAction(
                          () => staffAddTaskNote(liveSelectedTask, noteInput, profile),
                          'تم حفظ الملاحظة بنجاح.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold text-[#0B132B] hover:bg-[#F6F7F9] whitespace-nowrap"
                    >
                      <MessageSquarePlus className="w-4 h-4" />
                      إضافة ملاحظة
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E4E7EC]">
                  {liveSelectedTask.status === 'new' && (
                    <button
                      type="button"
                      disabled={busyId === liveSelectedTask.id}
                      onClick={() =>
                        void handleAction(
                          () => staffReceiveTask(liveSelectedTask, profile),
                          'تم تسجيل استلام المهمة بنجاح.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                    >
                      <PackageCheck className="w-4 h-4" />
                      استلام المهمة
                    </button>
                  )}

                  {(liveSelectedTask.status === 'new' ||
                    liveSelectedTask.status === 'received' ||
                    liveSelectedTask.status === 'needs_revision') && (
                    <button
                      type="button"
                      disabled={busyId === liveSelectedTask.id}
                      onClick={() =>
                        void handleAction(
                          () => staffStartTask(liveSelectedTask, profile),
                          'تم تسجيل بدء التنفيذ.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
                    >
                      <Play className="w-4 h-4" />
                      بدء التنفيذ
                    </button>
                  )}

                  {liveSelectedTask.status !== 'awaiting_review' && (
                    <button
                      type="button"
                      disabled={busyId === liveSelectedTask.id}
                      onClick={() => {
                        setDeliveryNote(liveSelectedTask.assigneeNotes || '');
                        setDeliveryModalTask(liveSelectedTask);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#C5A059] text-[#0B132B] text-xs font-bold hover:bg-[#b58f48]"
                    >
                      <Send className="w-4 h-4" />
                      تم تسليم المواد
                    </button>
                  )}
                </div>
              </>
            )}

            {liveSelectedTask.status === 'approved' && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  تم اعتماد هذه المهمة من المدير بتاريخ ({formatDateTime(liveSelectedTask.approvedAtServer)}) وأصبحت
                  مؤهلة للصرف المالي.
                </span>
              </div>
            )}

            {liveSelectedTask.paidAmount > 0 && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 space-y-2">
                <div className="font-bold flex items-center gap-2 text-emerald-900 text-sm">
                  <Banknote className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {liveSelectedTask.paymentStatus === 'paid'
                      ? 'تم تسليمك المبلغ بالكامل'
                      : 'تم تسليمك دفعة من المبلغ'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  <span>
                    المبلغ المستلم:{' '}
                    <strong className="font-mono-tabular text-emerald-800">
                      {formatSAR(liveSelectedTask.paidAmount)}
                    </strong>
                  </span>
                  {liveSelectedTask.remainingAmount > 0 && (
                    <span>
                      المتبقي:{' '}
                      <strong className="font-mono-tabular text-[#9B7732]">
                        {formatSAR(liveSelectedTask.remainingAmount)}
                      </strong>
                    </span>
                  )}
                </div>
                {liveTaskDisbursements.length > 0 && (
                  <div className="pt-1.5 border-t border-emerald-200/80 space-y-1">
                    {liveTaskDisbursements.map((pay) => (
                      <div
                        key={pay.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900"
                      >
                        <span className="font-mono-tabular">
                          {pay.receiptNumber} · {pay.paymentMethod}
                          {pay.transferReference ? ` (${pay.transferReference})` : ''}
                        </span>
                        <span className="font-mono-tabular font-semibold">
                          {formatSAR(pay.amount)} · {formatDate(pay.paymentDate)} {pay.paymentTime}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DELIVERY CONFIRMATION MODAL (No file uploads - server Riyadh timestamp only) */}
      {deliveryModalTask && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDelivery}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <h3 className="text-base font-bold text-[#0B132B]">تأكيد تسليم المواد</h3>
              <button
                type="button"
                onClick={() => setDeliveryModalTask(null)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              سيقوم الخادم تلقائياً بتسجيل تاريخ ووقت التسليم الفعلي حسب توقيت السعودية المعتمد
              (Asia/Riyadh) وتحويل حالة المهمة إلى <strong className="text-[#0B132B]">بانتظار مراجعة المدير</strong>.
              لا يوجد رفع ملفات في النظام.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                ملاحظات التسليم (اختياري)
              </label>
              <textarea
                rows={3}
                value={deliveryNote}
                onChange={(e) => setDeliveryNote(e.target.value)}
                placeholder="مثال: تم تسليم كافة الصور المعالجة للهاردسك في الاستوديو..."
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeliveryModalTask(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busyId === deliveryModalTask.id}
                className="px-4 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246] disabled:opacity-50"
              >
                {busyId === deliveryModalTask.id ? 'جاري التسجيل...' : 'تأكيد تسليم المواد'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
