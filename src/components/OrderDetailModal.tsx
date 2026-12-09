import React, { useEffect, useState } from 'react';
import {
  X,
  UserPlus,
  CheckCircle2,
  RotateCcw,
  Save,
  PackageCheck,
  History,
  DollarSign,
} from 'lucide-react';
import {
  ClientDeliveryStatus,
  DeliveryRecord,
  ProductionTask,
  ROLE_LABELS,
  SystemSettings,
  UserAccount,
  WeddingOrder,
} from '../types/models';
import { formatSAR, getDeadlineState, getLocalRiyadhNow } from '../utils/riyadhTime';
import {
  adminApproveTaskDelivery,
  adminRequestTaskRevision,
  assignTaskToOrder,
  fetchOrderDeliveries,
  recordFinalClientDelivery,
  updateTaskCompensation,
  updateWeddingOrder,
} from '../services/artMomentService';
import {
  ClientDeliveryLabel,
  OrderStatusLabel,
  PaymentStatusLabel,
  TaskStatusLabel,
} from './StatusText';

interface OrderDetailModalProps {
  order: WeddingOrder;
  tasks: ProductionTask[];
  staff: UserAccount[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  actor: UserAccount;
  onClose: () => void;
}

export function OrderDetailModal({
  order,
  tasks,
  staff,
  settings,
  actor,
  onClose,
}: OrderDetailModalProps) {
  const orderTasks = tasks.filter((t) => t.orderId === order.id);
  const assignableStaff = staff.filter(
    (s) => (s.role === 'employee' || s.role === 'freelancer') && s.status === 'active'
  );
  const today = getLocalRiyadhNow().date;

  const [sectionTab, setSectionTab] = useState<'team' | 'edit' | 'delivery' | 'history'>('team');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Add Task Form
  const [taskType, setTaskType] = useState(settings.taskTypes[0] || 'التصوير الفوتوغرافي');
  const [assigneeId, setAssigneeId] = useState(assignableStaff[0]?.uid || '');
  const [taskDesc, setTaskDesc] = useState('');
  const [assignedDate, setAssignedDate] = useState(today);
  const [startDate, setStartDate] = useState(today);
  const [dueDate, setDueDate] = useState(order.agreedDeliveryDate || today);
  const [dueTime, setDueTime] = useState('16:00');
  const [agreedAmount, setAgreedAmount] = useState('500');
  const [taskAdminNotes, setTaskAdminNotes] = useState('');

  // Edit Order Form
  const [editCustomerName, setEditCustomerName] = useState(order.customerName);
  const [editCustomerPhone, setEditCustomerPhone] = useState(order.customerPhone);
  const [editGroomName, setEditGroomName] = useState(order.groomName);
  const [editBrideName, setEditBrideName] = useState(order.brideName || '');
  const [editLocation, setEditLocation] = useState(order.eventLocation);
  const [editPackageTotal, setEditPackageTotal] = useState(String(order.packageTotal));
  const [editClientPaid, setEditClientPaid] = useState(String(order.clientPaidAmount));
  const [editAgreedDate, setEditAgreedDate] = useState(order.agreedDeliveryDate);
  const [editAgreedTime, setEditAgreedTime] = useState(order.agreedDeliveryTime);
  const [editAdminNotes, setEditAdminNotes] = useState(order.adminNotes || '');

  // Final Client Delivery Form
  const [deliveryStatus, setDeliveryStatus] = useState<ClientDeliveryStatus>(
    order.clientDeliveryStatus
  );
  const [deliveryResponsible, setDeliveryResponsible] = useState(
    order.clientDeliveryResponsible || actor.fullName
  );
  const [deliveryNotes, setDeliveryNotes] = useState(order.clientDeliveryNotes || '');

  // Review modal inside order
  const [reviewTask, setReviewTask] = useState<ProductionTask | null>(null);
  const [reviewMode, setReviewMode] = useState<'approve' | 'revise'>('approve');
  const [reviewNotes, setReviewNotes] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newDueTime, setNewDueTime] = useState('');

  // Adjust compensation inline
  const [compEditTask, setCompEditTask] = useState<ProductionTask | null>(null);
  const [compEditAmount, setCompEditAmount] = useState('');

  // Deliveries log
  const [deliveriesHistory, setDeliveriesHistory] = useState<DeliveryRecord[]>([]);

  useEffect(() => {
    if (!assigneeId && assignableStaff.length > 0) {
      setAssigneeId(assignableStaff[0].uid);
    }
  }, [assignableStaff, assigneeId]);

  useEffect(() => {
    if (sectionTab === 'history') {
      void fetchOrderDeliveries(order.id).then(setDeliveriesHistory).catch(() => undefined);
    }
  }, [sectionTab, order.id]);

  const handleAssignTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const assignee = assignableStaff.find((s) => s.uid === assigneeId);
    if (!assignee) {
      setFeedback({ type: 'err', text: 'يرجى اختيار موظف أو متعاون نشط أولاً.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await assignTaskToOrder(
        {
          order,
          taskType,
          assignee,
          description: taskDesc,
          assignedDate,
          startDate,
          dueDate,
          dueTime,
          agreedAmount: Number(agreedAmount) || 0,
          adminNotes: taskAdminNotes,
        },
        actor
      );
      setTaskDesc('');
      setTaskAdminNotes('');
      setFeedback({
        type: 'ok',
        text: `تم إسناد مهمة "${taskType}" إلى ${assignee.fullName} بنجاح.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر إسناد المهمة.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOrderEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await updateWeddingOrder(
        order,
        {
          customerName: editCustomerName,
          customerPhone: editCustomerPhone,
          groomName: editGroomName,
          brideName: editBrideName,
          eventLocation: editLocation,
          packageTotal: Number(editPackageTotal) || 0,
          clientPaidAmount: Number(editClientPaid) || 0,
          agreedDeliveryDate: editAgreedDate,
          agreedDeliveryTime: editAgreedTime,
          adminNotes: editAdminNotes,
        },
        actor
      );
      setFeedback({ type: 'ok', text: 'تم تحديث بيانات الطلب بنجاح.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر التحديث.' });
    } finally {
      setBusy(false);
    }
  };

  const handleFinalDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await recordFinalClientDelivery(
        order,
        deliveryStatus,
        deliveryResponsible,
        deliveryNotes,
        actor
      );
      setFeedback({ type: 'ok', text: 'تم تحديث حالة التسليم النهائي للعميل بنجاح.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تحديث التسليم.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTask) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (reviewMode === 'approve') {
        await adminApproveTaskDelivery(reviewTask, reviewNotes, actor);
        setFeedback({ type: 'ok', text: `تم اعتماد مهمة "${reviewTask.taskType}" بنجاح.` });
      } else {
        await adminRequestTaskRevision(
          reviewTask,
          reviewNotes,
          newDueDate || reviewTask.dueDate,
          newDueTime || reviewTask.dueTime,
          actor
        );
        setFeedback({ type: 'ok', text: `تم إرجاع المهمة للتعديل مع تسجيل الملاحظة والموعد الجديد.` });
      }
      setReviewTask(null);
      setReviewNotes('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تنفيذ المراجعة.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveComp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compEditTask) return;
    setBusy(true);
    try {
      await updateTaskCompensation(compEditTask, Number(compEditAmount) || 0, actor);
      setCompEditTask(null);
      setFeedback({ type: 'ok', text: 'تم تحديث قيمة المستحق المالي للمهمة.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر التعديل.' });
    } finally {
      setBusy(false);
    }
  };

  const totalTeamCost = orderTasks.reduce((s, t) => s + (t.agreedAmount || 0), 0);
  const approvedCount = orderTasks.filter((t) => t.status === 'approved').length;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white border border-[#E4E7EC] rounded-xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-[#0B132B] text-white flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="font-mono-tabular text-lg font-bold text-[#DFC388]">
                {order.orderNumber}
              </span>
              <span className="text-sm font-semibold">{order.groomName}</span>
            </div>
            <div className="text-xs text-slate-300 mt-0.5">
              العميل: {order.customerName} · {order.customerPhone} · الباقة: {order.packageType}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Ribbon */}
        <div className="px-6 py-3 bg-[#F6F7F9] border-b border-[#E4E7EC] grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div>
            <span className="text-slate-500">الحالة:</span>
            <div className="mt-0.5">
              <OrderStatusLabel status={order.orderStatus} />
            </div>
          </div>
          <div>
            <span className="text-slate-500">قيمة الباقة:</span>
            <div className="font-mono-tabular font-bold text-[#0B132B] mt-0.5">
              {formatSAR(order.packageTotal)}
            </div>
          </div>
          <div>
            <span className="text-slate-500">المتبقي من العميل:</span>
            <div className="font-mono-tabular font-bold text-[#9B7732] mt-0.5">
              {formatSAR(order.clientRemainingAmount)}
            </div>
          </div>
          <div>
            <span className="text-slate-500">تكلفة فريق التنفيذ:</span>
            <div className="font-mono-tabular font-bold text-[#0B132B] mt-0.5">
              {formatSAR(totalTeamCost)}
            </div>
          </div>
          <div>
            <span className="text-slate-500">إنجاز المهام:</span>
            <div className="font-mono-tabular font-bold text-emerald-700 mt-0.5">
              {approvedCount} / {orderTasks.length} معتمدة
            </div>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="px-6 pt-3 border-b border-[#E4E7EC] flex flex-wrap gap-2">
          {[
            { id: 'team', label: 'فريق تنفيذ الطلب والمهام' },
            { id: 'delivery', label: 'التسليم النهائي للعميل' },
            { id: 'edit', label: 'تعديل بيانات الطلب' },
            { id: 'history', label: 'سجل التسليمات والاعتماد' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSectionTab(tab.id as typeof sectionTab)}
              className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors ${
                sectionTab === tab.id
                  ? 'border-[#C5A059] text-[#0B132B]'
                  : 'border-transparent text-slate-500 hover:text-[#0B132B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {feedback && (
            <div
              className={`p-3.5 rounded-lg border text-xs ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* TEAM & TASKS TAB */}
          {sectionTab === 'team' && (
            <div className="space-y-6">
              {/* Assigned Tasks List */}
              <div className="border border-[#E4E7EC] rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-[#F6F7F9] border-b border-[#E4E7EC] flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0B132B]">
                    المهام المسندة ({orderTasks.length})
                  </h3>
                </div>
                {orderTasks.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    لم يتم توزيع مهام على هذا الطلب بعد. استخدم النموذج أدناه لإضافة مهام الفريق.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E4E7EC]">
                    {orderTasks.map((t) => {
                      const isOverdue =
                        getDeadlineState(t.dueDate, t.dueTime, t.status === 'approved') ===
                        'overdue';
                      return (
                        <div
                          key={t.id}
                          className="p-4 flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm text-[#0B132B]">{t.taskType}</span>
                              <span className="text-xs text-slate-500">·</span>
                              <span className="text-xs font-semibold text-[#0B132B]">
                                {t.assigneeName} ({t.assigneeRole === 'employee' ? 'موظف' : 'متعاون'})
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 font-mono-tabular">
                              الموعد النهائي: {t.dueDate} {t.dueTime} · المستحق:{' '}
                              <span className="font-semibold text-[#0B132B]">
                                {formatSAR(t.agreedAmount)}
                              </span>{' '}
                              · <PaymentStatusLabel status={t.paymentStatus} />
                            </div>
                            {t.actualDeliveryDate && (
                              <div className="text-xs text-blue-700 font-mono-tabular">
                                وقت تسليم المواد الفعلي: {t.actualDeliveryDate} · {t.actualDeliveryTime}
                              </div>
                            )}
                            {t.assigneeNotes && (
                              <div className="text-xs text-slate-600">ملاحظة الموظف: {t.assigneeNotes}</div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <TaskStatusLabel status={t.status} overdue={isOverdue} />

                            <button
                              type="button"
                              onClick={() => {
                                setCompEditTask(t);
                                setCompEditAmount(String(t.agreedAmount));
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4E7EC] text-xs font-medium text-slate-700 hover:bg-[#F6F7F9]"
                            >
                              <DollarSign className="w-3.5 h-3.5" />
                              المستحق
                            </button>

                            {t.status === 'awaiting_review' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewTask(t);
                                    setReviewMode('approve');
                                    setReviewNotes('');
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  اعتماد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewTask(t);
                                    setReviewMode('revise');
                                    setReviewNotes('');
                                    setNewDueDate(t.dueDate);
                                    setNewDueTime(t.dueTime);
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  طلب تعديل
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Add Task Form */}
              <form
                onSubmit={handleAssignTask}
                className="border border-[#E4E7EC] rounded-xl p-5 space-y-4 bg-[#F6F7F9]/50"
              >
                <h4 className="text-sm font-bold text-[#0B132B] flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#9B7732]" />
                  إضافة مهمة جديدة لفريق تنفيذ الطلب
                </h4>

                {assignableStaff.length === 0 ? (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    لا يوجد موظفون أو متعاونون نشطون حالياً. قم بإضافة أعضاء الفريق من صفحة "فريق العمل" أولاً.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          نوع المهمة *
                        </label>
                        <select
                          value={taskType}
                          onChange={(e) => setTaskType(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                        >
                          {settings.taskTypes.map((tt) => (
                            <option key={tt} value={tt}>
                              {tt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          الموظف / المتعاون المسؤول *
                        </label>
                        <select
                          value={assigneeId}
                          onChange={(e) => setAssigneeId(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                        >
                          {assignableStaff.map((s) => (
                            <option key={s.uid} value={s.uid}>
                              {s.fullName} — {ROLE_LABELS[s.role]} ({s.specialty})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          المستحق المالي المتفق عليه (ر.س) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={agreedAmount}
                          onChange={(e) => setAgreedAmount(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white font-mono-tabular"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          تاريخ إسناد المهمة
                        </label>
                        <input
                          type="date"
                          required
                          value={assignedDate}
                          onChange={(e) => setAssignedDate(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white font-mono-tabular"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          موعد بدء العمل
                        </label>
                        <input
                          type="date"
                          required
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white font-mono-tabular"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            تاريخ التسليم
                          </label>
                          <input
                            type="date"
                            required
                            value={dueDate}
                            onChange={(e) => setDueDate(e.target.value)}
                            className="w-full px-2 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white font-mono-tabular"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            الوقت
                          </label>
                          <input
                            type="time"
                            required
                            value={dueTime}
                            onChange={(e) => setDueTime(e.target.value)}
                            className="w-full px-2 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white font-mono-tabular"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={taskDesc}
                        onChange={(e) => setTaskDesc(e.target.value)}
                        placeholder="وصف المهمة والتفاصيل الفنية..."
                        className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                      />
                      <input
                        type="text"
                        value={taskAdminNotes}
                        onChange={(e) => setTaskAdminNotes(e.target.value)}
                        placeholder="ملاحظات المدير للموظف (اختياري)..."
                        className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-5 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246] disabled:opacity-50"
                      >
                        {busy ? 'جاري الإسناد...' : 'إضافة وإسناد المهمة'}
                      </button>
                    </div>
                  </>
                )}
              </form>
            </div>
          )}

          {/* FINAL CLIENT DELIVERY TAB */}
          {sectionTab === 'delivery' && (
            <form onSubmit={handleFinalDelivery} className="space-y-4 max-w-2xl">
              <div className="p-4 rounded-xl bg-[#F6F7F9] border border-[#E4E7EC] text-xs space-y-2">
                <div className="font-bold text-[#0B132B]">حالة التسليم النهائي للعميل</div>
                <div className="flex flex-wrap items-center gap-4 text-slate-600">
                  <span>
                    المتفق عليه:{' '}
                    <strong className="font-mono-tabular text-[#0B132B]">
                      {order.agreedDeliveryDate} · {order.agreedDeliveryTime}
                    </strong>
                  </span>
                  <span>
                    الحالة الحالية: <ClientDeliveryLabel status={order.clientDeliveryStatus} />
                  </span>
                  {order.actualClientDeliveryDate && (
                    <span>
                      التسليم الفعلي:{' '}
                      <strong className="font-mono-tabular text-emerald-700">
                        {order.actualClientDeliveryDate} · {order.actualClientDeliveryTime}
                      </strong>
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    تحديث حالة التسليم
                  </label>
                  <select
                    value={deliveryStatus}
                    onChange={(e) => setDeliveryStatus(e.target.value as ClientDeliveryStatus)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                  >
                    <option value="not_delivered">لم يتم التسليم</option>
                    <option value="ready_for_delivery">جاهز للتسليم</option>
                    <option value="delivered">تم التسليم للعميل</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    اسم المسؤول عن التسليم
                  </label>
                  <input
                    type="text"
                    required
                    value={deliveryResponsible}
                    onChange={(e) => setDeliveryResponsible(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  ملاحظات التسليم النهائي
                </label>
                <textarea
                  rows={3}
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246] disabled:opacity-50"
              >
                <PackageCheck className="w-4 h-4 text-[#DFC388]" />
                {busy ? 'جاري التحديث...' : 'حفظ حالة التسليم للعميل'}
              </button>
            </form>
          )}

          {/* EDIT ORDER TAB */}
          {sectionTab === 'edit' && (
            <form onSubmit={handleSaveOrderEdits} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">اسم العميل</label>
                  <input
                    type="text"
                    required
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">جوال العميل</label>
                  <input
                    type="text"
                    required
                    value={editCustomerPhone}
                    onChange={(e) => setEditCustomerPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">اسم العريس</label>
                  <input
                    type="text"
                    required
                    value={editGroomName}
                    onChange={(e) => setEditGroomName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">اسم العروس</label>
                  <input
                    type="text"
                    value={editBrideName}
                    onChange={(e) => setEditBrideName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">موقع المناسبة</label>
                  <input
                    type="text"
                    required
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    قيمة الباقة (ر.س)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={editPackageTotal}
                    onChange={(e) => setEditPackageTotal(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    المبلغ المستلم من العميل (ر.س)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={editClientPaid}
                    onChange={(e) => setEditClientPaid(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ التسليم للعميل
                  </label>
                  <input
                    type="date"
                    required
                    value={editAgreedDate}
                    onChange={(e) => setEditAgreedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    وقت التسليم للعميل
                  </label>
                  <input
                    type="time"
                    required
                    value={editAgreedTime}
                    onChange={(e) => setEditAgreedTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات المدير</label>
                <textarea
                  rows={2}
                  value={editAdminNotes}
                  onChange={(e) => setEditAdminNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
              >
                <Save className="w-4 h-4" />
                حفظ التعديلات
              </button>
            </form>
          )}

          {/* DELIVERIES AUDIT HISTORY TAB */}
          {sectionTab === 'history' && (
            <div className="border border-[#E4E7EC] rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-[#F6F7F9] border-b border-[#E4E7EC] flex items-center gap-2 text-sm font-bold text-[#0B132B]">
                <History className="w-4 h-4" />
                سجل التسليمات والمراجعات للطلب
              </div>
              {deliveriesHistory.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  لا توجد حركات تسليم مسجلة لهذا الطلب بعد.
                </div>
              ) : (
                <div className="divide-y divide-[#E4E7EC]">
                  {deliveriesHistory.map((d) => (
                    <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="font-bold text-[#0B132B]">{d.taskType}</span> · {d.assigneeName} ·{' '}
                        <span className="font-semibold">
                          {d.action === 'submitted'
                            ? 'تسليم المواد'
                            : d.action === 'approved'
                              ? 'اعتماد المدير'
                              : 'طلب تعديل'}
                        </span>
                        {d.notes && <div className="text-slate-600 mt-1">{d.notes}</div>}
                      </div>
                      <div className="font-mono-tabular text-slate-500">{d.riyadhTimestamp}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline Review Modal */}
      {reviewTask && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReview}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h4 className="text-base font-bold text-[#0B132B]">
              {reviewMode === 'approve'
                ? `اعتماد تسليم: ${reviewTask.taskType}`
                : `طلب تعديل: ${reviewTask.taskType}`}
            </h4>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {reviewMode === 'approve' ? 'ملاحظات الاعتماد (اختياري)' : 'ملاحظات التعديل المطلوبة *'}
              </label>
              <textarea
                rows={3}
                required={reviewMode === 'revise'}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              />
            </div>
            {reviewMode === 'revise' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    موعد التسليم الجديد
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
                  reviewMode === 'approve' ? 'bg-emerald-700' : 'bg-red-700'
                }`}
              >
                {reviewMode === 'approve' ? 'تأكيد الاعتماد' : 'إرسال طلب التعديل'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Compensation Edit Modal */}
      {compEditTask && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveComp}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-sm w-full p-6 space-y-4"
          >
            <h4 className="text-base font-bold text-[#0B132B]">
              تعديل المستحق المالي: {compEditTask.assigneeName}
            </h4>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                القيمة المتفق عليها (ر.س)
              </label>
              <input
                type="number"
                min={compEditTask.paidAmount}
                step="0.01"
                required
                value={compEditAmount}
                onChange={(e) => setCompEditAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                المصروف حالياً: {formatSAR(compEditTask.paidAmount)}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompEditTask(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold"
              >
                حفظ المستحق
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
