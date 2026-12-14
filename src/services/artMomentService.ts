import {
  AccountStatus,
  ClientDeliveryStatus,
  DEFAULT_PACKAGE_TYPES,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_SPECIALTIES,
  DEFAULT_TASK_DELIVERY_RULES,
  DEFAULT_TASK_SEGMENTS,
  DEFAULT_TASK_TYPES,
  DeliveryRecord,
  DueDateMode,
  PaymentTransaction,
  ProductionTask,
  PurchaseCategory,
  PurchaseRecord,
  SystemSettings,
  UserAccount,
  UserRole,
  WeddingOrder,
} from '../types/models';
import { apiRequest, notifyStudioChanged } from '../utils/apiClient';
import { isValidUsername, normalizeUsername, sanitizeStr } from '../utils/cryptoHelpers';

export const DEFAULT_SETTINGS: Omit<SystemSettings, 'updatedAt'> = {
  studioName: 'ART MOMENT',
  specialties: DEFAULT_SPECIALTIES,
  taskTypes: DEFAULT_TASK_TYPES,
  packageTypes: DEFAULT_PACKAGE_TYPES,
  paymentMethods: DEFAULT_PAYMENT_METHODS,
  taskSegments: DEFAULT_TASK_SEGMENTS,
  taskDeliveryRules: DEFAULT_TASK_DELIVERY_RULES,
};

export async function updateSystemSettings(settings: Omit<SystemSettings, 'updatedAt'>): Promise<void> {
  await apiRequest<{ settings: SystemSettings }>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
  notifyStudioChanged();
}

// ------------------------------------------------------------
// Team Account CRUD (Admin)
// ------------------------------------------------------------
export interface CreateStaffInput {
  fullName: string;
  username: string;
  email?: string;
  phone: string;
  role: UserRole;
  specialty: string;
  password: string;
}

export async function createStaffMember(
  input: CreateStaffInput,
  _actor: UserAccount
): Promise<{ status: 'created_with_password'; message: string; user: UserAccount }> {
  const fullName = sanitizeStr(input.fullName, 120);
  const username = normalizeUsername(input.username);
  const phone = sanitizeStr(input.phone, 30);
  const rawSpecialty = sanitizeStr(input.specialty, 80);
  const specialty =
    rawSpecialty.length >= 2 ? rawSpecialty : input.role === 'admin' ? 'إدارة النظام' : '';
  const optionalEmail = sanitizeStr(input.email, 180).toLowerCase();

  if (fullName.length < 2) {
    throw new Error('يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
  }
  if (!isValidUsername(username)) {
    throw new Error(
      'يجب أن يتكون اسم المستخدم من أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 إلى 40 حرفاً بدون مسافات).'
    );
  }
  if (!input.password || input.password.length < 6) {
    throw new Error('يجب أن تتكون كلمة المرور من 6 أحرف أو أرقام على الأقل.');
  }
  if (phone.length < 5) {
    throw new Error('يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.');
  }
  if (optionalEmail && (!optionalEmail.includes('@') || optionalEmail.length < 5)) {
    throw new Error('صيغة البريد الإلكتروني الاختياري غير صحيحة.');
  }
  if (specialty.length < 2) {
    throw new Error('يرجى تحديد التخصص.');
  }

  const res = await apiRequest<{ user: UserAccount; message: string }>('/api/users', {
    method: 'POST',
    body: JSON.stringify({
      fullName,
      username,
      email: optionalEmail || undefined,
      phone,
      role: input.role,
      specialty,
      password: input.password,
    }),
  });

  notifyStudioChanged();
  return {
    status: 'created_with_password',
    message: res.message,
    user: res.user,
  };
}

export interface UpdateStaffInput {
  uid: string;
  fullName: string;
  username: string;
  email?: string;
  phone: string;
  role: UserRole;
  specialty: string;
  status: AccountStatus;
  newPassword?: string;
}

export async function updateStaffMember(input: UpdateStaffInput): Promise<UserAccount> {
  const fullName = sanitizeStr(input.fullName, 120);
  const username = normalizeUsername(input.username);
  const phone = sanitizeStr(input.phone, 30);
  const rawSpecialty = sanitizeStr(input.specialty, 80);
  const specialty =
    rawSpecialty.length >= 2 ? rawSpecialty : input.role === 'admin' ? 'إدارة النظام' : '';
  const optionalEmail = sanitizeStr(input.email, 180).toLowerCase();

  if (fullName.length < 2) {
    throw new Error('يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
  }
  if (!isValidUsername(username)) {
    throw new Error(
      'يجب أن يتكون اسم المستخدم من أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 إلى 40 حرفاً بدون مسافات).'
    );
  }
  if (phone.length < 5) {
    throw new Error('يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.');
  }
  if (input.newPassword && input.newPassword.length < 6) {
    throw new Error('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.');
  }
  if (optionalEmail && (!optionalEmail.includes('@') || optionalEmail.length < 5)) {
    throw new Error('صيغة البريد الإلكتروني غير صحيحة.');
  }
  if (specialty.length < 2) {
    throw new Error('يرجى تحديد التخصص.');
  }

  const res = await apiRequest<{ user: UserAccount }>(`/api/users/${encodeURIComponent(input.uid)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      fullName,
      username,
      email: optionalEmail || undefined,
      phone,
      role: input.role,
      specialty,
      status: input.status,
      newPassword: input.newPassword || undefined,
    }),
  });

  notifyStudioChanged();
  return res.user;
}

export async function toggleStaffStatus(
  targetUser: UserAccount,
  newStatus: AccountStatus,
  _actor: UserAccount
): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/users/${encodeURIComponent(targetUser.uid)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: newStatus }),
  });
  notifyStudioChanged();
}

export async function deleteStaffMember(uid: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/users/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
  });
  notifyStudioChanged();
}

// ------------------------------------------------------------
// Wedding Orders (Admin)
// ------------------------------------------------------------
export interface CreateOrderInput {
  customerName: string;
  customerPhone: string;
  groomName: string;
  coordinatorName?: string;
  coordinatorPhone?: string;
  brideName?: string;
  eventType: string;
  weddingDate: string;
  weddingTime: string;
  eventLocation: string;
  packageType: string;
  packageDescription?: string;
  packageTotal: number;
  clientPaidAmount: number;
  agreedDeliveryDate: string;
  agreedDeliveryTime: string;
  adminNotes?: string;
}

export async function createWeddingOrder(
  input: CreateOrderInput,
  _actor: UserAccount
): Promise<{ orderId: string; orderNumber: string }> {
  if (sanitizeStr(input.customerName, 120).length < 2) {
    throw new Error('يجب أن يتكون اسم العميل من حرفين على الأقل.');
  }
  if (sanitizeStr(input.customerPhone, 30).length < 5) {
    throw new Error('يرجى إدخال رقم جوال عميل صحيح (5 أرقام على الأقل).');
  }
  if (sanitizeStr(input.groomName, 120).length < 2) {
    throw new Error('يجب أن يتكون اسم العريس من حرفين على الأقل.');
  }
  if (sanitizeStr(input.eventLocation, 200).length < 2) {
    throw new Error('يرجى إدخال موقع المناسبة.');
  }

  const res = await apiRequest<{ orderId: string; orderNumber: string }>('/api/orders', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  notifyStudioChanged();
  return res;
}

export async function updateWeddingOrder(
  order: WeddingOrder,
  updates: Partial<CreateOrderInput>,
  _actor: UserAccount
): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/orders/${encodeURIComponent(order.id)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  notifyStudioChanged();
}

export async function deleteWeddingOrder(orderId: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/orders/${encodeURIComponent(orderId)}`, {
    method: 'DELETE',
  });
  notifyStudioChanged();
}

// ------------------------------------------------------------
// Task Assignment & Compensation (Admin)
// ------------------------------------------------------------
export interface AssignTaskInput {
  order: WeddingOrder;
  taskType: string;
  assignee: UserAccount;
  segments?: string[];
  description?: string;
  assignedDate: string;
  startDate: string;
  dueDate: string;
  dueTime: string;
  dueDateMode?: DueDateMode;
  agreedAmount: number;
  adminNotes?: string;
}

export async function assignTaskToOrder(
  input: AssignTaskInput,
  _actor: UserAccount
): Promise<string> {
  if (input.assignee.role === 'admin') {
    throw new Error('يجب إسناد المهمة إلى موظف أو متعاون.');
  }
  const res = await apiRequest<{ taskId: string }>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      orderId: input.order.id,
      assigneeId: input.assignee.uid,
      taskType: input.taskType,
      segments: input.segments || [],
      description: input.description,
      assignedDate: input.assignedDate,
      startDate: input.startDate,
      dueDate: input.dueDate,
      dueTime: input.dueTime,
      dueDateMode: input.dueDateMode || 'manual',
      agreedAmount: input.agreedAmount,
      adminNotes: input.adminNotes,
    }),
  });
  notifyStudioChanged();
  return res.taskId;
}

export interface UpdateTaskInput {
  taskType: string;
  assigneeId: string;
  segments: string[];
  description?: string;
  assignedDate: string;
  startDate: string;
  dueDate: string;
  dueTime: string;
  dueDateMode?: DueDateMode;
  agreedAmount: number;
  adminNotes?: string;
}

export async function updateProductionTask(
  taskId: string,
  input: UpdateTaskInput
): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  notifyStudioChanged();
}

export async function deleteProductionTask(taskId: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
  });
  notifyStudioChanged();
}

export async function updateTaskCompensation(
  task: ProductionTask,
  newAgreedAmount: number,
  _actor: UserAccount
): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(task.id)}/compensation`, {
    method: 'PATCH',
    body: JSON.stringify({ agreedAmount: newAgreedAmount }),
  });
  notifyStudioChanged();
}

// ------------------------------------------------------------
// Staff Operational Actions
// ------------------------------------------------------------
export async function staffReceiveTask(task: ProductionTask, _actor: UserAccount): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(task.id)}/receive`, {
    method: 'POST',
  });
  notifyStudioChanged();
}

export async function staffStartTask(task: ProductionTask, _actor: UserAccount): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(task.id)}/start`, {
    method: 'POST',
  });
  notifyStudioChanged();
}

export async function staffAddTaskNote(
  task: ProductionTask,
  note: string,
  _actor: UserAccount
): Promise<void> {
  const cleanNote = sanitizeStr(note, 2000);
  if (!cleanNote) {
    throw new Error('يرجى كتابة نص الملاحظة قبل الحفظ.');
  }
  await apiRequest<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(task.id)}/note`, {
    method: 'POST',
    body: JSON.stringify({ note: cleanNote }),
  });
  notifyStudioChanged();
}

export async function staffSubmitTaskDelivery(
  task: ProductionTask,
  notes: string,
  _actor: UserAccount
): Promise<{ date: string; time: string }> {
  const res = await apiRequest<{ date: string; time: string }>(
    `/api/tasks/${encodeURIComponent(task.id)}/deliver`,
    {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }
  );
  notifyStudioChanged();
  return res;
}

// ------------------------------------------------------------
// Admin Review & Approval Actions
// ------------------------------------------------------------
export async function adminApproveTaskDelivery(
  task: ProductionTask,
  adminNotes: string,
  _actor: UserAccount
): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(task.id)}/approve`, {
    method: 'POST',
    body: JSON.stringify({ adminNotes }),
  });
  notifyStudioChanged();
}

export async function adminRequestTaskRevision(
  task: ProductionTask,
  revisionNote: string,
  newDueDate: string,
  newDueTime: string,
  _actor: UserAccount
): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(task.id)}/revise`, {
    method: 'POST',
    body: JSON.stringify({ revisionNote, newDueDate, newDueTime }),
  });
  notifyStudioChanged();
}

// ------------------------------------------------------------
// Financial Disbursements & Reversals
// ------------------------------------------------------------
export interface RecordPaymentInput {
  task: ProductionTask;
  amount: number;
  paymentMethod: string;
  transferReference?: string;
  notes?: string;
}

export async function recordTaskPayment(
  input: RecordPaymentInput,
  _actor: UserAccount
): Promise<string> {
  const res = await apiRequest<{ receiptNumber: string }>('/api/payments', {
    method: 'POST',
    body: JSON.stringify({
      taskId: input.task.id,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      transferReference: input.transferReference,
      notes: input.notes,
    }),
  });
  notifyStudioChanged();
  return res.receiptNumber;
}

export interface DeliverTaskAmountInput {
  task: ProductionTask;
  amount: number;
  paymentMethod: string;
  transferReference?: string;
  notes?: string;
  approvalNotes?: string;
}

export async function markTaskAmountDelivered(
  input: DeliverTaskAmountInput,
  actor: UserAccount
): Promise<string> {
  if (input.task.status !== 'approved') {
    await adminApproveTaskDelivery(input.task, input.approvalNotes || '', actor);
  }
  return recordTaskPayment(
    {
      task: input.task,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      transferReference: input.transferReference,
      notes: input.notes,
    },
    actor
  );
}

export async function reverseTaskPayment(
  originalPayment: PaymentTransaction,
  reason: string,
  _actor: UserAccount
): Promise<string> {
  const res = await apiRequest<{ receiptNumber: string }>(
    `/api/payments/${encodeURIComponent(originalPayment.id)}/reverse`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
  notifyStudioChanged();
  return res.receiptNumber;
}

// ------------------------------------------------------------
// Final Client Delivery
// ------------------------------------------------------------
export async function recordFinalClientDelivery(
  order: WeddingOrder,
  status: ClientDeliveryStatus,
  responsibleName: string,
  notes: string,
  _actor: UserAccount
): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/orders/${encodeURIComponent(order.id)}/delivery`, {
    method: 'POST',
    body: JSON.stringify({ status, responsibleName, notes }),
  });
  notifyStudioChanged();
}

export async function fetchOrderDeliveries(orderId: string): Promise<DeliveryRecord[]> {
  const res = await apiRequest<{ deliveries: DeliveryRecord[] }>(
    `/api/orders/${encodeURIComponent(orderId)}/deliveries`,
    { method: 'GET' }
  );
  return res.deliveries || [];
}

// ------------------------------------------------------------
// Admin Purchases (Services & General)
// ------------------------------------------------------------
export interface SavePurchaseInput {
  category: PurchaseCategory;
  title: string;
  vendorName?: string;
  orderId?: string | null;
  amount: number;
  purchaseDate: string;
  paymentMethod: string;
  invoiceReference?: string;
  notes?: string;
}

export async function createPurchase(input: SavePurchaseInput): Promise<PurchaseRecord> {
  if (sanitizeStr(input.title, 180).length < 2) {
    throw new Error('يرجى إدخال اسم البند أو المشتريات (حرفان على الأقل).');
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('يجب أن يكون مبلغ الشراء أكبر من صفر.');
  }
  const res = await apiRequest<{ purchase: PurchaseRecord }>('/api/purchases', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  notifyStudioChanged();
  return res.purchase;
}

export async function updatePurchase(
  purchaseId: string,
  input: SavePurchaseInput
): Promise<PurchaseRecord> {
  if (sanitizeStr(input.title, 180).length < 2) {
    throw new Error('يرجى إدخال اسم البند أو المشتريات (حرفان على الأقل).');
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('يجب أن يكون مبلغ الشراء أكبر من صفر.');
  }
  const res = await apiRequest<{ purchase: PurchaseRecord }>(
    `/api/purchases/${encodeURIComponent(purchaseId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    }
  );
  notifyStudioChanged();
  return res.purchase;
}

export async function deletePurchase(purchaseId: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/purchases/${encodeURIComponent(purchaseId)}`, {
    method: 'DELETE',
  });
  notifyStudioChanged();
}
