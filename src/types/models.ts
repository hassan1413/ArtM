export type UserRole = 'admin' | 'employee' | 'freelancer';
export type AccountStatus = 'active' | 'suspended';

export type TaskStatus =
  | 'new'
  | 'received'
  | 'in_progress'
  | 'awaiting_review'
  | 'needs_revision'
  | 'approved';

export type PaymentStatus = 'unpaid' | 'partial' | 'paid';
export type ClientDeliveryStatus = 'not_delivered' | 'ready_for_delivery' | 'delivered';
export type OrderStatus = 'new' | 'in_progress' | 'ready_for_client' | 'completed';
export type PaymentEntryType = 'disbursement' | 'reversal';
export type PurchaseCategory = 'services' | 'general';
export type DueDateMode = 'auto' | 'manual';
export type DeliveryReferenceBase = 'wedding_date' | 'start_date' | 'assigned_date';

export interface TaskDeliveryRule {
  daysOffset: number;
  defaultTime: string;
  referenceBase: DeliveryReferenceBase;
}

export interface UserAccount {
  uid: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  role: UserRole;
  specialty: string;
  status: AccountStatus;
  joinedDate: string;
  inviteId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserInvite {
  id: string;
  email: string;
  fullName: string;
  username: string;
  phone: string;
  role: 'employee' | 'freelancer';
  specialty: string;
  status: AccountStatus;
  joinedDate: string;
  claimedByUid?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WeddingOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  groomName: string;
  brideName?: string;
  coordinatorName?: string;
  coordinatorPhone?: string;
  eventType: string;
  weddingDate: string;
  weddingTime: string;
  eventLocation: string;
  packageType: string;
  packageDescription?: string;
  packageTotal: number;
  clientPaidAmount: number;
  clientRemainingAmount: number;
  agreedDeliveryDate: string;
  agreedDeliveryTime: string;
  adminNotes?: string;
  clientDeliveryStatus: ClientDeliveryStatus;
  actualClientDeliveryDate?: string;
  actualClientDeliveryTime?: string;
  clientDeliveryResponsible?: string;
  clientDeliveryNotes?: string;
  orderStatus: OrderStatus;
  totalTasksCount: number;
  approvedTasksCount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductionTask {
  id: string;
  orderId: string;
  orderNumber: string;
  groomName: string;
  eventType: string;
  packageType: string;
  weddingDate: string;
  weddingTime: string;
  eventLocation: string;
  clientDeliveryDate: string;
  clientDeliveryTime: string;
  taskType: string;
  assigneeId: string;
  assigneeName: string;
  assigneeRole: 'employee' | 'freelancer';
  segments?: string[];
  description?: string;
  assignedDate: string;
  startDate: string;
  dueDate: string;
  dueTime: string;
  dueDateMode?: DueDateMode;
  agreedAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: PaymentStatus;
  status: TaskStatus;
  adminNotes?: string;
  assigneeNotes?: string;
  actualDeliveryDate?: string;
  actualDeliveryTime?: string;
  revisionNote?: string;
  receivedAtServer?: string;
  startedAtServer?: string;
  deliveredAtServer?: string;
  approvedAtServer?: string;
  revisionRequestedAtServer?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  taskId: string;
  taskType: string;
  assigneeId: string;
  assigneeName: string;
  action: 'submitted' | 'approved' | 'revision_requested';
  actualDeliveryDate?: string;
  actualDeliveryTime?: string;
  riyadhTimestamp: string;
  notes?: string;
  newDueDate?: string;
  newDueTime?: string;
  actorId: string;
  actorName: string;
  createdAt?: unknown;
}

export interface PaymentTransaction {
  id: string;
  receiptNumber: string;
  entryType: PaymentEntryType;
  relatedPaymentId?: string;
  orderId: string;
  orderNumber: string;
  taskId: string;
  taskType: string;
  recipientId: string;
  recipientName: string;
  recipientRole: 'employee' | 'freelancer';
  amount: number;
  paymentDate: string;
  paymentTime: string;
  paymentMethod: string;
  transferReference?: string;
  notes?: string;
  approvedById: string;
  approvedByName: string;
  createdAt?: unknown;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  actionType: string;
  orderId?: string;
  orderNumber?: string;
  taskId?: string;
  taskTitle?: string;
  summary: string;
  previousValues?: string;
  newValues?: string;
  riyadhTimestamp: string;
  createdAt?: unknown;
}

export interface PurchaseRecord {
  id: string;
  purchaseNumber: string;
  category: PurchaseCategory;
  title: string;
  vendorName?: string | null;
  orderId?: string | null;
  orderNumber?: string | null;
  amount: number;
  purchaseDate: string;
  paymentMethod: string;
  invoiceReference?: string | null;
  notes?: string | null;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SystemSettings {
  studioName: string;
  specialties: string[];
  taskTypes: string[];
  packageTypes: string[];
  paymentMethods: string[];
  taskSegments?: string[];
  taskDeliveryRules?: Record<string, TaskDeliveryRule>;
  updatedAt?: unknown;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'h.alsalem1413@gmail.com';

export const DEFAULT_SPECIALTIES = [
  'مصور فوتوغرافي',
  'مصمم دعوات',
  'مصور فيديو',
  'مونتير',
];

export const DEFAULT_TASK_TYPES = [
  'التصوير الفوتوغرافي',
  'تصميم الدعوة',
  'تصوير الفيديو',
  'مونتاج الفيديو',
];

export const DEFAULT_PACKAGE_TYPES = [
  'باقة الملكية الشاملة',
  'باقة التغطية الذهبية',
  'باقة التصوير السينمائي',
  'باقة الدعوة الرقمية والتوثيق',
];

export const DEFAULT_PAYMENT_METHODS = [
  'تحويل بنكي',
  'STC Pay',
  'نقدي',
  'شيك',
];

export const DEFAULT_TASK_SEGMENTS = [
  'حلاق',
  'العصر',
  'التبركات',
  'تركيب اللمبات',
];

export const DEFAULT_TASK_DELIVERY_RULES: Record<string, TaskDeliveryRule> = {
  'التصوير الفوتوغرافي': {
    daysOffset: 7,
    defaultTime: '18:00',
    referenceBase: 'wedding_date',
  },
  'تصميم الدعوة': {
    daysOffset: 3,
    defaultTime: '18:00',
    referenceBase: 'assigned_date',
  },
  'تصوير الفيديو': {
    daysOffset: 14,
    defaultTime: '18:00',
    referenceBase: 'wedding_date',
  },
  'مونتاج الفيديو': {
    daysOffset: 10,
    defaultTime: '18:00',
    referenceBase: 'start_date',
  },
};

export const DELIVERY_REFERENCE_LABELS: Record<DeliveryReferenceBase, string> = {
  wedding_date: 'تاريخ المناسبة (الزواج)',
  start_date: 'تاريخ بدء العمل',
  assigned_date: 'تاريخ إسناد المهمة',
};

export const PURCHASE_CATEGORY_LABELS: Record<PurchaseCategory, string> = {
  services: 'الخدمات',
  general: 'عامة',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'إداري / مدير',
  employee: 'موظف',
  freelancer: 'متعاون مستقل',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  new: 'جديدة',
  received: 'تم الاستلام',
  in_progress: 'قيد التنفيذ',
  awaiting_review: 'بانتظار مراجعة المدير',
  needs_revision: 'يحتاج إلى تعديل',
  approved: 'معتمد',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'لم يتم الصرف',
  partial: 'صرف جزئي',
  paid: 'تم الصرف بالكامل',
};

export const CLIENT_DELIVERY_LABELS: Record<ClientDeliveryStatus, string> = {
  not_delivered: 'لم يتم التسليم',
  ready_for_delivery: 'جاهز للتسليم',
  delivered: 'تم التسليم للعميل',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'جديد',
  in_progress: 'قيد التنفيذ',
  ready_for_client: 'جاهز للتسليم للعميل',
  completed: 'مكتمل',
};

export const FIELD_LIMITS = {
  fullNameMax: 120,
  usernameMax: 60,
  emailMax: 180,
  phoneMax: 30,
  specialtyMax: 80,
  notesMax: 2000,
  locationMax: 200,
  packageMax: 120,
};
