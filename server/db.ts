import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'artmoment.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    fullName TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'employee', 'freelancer')),
    specialty TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'suspended')),
    joinedDate TEXT NOT NULL,
    passwordHash TEXT NOT NULL,
    tokenVersion INTEGER NOT NULL DEFAULT 1,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    fullName TEXT NOT NULL,
    phone TEXT NOT NULL,
    notes TEXT,
    createdBy TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS counters (
    id TEXT PRIMARY KEY,
    nextNumber INTEGER NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS weddingOrders (
    id TEXT PRIMARY KEY,
    orderNumber TEXT NOT NULL UNIQUE,
    customerId TEXT NOT NULL,
    customerName TEXT NOT NULL,
    customerPhone TEXT NOT NULL,
    groomName TEXT NOT NULL,
    brideName TEXT,
    coordinatorName TEXT,
    coordinatorPhone TEXT,
    eventType TEXT NOT NULL,
    weddingDate TEXT NOT NULL,
    weddingTime TEXT NOT NULL,
    eventLocation TEXT NOT NULL,
    packageType TEXT NOT NULL,
    packageDescription TEXT,
    packageTotal REAL NOT NULL,
    clientPaidAmount REAL NOT NULL,
    clientRemainingAmount REAL NOT NULL,
    agreedDeliveryDate TEXT NOT NULL,
    agreedDeliveryTime TEXT NOT NULL,
    adminNotes TEXT,
    clientDeliveryStatus TEXT NOT NULL,
    actualClientDeliveryDate TEXT,
    actualClientDeliveryTime TEXT,
    clientDeliveryResponsible TEXT,
    clientDeliveryNotes TEXT,
    orderStatus TEXT NOT NULL,
    totalTasksCount INTEGER NOT NULL DEFAULT 0,
    approvedTasksCount INTEGER NOT NULL DEFAULT 0,
    createdBy TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    orderId TEXT NOT NULL,
    orderNumber TEXT NOT NULL,
    groomName TEXT NOT NULL,
    eventType TEXT NOT NULL,
    packageType TEXT NOT NULL,
    weddingDate TEXT NOT NULL,
    weddingTime TEXT NOT NULL,
    eventLocation TEXT NOT NULL,
    clientDeliveryDate TEXT NOT NULL,
    clientDeliveryTime TEXT NOT NULL,
    taskType TEXT NOT NULL,
    assigneeId TEXT NOT NULL,
    assigneeName TEXT NOT NULL,
    assigneeRole TEXT NOT NULL CHECK (assigneeRole IN ('employee', 'freelancer')),
    segments TEXT,
    description TEXT,
    assignedDate TEXT NOT NULL,
    startDate TEXT NOT NULL,
    dueDate TEXT NOT NULL,
    dueTime TEXT NOT NULL,
    dueDateMode TEXT,
    agreedAmount REAL NOT NULL,
    paidAmount REAL NOT NULL,
    remainingAmount REAL NOT NULL,
    paymentStatus TEXT NOT NULL,
    status TEXT NOT NULL,
    adminNotes TEXT,
    assigneeNotes TEXT,
    actualDeliveryDate TEXT,
    actualDeliveryTime TEXT,
    revisionNote TEXT,
    receivedAtServer TEXT,
    startedAtServer TEXT,
    deliveredAtServer TEXT,
    approvedAtServer TEXT,
    revisionRequestedAtServer TEXT,
    createdBy TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS deliveries (
    id TEXT PRIMARY KEY,
    orderId TEXT NOT NULL,
    orderNumber TEXT NOT NULL,
    taskId TEXT NOT NULL,
    taskType TEXT NOT NULL,
    assigneeId TEXT NOT NULL,
    assigneeName TEXT NOT NULL,
    action TEXT NOT NULL,
    actualDeliveryDate TEXT,
    actualDeliveryTime TEXT,
    riyadhTimestamp TEXT NOT NULL,
    notes TEXT,
    newDueDate TEXT,
    newDueTime TEXT,
    actorId TEXT NOT NULL,
    actorName TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    receiptNumber TEXT NOT NULL UNIQUE,
    entryType TEXT NOT NULL,
    relatedPaymentId TEXT,
    orderId TEXT NOT NULL,
    orderNumber TEXT NOT NULL,
    taskId TEXT NOT NULL,
    taskType TEXT NOT NULL,
    recipientId TEXT NOT NULL,
    recipientName TEXT NOT NULL,
    recipientRole TEXT NOT NULL,
    amount REAL NOT NULL,
    paymentDate TEXT NOT NULL,
    paymentTime TEXT NOT NULL,
    paymentMethod TEXT NOT NULL,
    transferReference TEXT,
    notes TEXT,
    approvedById TEXT NOT NULL,
    approvedByName TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS activityLogs (
    id TEXT PRIMARY KEY,
    actorId TEXT NOT NULL,
    actorName TEXT NOT NULL,
    actorRole TEXT NOT NULL,
    actionType TEXT NOT NULL,
    orderId TEXT,
    orderNumber TEXT,
    taskId TEXT,
    taskTitle TEXT,
    summary TEXT NOT NULL,
    previousValues TEXT,
    newValues TEXT,
    riyadhTimestamp TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    id TEXT PRIMARY KEY,
    studioName TEXT NOT NULL,
    specialties TEXT NOT NULL,
    taskTypes TEXT NOT NULL,
    packageTypes TEXT NOT NULL,
    paymentMethods TEXT NOT NULL,
    taskSegments TEXT,
    taskDeliveryRules TEXT,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS purchases (
    id TEXT PRIMARY KEY,
    purchaseNumber TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL CHECK (category IN ('services', 'general')),
    title TEXT NOT NULL,
    vendorName TEXT,
    orderId TEXT,
    orderNumber TEXT,
    amount REAL NOT NULL,
    purchaseDate TEXT NOT NULL,
    paymentMethod TEXT NOT NULL,
    invoiceReference TEXT,
    notes TEXT,
    createdBy TEXT NOT NULL,
    createdByName TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );
`);

function ensureColumn(tableName: string, colName: string, colDef: string) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === colName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef}`);
  }
}

ensureColumn('weddingOrders', 'coordinatorName', 'TEXT');
ensureColumn('weddingOrders', 'coordinatorPhone', 'TEXT');
ensureColumn('tasks', 'segments', 'TEXT');
ensureColumn('tasks', 'dueDateMode', 'TEXT');
ensureColumn('settings', 'taskSegments', 'TEXT');
ensureColumn('settings', 'taskDeliveryRules', 'TEXT');
db.exec(
  `UPDATE weddingOrders SET coordinatorName = brideName WHERE coordinatorName IS NULL AND brideName IS NOT NULL`
);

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
export const DEFAULT_PAYMENT_METHODS = ['تحويل بنكي', 'STC Pay', 'نقدي', 'شيك'];
export const DEFAULT_TASK_SEGMENTS = ['حلاق', 'العصر', 'التبركات', 'تركيب اللمبات'];
export const DEFAULT_TASK_DELIVERY_RULES: Record<
  string,
  { daysOffset: number; defaultTime: string; referenceBase: 'wedding_date' | 'start_date' | 'assigned_date' }
> = {
  'التصوير الفوتوغرافي': { daysOffset: 7, defaultTime: '18:00', referenceBase: 'wedding_date' },
  'تصميم الدعوة': { daysOffset: 3, defaultTime: '18:00', referenceBase: 'assigned_date' },
  'تصوير الفيديو': { daysOffset: 14, defaultTime: '18:00', referenceBase: 'wedding_date' },
  'مونتاج الفيديو': { daysOffset: 10, defaultTime: '18:00', referenceBase: 'start_date' },
};

// Seed default settings once if missing
const existingSettings = db
  .prepare('SELECT id, taskSegments, taskDeliveryRules FROM settings WHERE id = ?')
  .get('global') as
  | { id: string; taskSegments?: string | null; taskDeliveryRules?: string | null }
  | undefined;
if (!existingSettings) {
  db.prepare(
    `INSERT INTO settings (id, studioName, specialties, taskTypes, packageTypes, paymentMethods, taskSegments, taskDeliveryRules, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'global',
    'ART MOMENT',
    JSON.stringify(DEFAULT_SPECIALTIES),
    JSON.stringify(DEFAULT_TASK_TYPES),
    JSON.stringify(DEFAULT_PACKAGE_TYPES),
    JSON.stringify(DEFAULT_PAYMENT_METHODS),
    JSON.stringify(DEFAULT_TASK_SEGMENTS),
    JSON.stringify(DEFAULT_TASK_DELIVERY_RULES),
    new Date().toISOString()
  );
} else {
  if (!existingSettings.taskSegments) {
    db.prepare('UPDATE settings SET taskSegments = ? WHERE id = ?').run(
      JSON.stringify(DEFAULT_TASK_SEGMENTS),
      'global'
    );
  }
  if (!existingSettings.taskDeliveryRules) {
    db.prepare('UPDATE settings SET taskDeliveryRules = ? WHERE id = ?').run(
      JSON.stringify(DEFAULT_TASK_DELIVERY_RULES),
      'global'
    );
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function generateServerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function normalizeUsernameServer(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

export function isValidUsernameServer(username: string): boolean {
  if (username.length < 3 || username.length > 40) return false;
  if (!/^[a-z0-9_.-]+$/.test(username)) return false;
  if (username.startsWith('.') || username.endsWith('.') || username.includes('..')) return false;
  return true;
}

export function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors
    }
    throw err;
  }
}

export interface DbUserRow {
  uid: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  role: 'admin' | 'employee' | 'freelancer';
  specialty: string;
  status: 'active' | 'suspended';
  joinedDate: string;
  passwordHash: string;
  tokenVersion: number;
  createdAt: string;
  updatedAt: string;
}

export function toPublicUser(row: DbUserRow) {
  return {
    uid: row.uid,
    fullName: row.fullName,
    username: row.username,
    email: row.email,
    phone: row.phone,
    role: row.role,
    specialty: row.specialty,
    status: row.status,
    joinedDate: row.joinedDate,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
