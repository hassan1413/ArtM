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
  Pencil,
  Trash2,
  AlertTriangle,
  FileText,
  Plus,
  Banknote,
} from 'lucide-react';
import {
  ClientDeliveryStatus,
  DEFAULT_TASK_SEGMENTS,
  DELIVERY_REFERENCE_LABELS,
  DeliveryRecord,
  DueDateMode,
  ProductionTask,
  ROLE_LABELS,
  SystemSettings,
  UserAccount,
  WeddingOrder,
} from '../types/models';
import {
  calculateAutoDueDateTime,
  formatSAR,
  getDeadlineState,
  getLocalRiyadhNow,
} from '../utils/riyadhTime';
import {
  adminApproveTaskDelivery,
  adminRequestTaskRevision,
  assignTaskToOrder,
  deleteProductionTask,
  deleteWeddingOrder,
  fetchOrderDeliveries,
  markTaskAmountDelivered,
  recordFinalClientDelivery,
  updateProductionTask,
  updateTaskCompensation,
  updateWeddingOrder,
} from '../services/artMomentService';
import {
  ClientDeliveryLabel,
  OrderStatusLabel,
  PaymentStatusLabel,
  TaskStatusLabel,
} from './StatusText';
import { ElectronicInvoiceView } from './ElectronicInvoiceView';
import { OrderModalInitialTab } from './OrdersListView';
import { DateConversionHint, useCalendarPreference } from '../context/CalendarPreferenceContext';

interface OrderDetailModalProps {
  order: WeddingOrder;
  tasks: ProductionTask[];
  staff: UserAccount[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  actor: UserAccount;
  initialTab?: OrderModalInitialTab;
  justCreated?: boolean;
  onClose: () => void;
}

export function OrderDetailModal({
  order,
  tasks,
  staff,
  settings,
  actor,
  initialTab = 'team',
  justCreated = false,
  onClose,
}: OrderDetailModalProps) {
  const { formatDate, formatDateTime } = useCalendarPreference();
  const orderTasks = tasks.filter((t) => t.orderId === order.id);
  const assignableStaff = staff.filter(
    (s) => (s.role === 'employee' || s.role === 'freelancer') && s.status === 'active'
  );
  const today = getLocalRiyadhNow().date;
  const availableSegments =
    settings.taskSegments && settings.taskSegments.length > 0
      ? settings.taskSegments
      : DEFAULT_TASK_SEGMENTS;

  const [sectionTab, setSectionTab] = useState<OrderModalInitialTab>(initialTab);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Add Task Form
  const initialTaskType = settings.taskTypes[0] || 'التصوير الفوتوغرافي';
  const initialAutoDeadline = calculateAutoDueDateTime({
    taskType: initialTaskType,
    rules: settings.taskDeliveryRules,
    weddingDate: order.weddingDate,
    startDate: today,
    assignedDate: today,
    fallbackDate: order.agreedDeliveryDate || today,
  });
  const [taskType, setTaskType] = useState(initialTaskType);
  const [assigneeId, setAssigneeId] = useState(assignableStaff[0]?.uid || '');
  const [selectedSegments, setSelectedSegments] = useState<string[]>([]);
  const [customSegmentInput, setCustomSegmentInput] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [assignedDate, setAssignedDate] = useState(today);
  const [startDate, setStartDate] = useState(today);
  const [dueDateMode, setDueDateMode] = useState<DueDateMode>('auto');
  const [dueDate, setDueDate] = useState(initialAutoDeadline.dueDate);
  const [dueTime, setDueTime] = useState(initialAutoDeadline.dueTime);
  const [agreedAmount, setAgreedAmount] = useState('500');
  const [taskAdminNotes, setTaskAdminNotes] = useState('');

  // Edit Task Modal
  const [editTask, setEditTask] = useState<ProductionTask | null>(null);
  const [editTaskType, setEditTaskType] = useState('');
  const [editTaskAssigneeId, setEditTaskAssigneeId] = useState('');
  const [editTaskSegments, setEditTaskSegments] = useState<string[]>([]);
  const [editCustomSegment, setEditCustomSegment] = useState('');
  const [editTaskDesc, setEditTaskDesc] = useState('');
  const [editTaskAssignedDate, setEditTaskAssignedDate] = useState('');
  const [editTaskStartDate, setEditTaskStartDate] = useState('');
  const [editTaskDueDateMode, setEditTaskDueDateMode] = useState<DueDateMode>('manual');
  const [editTaskDueDate, setEditTaskDueDate] = useState('');
  const [editTaskDueTime, setEditTaskDueTime] = useState('');
  const [editTaskAgreedAmount, setEditTaskAgreedAmount] = useState('0');
  const [editTaskAdminNotes, setEditTaskAdminNotes] = useState('');

  // Delete Task Confirmation Modal
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<ProductionTask | null>(null);

  // Delete Order Confirmation Modal
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState(false);

  // Edit Order Form
  const [editCustomerName, setEditCustomerName] = useState(order.customerName);
  const [editCustomerPhone, setEditCustomerPhone] = useState(order.customerPhone);
  const [editGroomName, setEditGroomName] = useState(order.groomName);
  const [editCoordinatorName, setEditCoordinatorName] = useState(
    order.coordinatorName || order.brideName || ''
  );
  const [editCoordinatorPhone, setEditCoordinatorPhone] = useState(order.coordinatorPhone || '');
  const [editEventType, setEditEventType] = useState(order.eventType);
  const [editWeddingDate, setEditWeddingDate] = useState(order.weddingDate);
  const [editWeddingTime, setEditWeddingTime] = useState(order.weddingTime);
  const [editLocation, setEditLocation] = useState(order.eventLocation);
  const [editPackageType, setEditPackageType] = useState(order.packageType);
  const [editPackageDescription, setEditPackageDescription] = useState(
    order.packageDescription || ''
  );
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

  // Direct Payout Modal
  const [payoutTask, setPayoutTask] = useState<ProductionTask | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState(settings.paymentMethods[0] || 'تحويل بنكي');
  const [payoutRef, setPayoutRef] = useState('');
  const [payoutNotes, setPayoutNotes] = useState('');

  // Deliveries log
  const [deliveriesHistory, setDeliveriesHistory] = useState<DeliveryRecord[]>([]);

  useEffect(() => {
    setSectionTab(initialTab);
  }, [initialTab, order.id]);

  useEffect(() => {
    setEditCustomerName(order.customerName);
    setEditCustomerPhone(order.customerPhone);
    setEditGroomName(order.groomName);
    setEditCoordinatorName(order.coordinatorName || order.brideName || '');
    setEditCoordinatorPhone(order.coordinatorPhone || '');
    setEditEventType(order.eventType);
    setEditWeddingDate(order.weddingDate);
    setEditWeddingTime(order.weddingTime);
    setEditLocation(order.eventLocation);
    setEditPackageType(order.packageType);
    setEditPackageDescription(order.packageDescription || '');
    setEditPackageTotal(String(order.packageTotal));
    setEditClientPaid(String(order.clientPaidAmount));
    setEditAgreedDate(order.agreedDeliveryDate);
    setEditAgreedTime(order.agreedDeliveryTime);
    setEditAdminNotes(order.adminNotes || '');
  }, [order]);

  useEffect(() => {
    if (!assigneeId && assignableStaff.length > 0) {
      setAssigneeId(assignableStaff[0].uid);
    }
  }, [assignableStaff, assigneeId]);

  useEffect(() => {
    if (dueDateMode !== 'auto') return;
    const calc = calculateAutoDueDateTime({
      taskType,
      rules: settings.taskDeliveryRules,
      weddingDate: order.weddingDate,
      startDate,
      assignedDate,
      fallbackDate: order.agreedDeliveryDate || today,
    });
    setDueDate(calc.dueDate);
    setDueTime(calc.dueTime);
  }, [
    dueDateMode,
    taskType,
    settings.taskDeliveryRules,
    order.weddingDate,
    order.agreedDeliveryDate,
    startDate,
    assignedDate,
    today,
  ]);

  useEffect(() => {
    if (!editTask || editTaskDueDateMode !== 'auto') return;
    const calc = calculateAutoDueDateTime({
      taskType: editTaskType,
      rules: settings.taskDeliveryRules,
      weddingDate: order.weddingDate,
      startDate: editTaskStartDate,
      assignedDate: editTaskAssignedDate,
      fallbackDate: order.agreedDeliveryDate || today,
    });
    setEditTaskDueDate(calc.dueDate);
    setEditTaskDueTime(calc.dueTime);
  }, [
    editTask,
    editTaskDueDateMode,
    editTaskType,
    settings.taskDeliveryRules,
    order.weddingDate,
    order.agreedDeliveryDate,
    editTaskStartDate,
    editTaskAssignedDate,
    today,
  ]);

  useEffect(() => {
    if (sectionTab === 'history') {
      void fetchOrderDeliveries(order.id).then(setDeliveriesHistory).catch(() => undefined);
    }
  }, [sectionTab, order.id]);

  const toggleSegment = (seg: string) => {
    setSelectedSegments((prev) =>
      prev.includes(seg) ? prev.filter((item) => item !== seg) : [...prev, seg]
    );
  };

  const toggleEditSegment = (seg: string) => {
    setEditTaskSegments((prev) =>
      prev.includes(seg) ? prev.filter((item) => item !== seg) : [...prev, seg]
    );
  };

  const addCustomSegment = () => {
    const clean = customSegmentInput.trim();
    if (!clean) return;
    if (!selectedSegments.includes(clean)) {
      setSelectedSegments((prev) => [...prev, clean]);
    }
    setCustomSegmentInput('');
  };

  const addEditCustomSegment = () => {
    const clean = editCustomSegment.trim();
    if (!clean) return;
    if (!editTaskSegments.includes(clean)) {
      setEditTaskSegments((prev) => [...prev, clean]);
    }
    setEditCustomSegment('');
  };

  const openEditTaskModal = (t: ProductionTask) => {
    setEditTask(t);
    setEditTaskType(t.taskType);
    setEditTaskAssigneeId(t.assigneeId);
    setEditTaskSegments(t.segments ? [...t.segments] : []);
    setEditCustomSegment('');
    setEditTaskDesc(t.description || '');
    setEditTaskAssignedDate(t.assignedDate);
    setEditTaskStartDate(t.startDate);
    setEditTaskDueDateMode(t.dueDateMode === 'auto' ? 'auto' : 'manual');
    setEditTaskDueDate(t.dueDate);
    setEditTaskDueTime(t.dueTime);
    setEditTaskAgreedAmount(String(t.agreedAmount));
    setEditTaskAdminNotes(t.adminNotes || '');
  };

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
          segments: selectedSegments,
          description: taskDesc,
          assignedDate,
          startDate,
          dueDate,
          dueTime,
          dueDateMode,
          agreedAmount: Number(agreedAmount) || 0,
          adminNotes: taskAdminNotes,
        },
        actor
      );
      setTaskDesc('');
      setTaskAdminNotes('');
      setSelectedSegments([]);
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

  const handleSaveTaskEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTask) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateProductionTask(editTask.id, {
        taskType: editTaskType,
        assigneeId: editTaskAssigneeId,
        segments: editTaskSegments,
        description: editTaskDesc,
        assignedDate: editTaskAssignedDate,
        startDate: editTaskStartDate,
        dueDate: editTaskDueDate,
        dueTime: editTaskDueTime,
        dueDateMode: editTaskDueDateMode,
        agreedAmount: Number(editTaskAgreedAmount) || 0,
        adminNotes: editTaskAdminNotes,
      });
      setEditTask(null);
      setFeedback({ type: 'ok', text: `تم تعديل بيانات المهمة بنجاح.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تعديل المهمة.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteTask = async () => {
    if (!deleteTaskTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deleteProductionTask(deleteTaskTarget.id);
      setFeedback({
        type: 'ok',
        text: `تم حذف مهمة "${deleteTaskTarget.taskType}" (${deleteTaskTarget.assigneeName}) بنجاح.`,
      });
      setDeleteTaskTarget(null);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حذف المهمة.' });
      setDeleteTaskTarget(null);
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
          coordinatorName: editCoordinatorName,
          coordinatorPhone: editCoordinatorPhone,
          eventType: editEventType,
          weddingDate: editWeddingDate,
          weddingTime: editWeddingTime,
          eventLocation: editLocation,
          packageType: editPackageType,
          packageDescription: editPackageDescription,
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

  const handleConfirmDeleteOrder = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await deleteWeddingOrder(order.id);
      setConfirmDeleteOrder(false);
      onClose();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حذف الطلب.' });
      setConfirmDeleteOrder(false);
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

  const openPayoutModal = (task: ProductionTask) => {
    setPayoutTask(task);
    setPayoutAmount(String(task.remainingAmount));
    setPayoutMethod(settings.paymentMethods[0] || 'تحويل بنكي');
    setPayoutRef('');
    setPayoutNotes('');
  };

  const handleConfirmPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutTask) return;
    setBusy(true);
    setFeedback(null);
    try {
      const receipt = await markTaskAmountDelivered(
        {
          task: payoutTask,
          amount: Number(payoutAmount),
          paymentMethod: payoutMethod,
          transferReference: payoutRef,
          notes: payoutNotes,
        },
        actor
      );
      setFeedback({
        type: 'ok',
        text: `تم تسجيل تسليم المبلغ (${formatSAR(Number(payoutAmount))}) إلى ${payoutTask.assigneeName} · إيصال ${receipt}.`,
      });
      setPayoutTask(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تسجيل تسليم المبلغ.',
      });
    } finally {
      setBusy(false);
    }
  };

  const totalTeamCost = orderTasks.reduce((s, t) => s + (t.agreedAmount || 0), 0);
  const approvedCount = orderTasks.filter((t) => t.status === 'approved').length;
  const coordinatorLabel = order.coordinatorName || order.brideName;

  const allSegmentOptionsForAdd = Array.from(
    new Set([...availableSegments, ...selectedSegments])
  );
  const allSegmentOptionsForEdit = Array.from(
    new Set([...availableSegments, ...editTaskSegments])
  );
  const addAutoRuleInfo = calculateAutoDueDateTime({
    taskType,
    rules: settings.taskDeliveryRules,
    weddingDate: order.weddingDate,
    startDate,
    assignedDate,
    fallbackDate: order.agreedDeliveryDate || today,
  });
  const editAutoRuleInfo = editTask
    ? calculateAutoDueDateTime({
        taskType: editTaskType,
        rules: settings.taskDeliveryRules,
        weddingDate: order.weddingDate,
        startDate: editTaskStartDate,
        assignedDate: editTaskAssignedDate,
        fallbackDate: order.agreedDeliveryDate || today,
      })
    : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-6 invoice-modal-backdrop">
      <div className="bg-white border border-[#E4E7EC] rounded-xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden invoice-modal-card">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-[#0B132B] text-white flex items-center justify-between gap-4 no-print">
          <div>
            <div className="flex items-center gap-3">
              <span className="font-mono-tabular text-lg font-bold text-[#DFC388]">
                {order.orderNumber}
              </span>
              <span className="text-sm font-semibold">{order.groomName}</span>
            </div>
            <div className="text-xs text-slate-300 mt-0.5 flex flex-wrap gap-x-2">
              <span>
                العميل: {order.customerName} · {order.customerPhone}
              </span>
              {coordinatorLabel && (
                <span>
                  · المنسق: {coordinatorLabel}
                  {order.coordinatorPhone ? ` (${order.coordinatorPhone})` : ''}
                </span>
              )}
              <span>· الباقة: {order.packageType}</span>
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
        <div className="px-6 py-3 bg-[#F6F7F9] border-b border-[#E4E7EC] grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs no-print">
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
        <div className="px-6 pt-3 border-b border-[#E4E7EC] flex flex-wrap gap-2 no-print">
          {[
            { id: 'team', label: 'فريق تنفيذ الطلب والمهام' },
            { id: 'invoice', label: 'الفاتورة الإلكترونية' },
            { id: 'delivery', label: 'التسليم النهائي للعميل' },
            { id: 'edit', label: 'تعديل وحذف الطلب' },
            { id: 'history', label: 'سجل التسليمات والاعتماد' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSectionTab(tab.id as OrderModalInitialTab)}
              className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                sectionTab === tab.id
                  ? 'border-[#C5A059] text-[#0B132B]'
                  : 'border-transparent text-slate-500 hover:text-[#0B132B]'
              }`}
            >
              {tab.id === 'invoice' && <FileText className="w-3.5 h-3.5 text-[#9B7732]" />}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {feedback && (
            <div
              className={`no-print p-3.5 rounded-lg border text-xs ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* ELECTRONIC INVOICE TAB */}
          {sectionTab === 'invoice' && (
            <ElectronicInvoiceView
              order={order}
              studioName={settings.studioName}
              justCreated={justCreated}
              onGoToAssignTasks={() => setSectionTab('team')}
            />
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
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm text-[#0B132B]">{t.taskType}</span>
                              <span className="text-xs text-slate-500">·</span>
                              <span className="text-xs font-semibold text-[#0B132B]">
                                {t.assigneeName} ({t.assigneeRole === 'employee' ? 'موظف' : 'متعاون'})
                              </span>
                            </div>
                            {t.segments && t.segments.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] text-slate-500">الفقرات:</span>
                                {t.segments.map((seg) => (
                                  <span
                                    key={seg}
                                    className="px-2 py-0.5 rounded-md bg-[#0B132B]/5 border border-[#C5A059]/40 text-[11px] font-semibold text-[#0B132B]"
                                  >
                                    {seg}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="text-xs text-slate-500 font-mono-tabular">
                              الموعد النهائي ({t.dueDateMode === 'auto' ? 'تلقائي' : 'يدوي'}): {formatDate(t.dueDate)}{' '}
                              {t.dueTime} · المستحق:{' '}
                              <span className="font-semibold text-[#0B132B]">
                                {formatSAR(t.agreedAmount)}
                              </span>{' '}
                              · <PaymentStatusLabel status={t.paymentStatus} />
                            </div>
                            {t.actualDeliveryDate && (
                              <div className="text-xs text-blue-700 font-mono-tabular">
                                وقت تسليم المواد الفعلي: {formatDate(t.actualDeliveryDate)} · {t.actualDeliveryTime}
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
                              onClick={() => openEditTaskModal(t)}
                              title="تعديل المهمة"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4E7EC] text-xs font-medium text-slate-700 hover:bg-[#F6F7F9]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              تعديل
                            </button>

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

                            <button
                              type="button"
                              onClick={() => setDeleteTaskTarget(t)}
                              title="حذف المهمة"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              حذف
                            </button>

                            {(t.status === 'awaiting_review' || t.status === 'approved') &&
                              t.remainingAmount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openPayoutModal(t)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B132B] text-[#DFC388] text-xs font-semibold hover:bg-[#162246]"
                                >
                                  <Banknote className="w-3.5 h-3.5" />
                                  تم تسليم المبلغ
                                </button>
                              )}

                            {t.status === 'approved' &&
                              t.paymentStatus === 'paid' &&
                              t.agreedAmount > 0 && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  تم تسليم المبلغ
                                </span>
                              )}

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
                    </div>

                    {/* Delivery Timing Mode: Auto vs Manual */}
                    <div className="p-3.5 rounded-lg border border-[#E4E7EC] bg-white space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-bold text-[#0B132B]">
                          تحديد وقت تسليم المواد ({taskType})
                        </label>
                        <div className="inline-flex rounded-lg border border-[#E4E7EC] bg-[#F6F7F9] p-0.5">
                          <button
                            type="button"
                            onClick={() => setDueDateMode('auto')}
                            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                              dueDateMode === 'auto'
                                ? 'bg-[#0B132B] text-[#DFC388]'
                                : 'text-slate-600 hover:text-[#0B132B]'
                            }`}
                          >
                            تلقائي (حسب نوع التغطية)
                          </button>
                          <button
                            type="button"
                            onClick={() => setDueDateMode('manual')}
                            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                              dueDateMode === 'manual'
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
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            تاريخ تسليم المواد *
                          </label>
                          <input
                            type="date"
                            required
                            readOnly={dueDateMode === 'auto'}
                            value={dueDate}
                            onChange={(e) => setDueDate(e.target.value)}
                            className={`w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular ${
                              dueDateMode === 'auto' ? 'bg-[#F6F7F9] text-[#0B132B] cursor-not-allowed' : 'bg-white'
                            }`}
                          />
                          <DateConversionHint date={dueDate} />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            وقت تسليم المواد *
                          </label>
                          <input
                            type="time"
                            required
                            readOnly={dueDateMode === 'auto'}
                            value={dueTime}
                            onChange={(e) => setDueTime(e.target.value)}
                            className={`w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular ${
                              dueDateMode === 'auto' ? 'bg-[#F6F7F9] text-[#0B132B] cursor-not-allowed' : 'bg-white'
                            }`}
                          />
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-500">
                        {dueDateMode === 'auto' ? (
                          <>
                            يُحتسب تلقائياً بعد{' '}
                            <strong className="text-[#0B132B]">{addAutoRuleInfo.rule.daysOffset} يوم</strong>{' '}
                            من{' '}
                            <strong className="text-[#0B132B]">
                              {DELIVERY_REFERENCE_LABELS[addAutoRuleInfo.rule.referenceBase]}
                            </strong>{' '}
                            (<span className="font-mono-tabular">{formatDate(addAutoRuleInfo.baseDateUsed)}</span>) — يمكن
                            تعديل هذه القاعدة من إعدادات المدير.
                          </>
                        ) : (
                          'الوضع اليدوي مفعّل: يمكنك تحديد أي تاريخ ووقت مخصص لتسليم المواد لهذه المهمة.'
                        )}
                      </p>
                    </div>

                    {/* Multi-select Segments */}
                    <div className="p-3.5 rounded-lg border border-[#E4E7EC] bg-white space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-bold text-[#0B132B]">
                          تحديد الفقرات (اختيار متعدد)
                        </label>
                        <span className="text-[11px] text-slate-500">
                          المحدد: {selectedSegments.length} فقرة
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {allSegmentOptionsForAdd.map((seg) => {
                          const checked = selectedSegments.includes(seg);
                          return (
                            <label
                              key={seg}
                              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer select-none transition-colors ${
                                checked
                                  ? 'bg-[#0B132B] text-[#DFC388] border-[#0B132B]'
                                  : 'bg-[#F6F7F9] text-slate-700 border-[#E4E7EC] hover:border-[#C5A059]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSegment(seg)}
                                className="accent-[#C5A059] w-3.5 h-3.5"
                              />
                              <span>{seg}</span>
                            </label>
                          );
                        })}
                      </div>
                      <div className="flex gap-2 pt-1 max-w-xs">
                        <input
                          type="text"
                          value={customSegmentInput}
                          onChange={(e) => setCustomSegmentInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addCustomSegment();
                            }
                          }}
                          placeholder="إضافة فقرة إضافية لهذه المهمة..."
                          className="flex-1 px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={addCustomSegment}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4E7EC] text-xs font-semibold text-[#0B132B] hover:bg-[#F6F7F9]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          إضافة
                        </button>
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
                      {formatDate(order.agreedDeliveryDate)} · {order.agreedDeliveryTime}
                    </strong>
                  </span>
                  <span>
                    الحالة الحالية: <ClientDeliveryLabel status={order.clientDeliveryStatus} />
                  </span>
                  {order.actualClientDeliveryDate && (
                    <span>
                      التسليم الفعلي:{' '}
                      <strong className="font-mono-tabular text-emerald-700">
                        {formatDate(order.actualClientDeliveryDate)} · {order.actualClientDeliveryTime}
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

          {/* EDIT & DELETE ORDER TAB */}
          {sectionTab === 'edit' && (
            <form onSubmit={handleSaveOrderEdits} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">اسم العميل *</label>
                  <input
                    type="text"
                    required
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">جوال العميل *</label>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">اسم العريس *</label>
                  <input
                    type="text"
                    required
                    value={editGroomName}
                    onChange={(e) => setEditGroomName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">اسم المنسق</label>
                  <input
                    type="text"
                    value={editCoordinatorName}
                    onChange={(e) => setEditCoordinatorName(e.target.value)}
                    placeholder="اسم منسق الحفل"
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">رقم جوال المنسق</label>
                  <input
                    type="text"
                    value={editCoordinatorPhone}
                    onChange={(e) => setEditCoordinatorPhone(e.target.value)}
                    placeholder="05XXXXXXXX"
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">نوع المناسبة *</label>
                  <input
                    type="text"
                    required
                    value={editEventType}
                    onChange={(e) => setEditEventType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الزواج *</label>
                  <input
                    type="date"
                    required
                    value={editWeddingDate}
                    onChange={(e) => setEditWeddingDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                  />
                  <DateConversionHint date={editWeddingDate} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">وقت الزواج *</label>
                  <input
                    type="time"
                    required
                    value={editWeddingTime}
                    onChange={(e) => setEditWeddingTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">موقع المناسبة *</label>
                  <input
                    type="text"
                    required
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">نوع الباقة *</label>
                  <select
                    value={editPackageType}
                    onChange={(e) => setEditPackageType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                  >
                    {Array.from(new Set([...settings.packageTypes, editPackageType])).map((pkg) => (
                      <option key={pkg} value={pkg}>
                        {pkg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    قيمة الباقة (ر.س) *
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
                    المبلغ المستلم من العميل (ر.س) *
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
                    تاريخ التسليم للعميل *
                  </label>
                  <input
                    type="date"
                    required
                    value={editAgreedDate}
                    onChange={(e) => setEditAgreedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                  />
                  <DateConversionHint date={editAgreedDate} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    وقت التسليم للعميل *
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">وصف الباقة</label>
                  <textarea
                    rows={2}
                    value={editPackageDescription}
                    onChange={(e) => setEditPackageDescription(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  />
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
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4E7EC]">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
                >
                  <Save className="w-4 h-4 text-[#DFC388]" />
                  حفظ التعديلات
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDeleteOrder(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                  حذف الطلب نهائياً
                </button>
              </div>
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
                      <div className="font-mono-tabular text-slate-500">
                        {formatDateTime(d.riyadhTimestamp)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline Edit Task Modal */}
      {editTask && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleSaveTaskEdits}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <h4 className="text-base font-bold text-[#0B132B]">
                تعديل المهمة المسندة ({editTask.orderNumber})
              </h4>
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الموظف / المتعاون المسؤول *
                </label>
                <select
                  value={editTaskAssigneeId}
                  onChange={(e) => setEditTaskAssigneeId(e.target.value)}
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
                  value={editTaskAgreedAmount}
                  onChange={(e) => setEditTaskAgreedAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
                {editTask.paidAmount > 0 && (
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    المصروف فعلياً: {formatSAR(editTask.paidAmount)}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الإسناد</label>
                <input
                  type="date"
                  required
                  value={editTaskAssignedDate}
                  onChange={(e) => setEditTaskAssignedDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ البدء</label>
                <input
                  type="date"
                  required
                  value={editTaskStartDate}
                  onChange={(e) => setEditTaskStartDate(e.target.value)}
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
                    onClick={() => setEditTaskDueDateMode('auto')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                      editTaskDueDateMode === 'auto'
                        ? 'bg-[#0B132B] text-[#DFC388]'
                        : 'text-slate-600 hover:text-[#0B132B]'
                    }`}
                  >
                    تلقائي (حسب نوع التغطية)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditTaskDueDateMode('manual')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                      editTaskDueDateMode === 'manual'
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
                    readOnly={editTaskDueDateMode === 'auto'}
                    value={editTaskDueDate}
                    onChange={(e) => setEditTaskDueDate(e.target.value)}
                    className={`w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular ${
                      editTaskDueDateMode === 'auto' ? 'bg-slate-100 text-[#0B132B] cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                  <DateConversionHint date={editTaskDueDate} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">الوقت</label>
                  <input
                    type="time"
                    required
                    readOnly={editTaskDueDateMode === 'auto'}
                    value={editTaskDueTime}
                    onChange={(e) => setEditTaskDueTime(e.target.value)}
                    className={`w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular ${
                      editTaskDueDateMode === 'auto' ? 'bg-slate-100 text-[#0B132B] cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                </div>
              </div>
              {editTaskDueDateMode === 'auto' && editAutoRuleInfo && (
                <p className="text-[11px] text-slate-500">
                  تلقائي: +{editAutoRuleInfo.rule.daysOffset} يوم من{' '}
                  {DELIVERY_REFERENCE_LABELS[editAutoRuleInfo.rule.referenceBase]} (
                  <span className="font-mono-tabular">{formatDate(editAutoRuleInfo.baseDateUsed)}</span>).
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-lg border border-[#E4E7EC] bg-[#F6F7F9]/60 space-y-2.5">
              <label className="block text-xs font-bold text-[#0B132B]">
                تحديد الفقرات (اختيار متعدد)
              </label>
              <div className="flex flex-wrap gap-2">
                {allSegmentOptionsForEdit.map((seg) => {
                  const checked = editTaskSegments.includes(seg);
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
                  value={editCustomSegment}
                  onChange={(e) => setEditCustomSegment(e.target.value)}
                  placeholder="إضافة فقرة..."
                  className="flex-1 px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={addEditCustomSegment}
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
                  value={editTaskDesc}
                  onChange={(e) => setEditTaskDesc(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات المدير</label>
                <input
                  type="text"
                  value={editTaskAdminNotes}
                  onChange={(e) => setEditTaskAdminNotes(e.target.value)}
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
                {busy ? 'جاري الحفظ...' : 'حفظ تعديلات المهمة'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Delete Task Confirmation Modal */}
      {deleteTaskTarget && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-red-50 text-red-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-[#0B132B]">تأكيد حذف المهمة</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  هل تريد حذف مهمة <strong>{deleteTaskTarget.taskType}</strong> المسندة إلى{' '}
                  <strong>{deleteTaskTarget.assigneeName}</strong>؟ لا يمكن حذف المهام التي تم
                  صرف مبالغ مالية عليها.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteTaskTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDeleteTask}
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
              >
                {busy ? 'جاري الحذف...' : 'تأكيد حذف المهمة'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Delete Order Confirmation Modal */}
      {confirmDeleteOrder && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-red-50 text-red-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-[#0B132B]">
                  تأكيد حذف الطلب {order.orderNumber}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  سيتم حذف الطلب الخاص بالعريس <strong>{order.groomName}</strong> وكافة المهام
                  والتسليمات المرتبطة به نهائياً. (يُمنع الحذف إذا كانت هناك حركات صرف مالية
                  مسجلة على الطلب).
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteOrder(false)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDeleteOrder}
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
              >
                {busy ? 'جاري الحذف...' : 'تأكيد حذف الطلب'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Review Modal */}
      {reviewTask && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 no-print">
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
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 no-print">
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

      {/* Direct Payout Modal */}
      {payoutTask && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleConfirmPayout}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <h4 className="text-base font-bold text-[#0B132B] flex items-center gap-2">
                <Banknote className="w-4 h-4 text-[#9B7732]" />
                تأكيد: تم تسليم المبلغ
              </h4>
              <button
                type="button"
                onClick={() => setPayoutTask(null)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600 bg-[#F6F7F9] p-3 rounded-lg space-y-1">
              <div>
                الموظف / المتعاون: <strong className="text-[#0B132B]">{payoutTask.assigneeName}</strong>
              </div>
              <div>
                المهمة: <strong>{payoutTask.taskType}</strong>
              </div>
              <div>
                المبلغ المتبقي للصرف:{' '}
                <strong className="font-mono-tabular text-emerald-700">
                  {formatSAR(payoutTask.remainingAmount)}
                </strong>
              </div>
              {payoutTask.status === 'awaiting_review' && (
                <div className="pt-1 text-amber-800 font-medium">
                  ملاحظة: سيتم اعتماد تسليم المواد وتسجيل تسليم المبلغ للموظف في خطوة واحدة.
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المبلغ المسلّم (ر.س) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  max={payoutTask.remainingAmount}
                  step="0.01"
                  required
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">طريقة الدفع *</label>
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
                  {settings.paymentMethods.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                مرجع التحويل / الإيصال (اختياري)
              </label>
              <input
                type="text"
                value={payoutRef}
                onChange={(e) => setPayoutRef(e.target.value)}
                placeholder="مثال: رقم الحوالة"
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ملاحظات الصرف (اختياري)
              </label>
              <input
                type="text"
                value={payoutNotes}
                onChange={(e) => setPayoutNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPayoutTask(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B132B] text-[#DFC388] text-xs font-semibold hover:bg-[#162246] disabled:opacity-50"
              >
                <Banknote className="w-3.5 h-3.5" />
                {busy ? 'جاري التسجيل...' : 'تأكيد: تم تسليم المبلغ'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
