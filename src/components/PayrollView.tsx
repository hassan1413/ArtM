import React, { useState } from 'react';
import { Wallet, RotateCcw, X, ReceiptText } from 'lucide-react';
import {
  PaymentTransaction,
  ProductionTask,
  SystemSettings,
  UserAccount,
} from '../types/models';
import { formatSAR } from '../utils/riyadhTime';
import { recordTaskPayment, reverseTaskPayment } from '../services/artMomentService';
import { PaymentStatusLabel, TaskStatusLabel } from './StatusText';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';

interface PayrollViewProps {
  mode: 'payroll' | 'payments_log';
  tasks: ProductionTask[];
  payments: PaymentTransaction[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  actor: UserAccount;
}

export function PayrollView({
  mode,
  tasks,
  payments,
  settings,
  actor,
}: PayrollViewProps) {
  const { formatDate } = useCalendarPreference();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [payModalTask, setPayModalTask] = useState<ProductionTask | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState(settings.paymentMethods[0] || 'تحويل بنكي');
  const [transferRef, setTransferRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const [reverseTarget, setReverseTarget] = useState<PaymentTransaction | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const totalAgreed = tasks.reduce((s, t) => s + (t.agreedAmount || 0), 0);
  const totalPaid = tasks.reduce((s, t) => s + (t.paidAmount || 0), 0);
  const totalRemaining = tasks.reduce((s, t) => s + (t.remainingAmount || 0), 0);

  const filteredTasks = tasks.filter((t) => {
    if (statusFilter === 'all') return true;
    return t.paymentStatus === statusFilter;
  });

  const handleDisburse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalTask) return;
    setBusy(true);
    setFeedback(null);
    try {
      const receipt = await recordTaskPayment(
        {
          task: payModalTask,
          amount: Number(payAmount) || 0,
          paymentMethod: payMethod,
          transferReference: transferRef,
          notes: payNotes,
        },
        actor
      );
      setFeedback({
        type: 'ok',
        text: `تم تسجيل عملية الصرف (${receipt}) وتحديث الرصيد المتبقي تلقائياً.`,
      });
      setPayModalTask(null);
      setTransferRef('');
      setPayNotes('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تسجيل الصرف.' });
    } finally {
      setBusy(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const revReceipt = await reverseTaskPayment(reverseTarget, reverseReason, actor);
      setFeedback({
        type: 'ok',
        text: `تم توثيق قيد التسوية والعكس المالي (${revReceipt}) مع الاحتفاظ بالسجل الأصلي.`,
      });
      setReverseTarget(null);
      setReverseReason('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تنفيذ العكس.' });
    } finally {
      setBusy(false);
    }
  };

  const reversedPaymentIds = new Set(
    payments.filter((p) => p.entryType === 'reversal' && p.relatedPaymentId).map((p) => p.relatedPaymentId)
  );

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="text-xs text-slate-500">إجمالي المستحقات المتفق عليها</div>
          <div className="text-2xl font-bold font-mono-tabular text-[#0B132B] mt-2">
            {formatSAR(totalAgreed)}
          </div>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="text-xs text-slate-500">إجمالي المبالغ المصروفة</div>
          <div className="text-2xl font-bold font-mono-tabular text-emerald-700 mt-2">
            {formatSAR(totalPaid)}
          </div>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="text-xs text-slate-500">إجمالي الأرصدة المتبقية</div>
          <div className="text-2xl font-bold font-mono-tabular text-[#9B7732] mt-2">
            {formatSAR(totalRemaining)}
          </div>
        </div>
      </div>

      {mode === 'payroll' ? (
        <>
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-2 flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'الكل' },
              { id: 'unpaid', label: 'لم يتم الصرف' },
              { id: 'partial', label: 'صرف جزئي' },
              { id: 'paid', label: 'تم الصرف بالكامل' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                  statusFilter === item.id
                    ? 'bg-[#0B132B] text-white'
                    : 'text-slate-600 hover:bg-[#F6F7F9]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">رقم الطلب</th>
                    <th className="py-3 px-4 font-semibold">الشخص / النوع</th>
                    <th className="py-3 px-4 font-semibold">المهمة</th>
                    <th className="py-3 px-4 font-semibold">اعتماد الإنجاز</th>
                    <th className="py-3 px-4 font-semibold">المستحق</th>
                    <th className="py-3 px-4 font-semibold">المصروف</th>
                    <th className="py-3 px-4 font-semibold">المتبقي</th>
                    <th className="py-3 px-4 font-semibold">حالة الصرف</th>
                    <th className="py-3 px-4 font-semibold">صرف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {filteredTasks.map((t) => {
                    const eligible = t.status === 'approved' && t.remainingAmount > 0;
                    return (
                      <tr key={t.id} className="hover:bg-[#F6F7F9]/60">
                        <td className="py-3 px-4 font-mono-tabular font-bold text-[#0B132B]">
                          {t.orderNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#0B132B]">{t.assigneeName}</div>
                          <div className="text-xs text-slate-500">
                            {t.assigneeRole === 'employee' ? 'موظف' : 'متعاون'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">{t.taskType}</td>
                        <td className="py-3 px-4">
                          <TaskStatusLabel status={t.status} />
                        </td>
                        <td className="py-3 px-4 font-mono-tabular">{formatSAR(t.agreedAmount)}</td>
                        <td className="py-3 px-4 font-mono-tabular text-emerald-700">
                          {formatSAR(t.paidAmount)}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular font-bold text-[#9B7732]">
                          {formatSAR(t.remainingAmount)}
                        </td>
                        <td className="py-3 px-4">
                          <PaymentStatusLabel status={t.paymentStatus} />
                        </td>
                        <td className="py-3 px-4">
                          {eligible ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPayModalTask(t);
                                setPayAmount(String(t.remainingAmount));
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246] whitespace-nowrap"
                            >
                              <Wallet className="w-3.5 h-3.5 text-[#DFC388]" />
                              تسجيل صرف
                            </button>
                          ) : t.remainingAmount === 0 ? (
                            <span className="text-xs text-emerald-700 font-semibold">مسدد</span>
                          ) : (
                            <span className="text-xs text-slate-400">بانتظار الاعتماد</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* PAYMENTS LOG TAB */
        <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E7EC] flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-[#9B7732]" />
            <h2 className="text-base font-bold text-[#0B132B]">
              سجل عمليات الصرف والتسويات المالية (غير قابل للحذف أو التعديل)
            </h2>
          </div>
          {payments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              لا توجد عمليات صرف مسجلة بعد.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">رقم العملية</th>
                    <th className="py-3 px-4 font-semibold">النوع</th>
                    <th className="py-3 px-4 font-semibold">رقم الطلب / المهمة</th>
                    <th className="py-3 px-4 font-semibold">المستفيد</th>
                    <th className="py-3 px-4 font-semibold">المبلغ</th>
                    <th className="py-3 px-4 font-semibold">تاريخ ووقت الصرف</th>
                    <th className="py-3 px-4 font-semibold">الطريقة / المرجع</th>
                    <th className="py-3 px-4 font-semibold">المعتمد</th>
                    <th className="py-3 px-4 font-semibold">تسوية مالية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {payments.map((p) => {
                    const alreadyReversed = reversedPaymentIds.has(p.id);
                    return (
                      <tr key={p.id}>
                        <td className="py-3 px-4 font-mono-tabular font-bold">{p.receiptNumber}</td>
                        <td className="py-3 px-4 text-xs">
                          <span
                            className={`font-semibold ${
                              p.entryType === 'reversal' ? 'text-red-700' : 'text-emerald-700'
                            }`}
                          >
                            {p.entryType === 'reversal' ? 'عكس / تسوية' : 'صرف مستحق'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span className="font-mono-tabular font-semibold">{p.orderNumber}</span> ·{' '}
                          {p.taskType}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">{p.recipientName}</td>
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
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div>{p.paymentMethod}</div>
                          {p.transferReference && (
                            <div className="font-mono-tabular text-[11px]">{p.transferReference}</div>
                          )}
                          {p.notes && <div className="text-[11px] text-slate-500">{p.notes}</div>}
                        </td>
                        <td className="py-3 px-4 text-xs">{p.approvedByName}</td>
                        <td className="py-3 px-4">
                          {p.entryType === 'disbursement' && !alreadyReversed ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReverseTarget(p);
                                setReverseReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              عكس مالي
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {alreadyReversed ? 'تمت التسوية' : 'قيد تسوية'}
                            </span>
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
      )}

      {/* Record Payment Modal */}
      {payModalTask && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleDisburse}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <h3 className="text-base font-bold text-[#0B132B]">تسجيل عملية صرف مستحقات</h3>
              <button
                type="button"
                onClick={() => setPayModalTask(null)}
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-lg bg-[#F6F7F9] text-xs space-y-1">
              <div>
                المستفيد: <strong>{payModalTask.assigneeName}</strong> · {payModalTask.orderNumber}
              </div>
              <div>
                الرصيد المتبقي للصرف:{' '}
                <strong className="font-mono-tabular text-[#9B7732]">
                  {formatSAR(payModalTask.remainingAmount)}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المبلغ المصروف (ر.س) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  max={payModalTask.remainingAmount}
                  step="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">طريقة الدفع</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
                  {settings.paymentMethods.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                مرجع التحويل (اختياري)
              </label>
              <input
                type="text"
                value={transferRef}
                onChange={(e) => setTransferRef(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات</label>
              <textarea
                rows={2}
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayModalTask(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
              >
                {busy ? 'جاري التسجيل...' : 'اعتماد وتسجيل الصرف'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reversal Modal */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleReverse}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-red-800">
              تسوية وعكس مالي موثق ({reverseTarget.receiptNumber})
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              لا يتم حذف أو تعديل السجلات المالية المعتمدة. سيُنشأ قيد عكسي بمبلغ{' '}
              <strong className="font-mono-tabular">-{formatSAR(reverseTarget.amount)}</strong>{' '}
              للمستفيد {reverseTarget.recipientName} ويُعاد فتح الرصيد في المهمة.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                سبب التسوية والعكس *
              </label>
              <textarea
                rows={3}
                required
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="مثال: تصحيح رقم الحساب البنكي / إلغاء حوالة مرتجعة..."
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold"
              >
                {busy ? 'جاري التوثيق...' : 'تأكيد العكس المالي'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
