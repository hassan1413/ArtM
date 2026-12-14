// Cloudflare Pages Functions API handler for ART MOMENT (D1 + WebCrypto)
// Automatically runs on Cloudflare Pages deployments for all /api/* routes.

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]>;
  exec(query: string): Promise<unknown>;
}

export interface Env {
  DB?: D1Database;
  SESSION_SECRET?: string;
  ADMIN_BOOTSTRAP_USERNAME?: string;
  ADMIN_BOOTSTRAP_PASSWORD?: string;
}

export interface PagesContext {
  request: Request;
  env: Env;
}

interface DbUserRow {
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

interface SessionPayload {
  uid: string;
  tv: number;
  exp: number;
}

class HttpError extends Error {
  status: number;
  extra?: Record<string, unknown>;
  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const DEFAULT_SPECIALTIES = [
  'مصور فوتوغرافي',
  'مصمم دعوات',
  'مصور فيديو',
  'مونتير',
];
const DEFAULT_TASK_TYPES = [
  'التصوير الفوتوغرافي',
  'تصميم الدعوة',
  'تصوير الفيديو',
  'مونتاج الفيديو',
];
const DEFAULT_PACKAGE_TYPES = [
  'باقة الملكية الشاملة',
  'باقة التغطية الذهبية',
  'باقة التصوير السينمائي',
  'باقة الدعوة الرقمية والتوثيق',
];
const DEFAULT_PAYMENT_METHODS = ['تحويل بنكي', 'STC Pay', 'نقدي', 'شيك'];
const DEFAULT_TASK_SEGMENTS = ['حلاق', 'العصر', 'التبركات', 'تركيب اللمبات'];

interface WorkerTaskDeliveryRule {
  daysOffset: number;
  defaultTime: string;
  referenceBase: 'wedding_date' | 'start_date' | 'assigned_date';
}

const DEFAULT_TASK_DELIVERY_RULES: Record<string, WorkerTaskDeliveryRule> = {
  'التصوير الفوتوغرافي': { daysOffset: 7, defaultTime: '18:00', referenceBase: 'wedding_date' },
  'تصميم الدعوة': { daysOffset: 3, defaultTime: '18:00', referenceBase: 'assigned_date' },
  'تصوير الفيديو': { daysOffset: 14, defaultTime: '18:00', referenceBase: 'wedding_date' },
  'مونتاج الفيديو': { daysOffset: 10, defaultTime: '18:00', referenceBase: 'start_date' },
};

const ROLE_AR: Record<'admin' | 'employee' | 'freelancer', string> = {
  admin: 'إداري / مدير',
  employee: 'موظف',
  freelancer: 'متعاون مستقل',
};

let schemaInitialized = false;
let cachedSecret: string | null = null;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

function isValidUsername(username: string): boolean {
  if (username.length < 3 || username.length > 40) return false;
  if (!/^[a-z0-9_.-]+$/.test(username)) return false;
  if (username.startsWith('.') || username.endsWith('.') || username.includes('..')) return false;
  return true;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function generateServerId(prefix: string): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Date.now().toString(36)}_${toHex(bytes)}`;
}

async function hashPasswordEdge(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `pbkdf2$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

async function verifyPasswordEdge(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;
  const salt = fromHex(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return timingSafeEqualBytes(new Uint8Array(bits), fromHex(expectedHex));
}

async function signHmac(data: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return new Uint8Array(sig);
}

async function signSessionToken(uid: string, tokenVersion: number, secret: string): Promise<string> {
  const payload: SessionPayload = {
    uid,
    tv: tokenVersion,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = toBase64Url(await signHmac(encoded, secret));
  return `${encoded}.${sig}`;
}

async function verifySessionToken(token: string, secret: string): Promise<SessionPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = await signHmac(encoded, secret);
  let providedSig: Uint8Array;
  try {
    providedSig = fromBase64Url(sig);
  } catch {
    return null;
  }
  if (!timingSafeEqualBytes(providedSig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded))) as SessionPayload;
    if (!parsed.uid || typeof parsed.tv !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getRiyadhParts(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  const date = `${map.year}-${map.month}-${map.day}`;
  const time = `${hour}:${map.minute}`;
  const timeWithSeconds = `${hour}:${map.minute}:${map.second}`;
  return {
    date,
    time,
    timeWithSeconds,
    display: `${date} · ${timeWithSeconds}`,
    iso: now.toISOString(),
    timezone: 'Asia/Riyadh',
  };
}

function toPublicUser(row: DbUserRow) {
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

function parseSegmentsValue(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(raw.map((item) => sanitizeText(item, 80)).filter((item) => item.length > 0))
    ).slice(0, 25);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from(
          new Set(parsed.map((item) => sanitizeText(item, 80)).filter((item) => item.length > 0))
        ).slice(0, 25);
      }
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeOrderRow<T extends Record<string, unknown>>(row: T): T {
  const coordinatorName =
    typeof row.coordinatorName === 'string' && row.coordinatorName.trim()
      ? row.coordinatorName
      : typeof row.brideName === 'string' && row.brideName.trim()
        ? row.brideName
        : undefined;
  const coordinatorPhone =
    typeof row.coordinatorPhone === 'string' && row.coordinatorPhone.trim()
      ? row.coordinatorPhone
      : undefined;
  return {
    ...row,
    coordinatorName,
    coordinatorPhone,
  };
}

function normalizeTaskRow<T extends Record<string, unknown>>(row: T): T {
  return {
    ...row,
    segments: parseSegmentsValue(row.segments),
    dueDateMode: row.dueDateMode === 'auto' ? 'auto' : 'manual',
  };
}

function sanitizeTaskDeliveryRules(
  rawRules: unknown,
  taskTypes: string[]
): Record<string, WorkerTaskDeliveryRule> {
  const source =
    rawRules && typeof rawRules === 'object' && !Array.isArray(rawRules)
      ? (rawRules as Record<string, unknown>)
      : {};
  const result: Record<string, WorkerTaskDeliveryRule> = {};
  const allKeys = new Set<string>([...taskTypes, ...Object.keys(source)]);

  for (const key of allKeys) {
    const cleanKey = sanitizeText(key, 100);
    if (!cleanKey) continue;
    const entry = source[key];
    const fallback = DEFAULT_TASK_DELIVERY_RULES[cleanKey] || {
      daysOffset: 7,
      defaultTime: '18:00',
      referenceBase: 'wedding_date' as const,
    };
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const obj = entry as Record<string, unknown>;
      const rawDays = Number(obj.daysOffset);
      const daysOffset = Number.isFinite(rawDays)
        ? Math.max(0, Math.min(365, Math.round(rawDays)))
        : fallback.daysOffset;
      const rawTime = typeof obj.defaultTime === 'string' ? obj.defaultTime.trim() : '';
      const defaultTime = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : fallback.defaultTime;
      const ref = obj.referenceBase;
      const referenceBase =
        ref === 'wedding_date' || ref === 'start_date' || ref === 'assigned_date'
          ? ref
          : fallback.referenceBase;
      result[cleanKey] = { daysOffset, defaultTime, referenceBase };
    } else {
      result[cleanKey] = fallback;
    }
  }
  return result;
}

async function ensureD1Column(db: D1Database, table: string, column: string, definition: string): Promise<void> {
  const info = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  if (!info.results.some((col) => col.name === column)) {
    await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
  }
}

async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaInitialized) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS systemMeta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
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
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      fullName TEXT NOT NULL,
      phone TEXT NOT NULL,
      notes TEXT,
      createdBy TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS counters (
      id TEXT PRIMARY KEY,
      nextNumber INTEGER NOT NULL,
      updatedAt TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS weddingOrders (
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
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS tasks (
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
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS deliveries (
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
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS payments (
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
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS activityLogs (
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
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      studioName TEXT NOT NULL,
      specialties TEXT NOT NULL,
      taskTypes TEXT NOT NULL,
      packageTypes TEXT NOT NULL,
      paymentMethods TEXT NOT NULL,
      taskSegments TEXT,
      taskDeliveryRules TEXT,
      updatedAt TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS purchases (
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
    )`),
  ]);

  await ensureD1Column(db, 'weddingOrders', 'coordinatorName', 'TEXT');
  await ensureD1Column(db, 'weddingOrders', 'coordinatorPhone', 'TEXT');
  await ensureD1Column(db, 'tasks', 'segments', 'TEXT');
  await ensureD1Column(db, 'tasks', 'dueDateMode', 'TEXT');
  await ensureD1Column(db, 'settings', 'taskSegments', 'TEXT');
  await ensureD1Column(db, 'settings', 'taskDeliveryRules', 'TEXT');

  await db
    .prepare(
      `UPDATE weddingOrders SET coordinatorName = brideName
       WHERE (coordinatorName IS NULL OR TRIM(coordinatorName) = '')
         AND brideName IS NOT NULL AND TRIM(brideName) != ''`
    )
    .run();

  const existingSettings = await db
    .prepare('SELECT id, taskSegments, taskDeliveryRules FROM settings WHERE id = ?')
    .bind('global')
    .first<{ id: string; taskSegments?: string | null; taskDeliveryRules?: string | null }>();
  if (!existingSettings) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO settings (id, studioName, specialties, taskTypes, packageTypes, paymentMethods, taskSegments, taskDeliveryRules, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'global',
        'ART MOMENT',
        JSON.stringify(DEFAULT_SPECIALTIES),
        JSON.stringify(DEFAULT_TASK_TYPES),
        JSON.stringify(DEFAULT_PACKAGE_TYPES),
        JSON.stringify(DEFAULT_PAYMENT_METHODS),
        JSON.stringify(DEFAULT_TASK_SEGMENTS),
        JSON.stringify(DEFAULT_TASK_DELIVERY_RULES),
        new Date().toISOString()
      )
      .run();
  } else {
    if (!existingSettings.taskSegments) {
      await db
        .prepare('UPDATE settings SET taskSegments = ? WHERE id = ?')
        .bind(JSON.stringify(DEFAULT_TASK_SEGMENTS), 'global')
        .run();
    }
    if (!existingSettings.taskDeliveryRules) {
      await db
        .prepare('UPDATE settings SET taskDeliveryRules = ? WHERE id = ?')
        .bind(JSON.stringify(DEFAULT_TASK_DELIVERY_RULES), 'global')
        .run();
    }
  }
  schemaInitialized = true;
}

async function resolveHmacSecret(env: Env, db: D1Database): Promise<string> {
  const fromEnv = env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (cachedSecret) return cachedSecret;

  const row = await db
    .prepare('SELECT value FROM systemMeta WHERE key = ?')
    .bind('session_secret')
    .first<{ value: string }>();
  if (row?.value) {
    cachedSecret = row.value;
    return row.value;
  }

  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const generated = toHex(bytes);
  await db
    .prepare('INSERT OR IGNORE INTO systemMeta (key, value) VALUES (?, ?)')
    .bind('session_secret', generated)
    .run();

  const finalRow = await db
    .prepare('SELECT value FROM systemMeta WHERE key = ?')
    .bind('session_secret')
    .first<{ value: string }>();
  cachedSecret = finalRow?.value || generated;
  return cachedSecret;
}

async function getSettingsRow(db: D1Database) {
  const row = await db
    .prepare('SELECT * FROM settings WHERE id = ?')
    .bind('global')
    .first<{
      studioName: string;
      specialties: string;
      taskTypes: string;
      packageTypes: string;
      paymentMethods: string;
      taskSegments?: string | null;
      taskDeliveryRules?: string | null;
      updatedAt: string;
    }>();
  if (!row) {
    return {
      studioName: 'ART MOMENT',
      specialties: DEFAULT_SPECIALTIES,
      taskTypes: DEFAULT_TASK_TYPES,
      packageTypes: DEFAULT_PACKAGE_TYPES,
      paymentMethods: DEFAULT_PAYMENT_METHODS,
      taskSegments: DEFAULT_TASK_SEGMENTS,
      taskDeliveryRules: DEFAULT_TASK_DELIVERY_RULES,
    };
  }
  const taskTypes = JSON.parse(row.taskTypes) as string[];
  let rawRules: unknown = DEFAULT_TASK_DELIVERY_RULES;
  if (row.taskDeliveryRules) {
    try {
      rawRules = JSON.parse(row.taskDeliveryRules);
    } catch {
      rawRules = DEFAULT_TASK_DELIVERY_RULES;
    }
  }
  return {
    studioName: row.studioName,
    specialties: JSON.parse(row.specialties) as string[],
    taskTypes,
    packageTypes: JSON.parse(row.packageTypes) as string[],
    paymentMethods: JSON.parse(row.paymentMethods) as string[],
    taskSegments: row.taskSegments ? (JSON.parse(row.taskSegments) as string[]) : DEFAULT_TASK_SEGMENTS,
    taskDeliveryRules: sanitizeTaskDeliveryRules(rawRules, taskTypes),
    updatedAt: row.updatedAt,
  };
}

function activityLogStmt(
  db: D1Database,
  params: {
    actor: DbUserRow;
    actionType: string;
    orderId?: string | null;
    orderNumber?: string | null;
    taskId?: string | null;
    taskTitle?: string | null;
    summary: string;
    previousValues?: string | null;
    newValues?: string | null;
    riyadhTimestamp: string;
    nowIso: string;
  }
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO activityLogs (
        id, actorId, actorName, actorRole, actionType, orderId, orderNumber,
        taskId, taskTitle, summary, previousValues, newValues, riyadhTimestamp, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      generateServerId('log'),
      params.actor.uid,
      params.actor.fullName,
      params.actor.role,
      params.actionType,
      params.orderId ?? null,
      params.orderNumber ?? null,
      params.taskId ?? null,
      params.taskTitle ?? null,
      sanitizeText(params.summary, 500),
      params.previousValues ? sanitizeText(params.previousValues, 2000) : null,
      params.newValues ? sanitizeText(params.newValues, 2000) : null,
      params.riyadhTimestamp,
      params.nowIso
    );
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function requireAuth(request: Request, db: D1Database, secret: string): Promise<DbUserRow> {
  const header = request.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    throw new HttpError(401, 'يرجى تسجيل الدخول أولاً.');
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = await verifySessionToken(token, secret);
  if (!payload) {
    throw new HttpError(401, 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.');
  }
  const user = await db.prepare('SELECT * FROM users WHERE uid = ?').bind(payload.uid).first<DbUserRow>();
  if (!user || user.tokenVersion !== payload.tv) {
    throw new HttpError(401, 'الجلسة غير صالحة أو تم تحديث بيانات الحساب.');
  }
  if (user.status !== 'active') {
    throw new HttpError(403, 'تم إيقاف هذا الحساب من قبل مدير النظام. يرجى مراجعة الإدارة.', {
      suspended: true,
    });
  }
  return user;
}

function requireAdmin(user: DbUserRow): void {
  if (user.role !== 'admin') {
    throw new HttpError(403, 'هذه العملية متاحة للمدير والإداريين فقط.');
  }
}

function resolveD1Binding(env: Env): D1Database | undefined {
  if (env.DB) return env.DB;
  for (const value of Object.values(env as Record<string, unknown>)) {
    if (
      value &&
      typeof value === 'object' &&
      typeof (value as D1Database).prepare === 'function' &&
      typeof (value as D1Database).batch === 'function'
    ) {
      return value as D1Database;
    }
  }
  return undefined;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, '') || '/';
  const method = request.method.toUpperCase();
  const db = resolveD1Binding(env);

  if (method === 'GET' && path === '/health') {
    const isWorker = Boolean((env as { ASSETS?: unknown }).ASSETS);
    return jsonResponse({
      ok: true,
      timezone: 'Asia/Riyadh',
      runtime: isWorker ? 'cloudflare-worker' : 'cloudflare-pages',
      hasDbBinding: Boolean(db),
    });
  }

  if (!db) {
    return jsonResponse(
      {
        error:
          'لم يتم ربط قاعدة بيانات Cloudflare D1 باسم DB بعد. افتح Cloudflare -> Workers & Pages -> Settings -> Bindings وأضف D1 Database باسم DB (وإذا كنت تنشر عبر Git فأضف d1_databases مع database_id في wrangler.jsonc حتى لا يُزال الربط عند إعادة النشر).',
      },
      503
    );
  }

  try {
    await ensureSchema(db);
    const secret = await resolveHmacSecret(env, db);

    // ----------------------------------------------------------------
    // Public Auth Endpoints
    // ----------------------------------------------------------------
    if (method === 'GET' && path === '/auth/bootstrap-status') {
      const countRow = await db
        .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'")
        .first<{ cnt: number }>();
      const envConfigured = Boolean(env.ADMIN_BOOTSTRAP_PASSWORD?.trim());
      const cnt = Number(countRow?.cnt || 0);
      return jsonResponse({
        needsSetup: cnt === 0 && !envConfigured,
        hasAdmins: cnt > 0,
      });
    }

    if (method === 'POST' && path === '/auth/bootstrap-admin') {
      if (env.ADMIN_BOOTSTRAP_PASSWORD?.trim()) {
        throw new HttpError(409, 'تم تكوين حساب المدير مسبقاً عبر إعدادات البيئة.');
      }
      const body = await readJsonBody(request);
      const fullName = sanitizeText(body.fullName, 120);
      const username = normalizeUsername(body.username);
      const password = typeof body.password === 'string' ? body.password : '';
      const phone = sanitizeText(body.phone, 30) || '0500000000';

      if (fullName.length < 2) throw new HttpError(400, 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
      if (!isValidUsername(username)) {
        throw new HttpError(
          400,
          'يجب أن يتكون اسم المستخدم من أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 أحرف على الأقل بدون مسافات).'
        );
      }
      if (password.length < 6) {
        throw new HttpError(400, 'يجب أن تتكون كلمة المرور من 6 أحرف أو أرقام على الأقل.');
      }
      if (phone.length < 5) throw new HttpError(400, 'رقم الجوال غير صالح.');

      const countRow = await db
        .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'")
        .first<{ cnt: number }>();
      if (Number(countRow?.cnt || 0) > 0) {
        throw new HttpError(409, 'تم إنشاء حساب المدير مسبقاً. يرجى تسجيل الدخول.');
      }
      const dup = await db.prepare('SELECT uid FROM users WHERE username = ?').bind(username).first();
      if (dup) throw new HttpError(400, 'اسم المستخدم مستخدم بالفعل.');

      const riyadh = getRiyadhParts();
      const uid = generateServerId('usr');
      const passwordHash = await hashPasswordEdge(password);
      const email = `${username}@artmoment.local`;
      const row: DbUserRow = {
        uid,
        fullName,
        username,
        email,
        phone,
        role: 'admin',
        specialty: 'الإدارة العامة',
        status: 'active',
        joinedDate: riyadh.date,
        passwordHash,
        tokenVersion: 1,
        createdAt: riyadh.iso,
        updatedAt: riyadh.iso,
      };

      await db.batch([
        db
          .prepare(
            `INSERT INTO users (
              uid, fullName, username, email, phone, role, specialty, status,
              joinedDate, passwordHash, tokenVersion, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, 'admin', 'الإدارة العامة', 'active', ?, ?, 1, ?, ?)`
          )
          .bind(uid, fullName, username, email, phone, riyadh.date, passwordHash, riyadh.iso, riyadh.iso),
        activityLogStmt(db, {
          actor: row,
          actionType: 'admin_bootstrapped',
          summary: `تأسيس حساب المدير الرئيسي: ${fullName} (@${username})`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      const token = await signSessionToken(uid, 1, secret);
      return jsonResponse({ token, user: toPublicUser(row) }, 201);
    }

    if (method === 'POST' && path === '/auth/login') {
      const body = await readJsonBody(request);
      const rawIdentifier = normalizeUsername(body.username);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!rawIdentifier || !password) {
        throw new HttpError(400, 'يرجى إدخال اسم المستخدم وكلمة المرور.');
      }

      const envPass = env.ADMIN_BOOTSTRAP_PASSWORD?.trim();
      const envUser = normalizeUsername(env.ADMIN_BOOTSTRAP_USERNAME || 'admin');
      if (envPass && rawIdentifier === envUser) {
        const expected = new TextEncoder().encode(envPass);
        const provided = new TextEncoder().encode(password);
        if (timingSafeEqualBytes(expected, provided)) {
          const riyadh = getRiyadhParts();
          let user = await db.prepare('SELECT * FROM users WHERE username = ?').bind(envUser).first<DbUserRow>();
          if (!user) {
            const uid = generateServerId('usr');
            const hash = await hashPasswordEdge(envPass);
            await db
              .prepare(
                `INSERT INTO users (
                  uid, fullName, username, email, phone, role, specialty, status,
                  joinedDate, passwordHash, tokenVersion, createdAt, updatedAt
                ) VALUES (?, 'المدير العام', ?, ?, '0500000000', 'admin', 'الإدارة العامة', 'active', ?, ?, 1, ?, ?)`
              )
              .bind(uid, envUser, `${envUser}@artmoment.local`, riyadh.date, hash, riyadh.iso, riyadh.iso)
              .run();
            user = await db.prepare('SELECT * FROM users WHERE uid = ?').bind(uid).first<DbUserRow>();
          }
          if (!user || user.status !== 'active') {
            throw new HttpError(403, 'تم إيقاف هذا الحساب من قبل الإدارة.');
          }
          const token = await signSessionToken(user.uid, user.tokenVersion, secret);
          return jsonResponse({ token, user: toPublicUser(user) });
        }
      }

      const user = await db
        .prepare('SELECT * FROM users WHERE username = ? OR LOWER(email) = ?')
        .bind(rawIdentifier, rawIdentifier)
        .first<DbUserRow>();
      if (!user || !(await verifyPasswordEdge(password, user.passwordHash))) {
        throw new HttpError(401, 'اسم المستخدم أو كلمة المرور غير صحيحة.');
      }
      if (user.status !== 'active') {
        throw new HttpError(
          403,
          'تم إيقاف هذا الحساب من قبل مدير النظام. يرجى مراجعة الإدارة لإعادة التفعيل.',
          { suspended: true }
        );
      }

      const token = await signSessionToken(user.uid, user.tokenVersion, secret);
      return jsonResponse({ token, user: toPublicUser(user) });
    }

    // ----------------------------------------------------------------
    // Authenticated Endpoints
    // ----------------------------------------------------------------
    const actor = await requireAuth(request, db, secret);

    if (method === 'GET' && path === '/auth/me') {
      return jsonResponse({ user: toPublicUser(actor) });
    }

    if (method === 'PATCH' && path === '/auth/me') {
      const body = await readJsonBody(request);
      const fullName = sanitizeText(body.fullName, 120);
      const phone = sanitizeText(body.phone, 30);
      if (fullName.length < 2) throw new HttpError(400, 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
      if (phone.length < 5) throw new HttpError(400, 'يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.');
      const nowIso = new Date().toISOString();
      await db
        .prepare('UPDATE users SET fullName = ?, phone = ?, updatedAt = ? WHERE uid = ?')
        .bind(fullName, phone, nowIso, actor.uid)
        .run();
      const updated = await db.prepare('SELECT * FROM users WHERE uid = ?').bind(actor.uid).first<DbUserRow>();
      return jsonResponse({ user: toPublicUser(updated!) });
    }

    if (method === 'POST' && path === '/auth/change-password') {
      const body = await readJsonBody(request);
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (!currentPassword) throw new HttpError(400, 'يرجى إدخال كلمة المرور الحالية.');
      if (!(await verifyPasswordEdge(currentPassword, actor.passwordHash))) {
        throw new HttpError(400, 'كلمة المرور الحالية غير صحيحة.');
      }
      if (newPassword.length < 6) {
        throw new HttpError(400, 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.');
      }
      const nextTv = actor.tokenVersion + 1;
      const newHash = await hashPasswordEdge(newPassword);
      await db
        .prepare('UPDATE users SET passwordHash = ?, tokenVersion = ?, updatedAt = ? WHERE uid = ?')
        .bind(newHash, nextTv, new Date().toISOString(), actor.uid)
        .run();
      const token = await signSessionToken(actor.uid, nextTv, secret);
      return jsonResponse({ ok: true, token });
    }

    if (method === 'GET' && path === '/time/riyadh') {
      const riyadh = getRiyadhParts();
      const sig = toHex(
        await signHmac(`${riyadh.date}|${riyadh.timeWithSeconds}|${riyadh.iso}|${actor.uid}`, secret)
      );
      return jsonResponse({ ...riyadh, signature: sig });
    }

    if (method === 'GET' && path === '/studio/state') {
      const settings = await getSettingsRow(db);
      if (actor.role === 'admin') {
        const [orders, tasks, staffRows, payments, deliveries, activityLogs, purchases] = await Promise.all([
          db.prepare('SELECT * FROM weddingOrders ORDER BY orderNumber DESC LIMIT 300').all(),
          db.prepare('SELECT * FROM tasks ORDER BY dueDate ASC LIMIT 400').all(),
          db.prepare('SELECT * FROM users ORDER BY fullName ASC LIMIT 200').all<DbUserRow>(),
          db.prepare('SELECT * FROM payments ORDER BY paymentDate DESC, paymentTime DESC LIMIT 400').all(),
          db.prepare('SELECT * FROM deliveries ORDER BY riyadhTimestamp DESC LIMIT 400').all(),
          db.prepare('SELECT * FROM activityLogs ORDER BY riyadhTimestamp DESC LIMIT 400').all(),
          db.prepare('SELECT * FROM purchases ORDER BY purchaseDate DESC, createdAt DESC LIMIT 400').all(),
        ]);
        return jsonResponse({
          orders: orders.results.map(normalizeOrderRow),
          tasks: tasks.results.map(normalizeTaskRow),
          staff: staffRows.results.map(toPublicUser),
          payments: payments.results,
          deliveries: deliveries.results,
          activityLogs: activityLogs.results,
          purchases: purchases.results,
          settings,
        });
      }

      const [tasks, payments, deliveries, activityLogs] = await Promise.all([
        db.prepare('SELECT * FROM tasks WHERE assigneeId = ? ORDER BY dueDate ASC LIMIT 300').bind(actor.uid).all(),
        db
          .prepare('SELECT * FROM payments WHERE recipientId = ? ORDER BY paymentDate DESC, paymentTime DESC LIMIT 300')
          .bind(actor.uid)
          .all(),
        db
          .prepare('SELECT * FROM deliveries WHERE assigneeId = ? ORDER BY riyadhTimestamp DESC LIMIT 300')
          .bind(actor.uid)
          .all(),
        db
          .prepare('SELECT * FROM activityLogs WHERE actorId = ? ORDER BY riyadhTimestamp DESC LIMIT 300')
          .bind(actor.uid)
          .all(),
      ]);
      return jsonResponse({
        orders: [],
        tasks: tasks.results.map(normalizeTaskRow),
        staff: [],
        payments: payments.results,
        deliveries: deliveries.results,
        activityLogs: activityLogs.results,
        purchases: [],
        settings,
      });
    }

    // ----------------------------------------------------------------
    // User / Account Management (Admin)
    // ----------------------------------------------------------------
    if (method === 'POST' && path === '/users') {
      requireAdmin(actor);
      const body = await readJsonBody(request);
      const fullName = sanitizeText(body.fullName, 120);
      const username = normalizeUsername(body.username);
      const password = typeof body.password === 'string' ? body.password : '';
      const phone = sanitizeText(body.phone, 30);
      const role = body.role;
      const rawSpecialty = sanitizeText(body.specialty, 80);
      const optionalEmail = sanitizeText(body.email, 180).toLowerCase();

      if (fullName.length < 2) throw new HttpError(400, 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
      if (!isValidUsername(username)) {
        throw new HttpError(
          400,
          'يجب أن يتكون اسم المستخدم من أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 إلى 40 حرفاً بدون مسافات).'
        );
      }
      if (password.length < 6) throw new HttpError(400, 'يجب أن تتكون كلمة المرور من 6 أحرف أو أرقام على الأقل.');
      if (phone.length < 5) throw new HttpError(400, 'يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.');
      if (role !== 'admin' && role !== 'employee' && role !== 'freelancer') {
        throw new HttpError(400, 'نوع الحساب غير صالح.');
      }
      const validRole: 'admin' | 'employee' | 'freelancer' = role;
      const specialty = rawSpecialty.length >= 2 ? rawSpecialty : validRole === 'admin' ? 'إدارة النظام' : '';
      if (specialty.length < 2) throw new HttpError(400, 'يرجى تحديد التخصص.');
      if (optionalEmail && (!optionalEmail.includes('@') || optionalEmail.length < 5)) {
        throw new HttpError(400, 'صيغة البريد الإلكتروني الاختياري غير صحيحة.');
      }

      const dup = await db.prepare('SELECT uid FROM users WHERE username = ?').bind(username).first();
      if (dup) throw new HttpError(400, 'اسم المستخدم مستخدم بالفعل، يرجى اختيار اسم مستخدم آخر.');

      const riyadh = getRiyadhParts();
      const uid = generateServerId('usr');
      const email = optionalEmail || `${username}@artmoment.local`;
      const passwordHash = await hashPasswordEdge(password);
      const row: DbUserRow = {
        uid,
        fullName,
        username,
        email,
        phone,
        role: validRole,
        specialty,
        status: 'active',
        joinedDate: riyadh.date,
        passwordHash,
        tokenVersion: 1,
        createdAt: riyadh.iso,
        updatedAt: riyadh.iso,
      };

      await db.batch([
        db
          .prepare(
            `INSERT INTO users (
              uid, fullName, username, email, phone, role, specialty, status,
              joinedDate, passwordHash, tokenVersion, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, 1, ?, ?)`
          )
          .bind(uid, fullName, username, email, phone, validRole, specialty, riyadh.date, passwordHash, riyadh.iso, riyadh.iso),
        activityLogStmt(db, {
          actor,
          actionType: 'staff_created',
          summary: `إنشاء حساب ${ROLE_AR[validRole]}: ${fullName} (@${username})`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      return jsonResponse(
        {
          user: toPublicUser(row),
          message: `تم إنشاء حساب ${ROLE_AR[validRole]} (${fullName}) بنجاح. يمكنه الآن تسجيل الدخول باسم المستخدم (@${username}) وكلمة المرور.`,
        },
        201
      );
    }

    const userStatusMatch = path.match(/^\/users\/([^/]+)\/status$/);
    if (method === 'PATCH' && userStatusMatch) {
      requireAdmin(actor);
      const targetUid = sanitizeText(decodeURIComponent(userStatusMatch[1]), 128);
      const body = await readJsonBody(request);
      const nextStatus = body.status;
      if (nextStatus !== 'active' && nextStatus !== 'suspended') {
        throw new HttpError(400, 'الحالة المطلوبة غير صالحة.');
      }
      const target = await db.prepare('SELECT * FROM users WHERE uid = ?').bind(targetUid).first<DbUserRow>();
      if (!target) throw new HttpError(404, 'الحساب غير موجود.');
      if (targetUid === actor.uid) throw new HttpError(400, 'لا يمكنك إيقاف حسابك الحالي.');
      if (target.role === 'admin' && nextStatus === 'suspended') {
        const activeAdmins = await db
          .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND status = 'active'")
          .first<{ cnt: number }>();
        if (Number(activeAdmins?.cnt || 0) <= 1) {
          throw new HttpError(400, 'لا يمكن إيقاف آخر حساب مدير نشط في النظام.');
        }
      }

      const riyadh = getRiyadhParts();
      const nextTv = nextStatus === 'suspended' ? target.tokenVersion + 1 : target.tokenVersion;
      await db.batch([
        db
          .prepare('UPDATE users SET status = ?, tokenVersion = ?, updatedAt = ? WHERE uid = ?')
          .bind(nextStatus, nextTv, riyadh.iso, targetUid),
        activityLogStmt(db, {
          actor,
          actionType: 'staff_status_changed',
          summary: `${nextStatus === 'suspended' ? 'إيقاف' : 'إعادة تفعيل'} حساب ${target.fullName} (@${target.username})`,
          previousValues: target.status,
          newValues: nextStatus,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);
      return jsonResponse({ ok: true });
    }

    const userMatch = path.match(/^\/users\/([^/]+)$/);
    if (userMatch && method === 'PATCH') {
      requireAdmin(actor);
      const targetUid = sanitizeText(decodeURIComponent(userMatch[1]), 128);
      const body = await readJsonBody(request);
      const fullName = sanitizeText(body.fullName, 120);
      const username = normalizeUsername(body.username);
      const phone = sanitizeText(body.phone, 30);
      const role = body.role;
      const status = body.status;
      const rawSpecialty = sanitizeText(body.specialty, 80);
      const optionalEmail = sanitizeText(body.email, 180).toLowerCase();
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      if (fullName.length < 2) throw new HttpError(400, 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
      if (!isValidUsername(username)) {
        throw new HttpError(
          400,
          'يجب أن يتكون اسم المستخدم من أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 إلى 40 حرفاً بدون مسافات).'
        );
      }
      if (phone.length < 5) throw new HttpError(400, 'يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.');
      if (role !== 'admin' && role !== 'employee' && role !== 'freelancer') {
        throw new HttpError(400, 'نوع الحساب غير صالح.');
      }
      if (status !== 'active' && status !== 'suspended') {
        throw new HttpError(400, 'حالة الحساب غير صالحة.');
      }
      const validRole: 'admin' | 'employee' | 'freelancer' = role;
      const validStatus: 'active' | 'suspended' = status;
      const specialty = rawSpecialty.length >= 2 ? rawSpecialty : validRole === 'admin' ? 'إدارة النظام' : '';
      if (specialty.length < 2) throw new HttpError(400, 'يرجى تحديد التخصص.');
      if (newPassword && newPassword.length < 6) {
        throw new HttpError(400, 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.');
      }
      if (optionalEmail && (!optionalEmail.includes('@') || optionalEmail.length < 5)) {
        throw new HttpError(400, 'صيغة البريد الإلكتروني غير صحيحة.');
      }

      const target = await db.prepare('SELECT * FROM users WHERE uid = ?').bind(targetUid).first<DbUserRow>();
      if (!target) throw new HttpError(404, 'الحساب غير موجود.');
      if (targetUid === actor.uid && (validRole !== 'admin' || validStatus !== 'active')) {
        throw new HttpError(400, 'لا يمكنك إيقاف حسابك الحالي أو سحب صلاحية الإدارة منه.');
      }
      if (target.role === 'admin' && (validRole !== 'admin' || validStatus !== 'active')) {
        const activeAdmins = await db
          .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND status = 'active'")
          .first<{ cnt: number }>();
        if (Number(activeAdmins?.cnt || 0) <= 1) {
          throw new HttpError(400, 'لا يمكن سحب صلاحية أو إيقاف آخر حساب مدير نشط في النظام.');
        }
      }
      const dup = await db
        .prepare('SELECT uid FROM users WHERE username = ? AND uid != ?')
        .bind(username, targetUid)
        .first();
      if (dup) throw new HttpError(400, 'اسم المستخدم مستخدم من حساب آخر.');

      const riyadh = getRiyadhParts();
      const nextEmail = optionalEmail || `${username}@artmoment.local`;
      const nextHash = newPassword ? await hashPasswordEdge(newPassword) : target.passwordHash;
      const shouldBumpTv = Boolean(newPassword) || target.role !== validRole || target.status !== validStatus;
      const nextTv = shouldBumpTv ? target.tokenVersion + 1 : target.tokenVersion;

      await db.batch([
        db
          .prepare(
            `UPDATE users SET
              fullName = ?, username = ?, email = ?, phone = ?, role = ?, specialty = ?,
              status = ?, passwordHash = ?, tokenVersion = ?, updatedAt = ?
             WHERE uid = ?`
          )
          .bind(
            fullName,
            username,
            nextEmail,
            phone,
            validRole,
            specialty,
            validStatus,
            nextHash,
            nextTv,
            riyadh.iso,
            targetUid
          ),
        activityLogStmt(db, {
          actor,
          actionType: 'staff_updated',
          summary: `تعديل بيانات حساب: ${fullName} (@${username}) — ${ROLE_AR[validRole]}`,
          previousValues: `${target.fullName} | @${target.username} | ${ROLE_AR[target.role]} | ${target.status}`,
          newValues: `${fullName} | @${username} | ${ROLE_AR[validRole]} | ${validStatus}${newPassword ? ' | تم تحديث كلمة المرور' : ''}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      const updated = await db.prepare('SELECT * FROM users WHERE uid = ?').bind(targetUid).first<DbUserRow>();
      return jsonResponse({ user: toPublicUser(updated!) });
    }

    if (userMatch && method === 'DELETE') {
      requireAdmin(actor);
      const targetUid = sanitizeText(decodeURIComponent(userMatch[1]), 128);
      const target = await db.prepare('SELECT * FROM users WHERE uid = ?').bind(targetUid).first<DbUserRow>();
      if (!target) throw new HttpError(404, 'الحساب غير موجود.');
      if (targetUid === actor.uid) throw new HttpError(400, 'لا يمكنك حذف حسابك الذي تستخدمه حالياً.');
      if (target.role === 'admin' && target.status === 'active') {
        const activeAdmins = await db
          .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND status = 'active'")
          .first<{ cnt: number }>();
        if (Number(activeAdmins?.cnt || 0) <= 1) {
          throw new HttpError(400, 'لا يمكن حذف آخر حساب مدير نشط في النظام.');
        }
      }

      const [linkedTasks, linkedPayments] = await Promise.all([
        db.prepare('SELECT COUNT(*) as cnt FROM tasks WHERE assigneeId = ?').bind(targetUid).first<{ cnt: number }>(),
        db.prepare('SELECT COUNT(*) as cnt FROM payments WHERE recipientId = ?').bind(targetUid).first<{ cnt: number }>(),
      ]);
      if (Number(linkedTasks?.cnt || 0) > 0 || Number(linkedPayments?.cnt || 0) > 0) {
        throw new HttpError(
          400,
          'لا يمكن حذف حساب مرتبط بمهام أو حركات مالية؛ يمكنك استخدام زر «إيقاف» للحفاظ على دقة السجلات المحاسبية.'
        );
      }

      const riyadh = getRiyadhParts();
      await db.batch([
        db.prepare('DELETE FROM users WHERE uid = ?').bind(targetUid),
        activityLogStmt(db, {
          actor,
          actionType: 'staff_deleted',
          summary: `حذف حساب ${ROLE_AR[target.role]}: ${target.fullName} (@${target.username})`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);
      return jsonResponse({ deleted: true });
    }

    // ----------------------------------------------------------------
    // Settings
    // ----------------------------------------------------------------
    if (method === 'PUT' && path === '/settings') {
      requireAdmin(actor);
      const body = await readJsonBody(request);
      const studioName = sanitizeText(body.studioName, 120) || 'ART MOMENT';
      const cleanList = (arr: unknown, maxLen: number, limit: number, fallback: string[]) => {
        if (!Array.isArray(arr)) return fallback;
        const cleaned = arr.slice(0, limit).map((i) => sanitizeText(i, maxLen)).filter(Boolean);
        return cleaned.length > 0 ? cleaned : fallback;
      };
      const specialties = cleanList(body.specialties, 80, 30, DEFAULT_SPECIALTIES);
      const taskTypes = cleanList(body.taskTypes, 100, 30, DEFAULT_TASK_TYPES);
      const packageTypes = cleanList(body.packageTypes, 120, 30, DEFAULT_PACKAGE_TYPES);
      const paymentMethods = cleanList(body.paymentMethods, 60, 20, DEFAULT_PAYMENT_METHODS);
      const taskSegments = cleanList(body.taskSegments, 80, 30, DEFAULT_TASK_SEGMENTS);
      const taskDeliveryRules = sanitizeTaskDeliveryRules(body.taskDeliveryRules, taskTypes);

      await db
        .prepare(
          `INSERT INTO settings (id, studioName, specialties, taskTypes, packageTypes, paymentMethods, taskSegments, taskDeliveryRules, updatedAt)
           VALUES ('global', ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             studioName = excluded.studioName,
             specialties = excluded.specialties,
             taskTypes = excluded.taskTypes,
             packageTypes = excluded.packageTypes,
             paymentMethods = excluded.paymentMethods,
             taskSegments = excluded.taskSegments,
             taskDeliveryRules = excluded.taskDeliveryRules,
             updatedAt = excluded.updatedAt`
        )
        .bind(
          studioName.length >= 2 ? studioName : 'ART MOMENT',
          JSON.stringify(specialties),
          JSON.stringify(taskTypes),
          JSON.stringify(packageTypes),
          JSON.stringify(paymentMethods),
          JSON.stringify(taskSegments),
          JSON.stringify(taskDeliveryRules),
          new Date().toISOString()
        )
        .run();

      return jsonResponse({ settings: await getSettingsRow(db) });
    }

    // ----------------------------------------------------------------
    // Orders
    // ----------------------------------------------------------------
    if (method === 'POST' && path === '/orders') {
      requireAdmin(actor);
      const body = await readJsonBody(request);
      const customerName = sanitizeText(body.customerName, 120);
      const customerPhone = sanitizeText(body.customerPhone, 30);
      const groomName = sanitizeText(body.groomName, 120);
      const coordinatorName = sanitizeText(body.coordinatorName ?? body.brideName, 120) || null;
      const coordinatorPhone = sanitizeText(body.coordinatorPhone, 30) || null;
      const eventType = sanitizeText(body.eventType, 80);
      const weddingDate = sanitizeText(body.weddingDate, 20);
      const weddingTime = sanitizeText(body.weddingTime, 20);
      const eventLocation = sanitizeText(body.eventLocation, 200);
      const packageType = sanitizeText(body.packageType, 120);
      const packageDescription = sanitizeText(body.packageDescription, 2000) || null;
      const agreedDeliveryDate = sanitizeText(body.agreedDeliveryDate, 20);
      const agreedDeliveryTime = sanitizeText(body.agreedDeliveryTime, 20);
      const adminNotes = sanitizeText(body.adminNotes, 2000) || null;

      if (customerName.length < 2) throw new HttpError(400, 'يجب أن يتكون اسم العميل من حرفين على الأقل.');
      if (customerPhone.length < 5) throw new HttpError(400, 'يرجى إدخال رقم جوال عميل صحيح.');
      if (groomName.length < 2) throw new HttpError(400, 'يجب أن يتكون اسم العريس من حرفين على الأقل.');
      if (eventLocation.length < 2) throw new HttpError(400, 'يرجى إدخال موقع المناسبة.');

      const total = Math.max(0, Number(body.packageTotal) || 0);
      const paid = Math.min(total, Math.max(0, Number(body.clientPaidAmount) || 0));
      const remaining = Number((total - paid).toFixed(2));
      const riyadh = getRiyadhParts();

      const counterRow = await db
        .prepare('SELECT nextNumber FROM counters WHERE id = ?')
        .bind('weddingOrders')
        .first<{ nextNumber: number }>();
      const nextNum = counterRow ? Number(counterRow.nextNumber) : 1;
      const formattedNum = `AM-${String(nextNum).padStart(4, '0')}`;
      const customerId = generateServerId('cust');
      const orderId = generateServerId('ord');

      await db.batch([
        db
          .prepare(
            `INSERT INTO counters (id, nextNumber, updatedAt)
             VALUES ('weddingOrders', ?, ?)
             ON CONFLICT(id) DO UPDATE SET nextNumber = excluded.nextNumber, updatedAt = excluded.updatedAt`
          )
          .bind(nextNum + 1, riyadh.iso),
        db
          .prepare(`INSERT INTO customers (id, fullName, phone, createdBy, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)`)
          .bind(customerId, customerName, customerPhone, actor.uid, riyadh.iso, riyadh.iso),
        db
          .prepare(
            `INSERT INTO weddingOrders (
              id, orderNumber, customerId, customerName, customerPhone, groomName, brideName,
              coordinatorName, coordinatorPhone,
              eventType, weddingDate, weddingTime, eventLocation, packageType, packageDescription,
              packageTotal, clientPaidAmount, clientRemainingAmount, agreedDeliveryDate, agreedDeliveryTime,
              adminNotes, clientDeliveryStatus, orderStatus, totalTasksCount, approvedTasksCount,
              createdBy, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_delivered', 'new', 0, 0, ?, ?, ?)`
          )
          .bind(
            orderId,
            formattedNum,
            customerId,
            customerName,
            customerPhone,
            groomName,
            coordinatorName,
            coordinatorName,
            coordinatorPhone,
            eventType,
            weddingDate,
            weddingTime,
            eventLocation,
            packageType,
            packageDescription,
            total,
            paid,
            remaining,
            agreedDeliveryDate,
            agreedDeliveryTime,
            adminNotes,
            actor.uid,
            riyadh.iso,
            riyadh.iso
          ),
        activityLogStmt(db, {
          actor,
          actionType: 'order_created',
          orderId,
          orderNumber: formattedNum,
          summary: `إنشاء طلب زواج جديد ${formattedNum} للعريس ${groomName}`,
          newValues: `قيمة الباقة: ${total} ر.س | المستلم: ${paid} ر.س`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      return jsonResponse({ orderId, orderNumber: formattedNum }, 201);
    }

    const orderDeliveriesMatch = path.match(/^\/orders\/([^/]+)\/deliveries$/);
    if (orderDeliveriesMatch && method === 'GET') {
      requireAdmin(actor);
      const orderId = sanitizeText(decodeURIComponent(orderDeliveriesMatch[1]), 128);
      const res = await db
        .prepare('SELECT * FROM deliveries WHERE orderId = ? ORDER BY riyadhTimestamp DESC LIMIT 100')
        .bind(orderId)
        .all();
      return jsonResponse({ deliveries: res.results });
    }

    const orderDeliveryMatch = path.match(/^\/orders\/([^/]+)\/delivery$/);
    if (orderDeliveryMatch && method === 'POST') {
      requireAdmin(actor);
      const orderId = sanitizeText(decodeURIComponent(orderDeliveryMatch[1]), 128);
      const body = await readJsonBody(request);
      const status = body.status;
      if (status !== 'not_delivered' && status !== 'ready_for_delivery' && status !== 'delivered') {
        throw new HttpError(400, 'حالة التسليم غير صالحة.');
      }
      const responsible = sanitizeText(body.responsibleName, 120) || actor.fullName;
      const notes = sanitizeText(body.notes, 1500) || null;
      const riyadh = getRiyadhParts();

      const order = await db
        .prepare('SELECT * FROM weddingOrders WHERE id = ?')
        .bind(orderId)
        .first<{
          id: string;
          orderNumber: string;
          totalTasksCount: number;
          approvedTasksCount: number;
          actualClientDeliveryDate: string | null;
          actualClientDeliveryTime: string | null;
        }>();
      if (!order) throw new HttpError(404, 'الطلب غير موجود.');

      if (
        status === 'delivered' &&
        (order.totalTasksCount === 0 || order.approvedTasksCount < order.totalTasksCount)
      ) {
        throw new HttpError(
          400,
          'لا يمكن تسجيل التسليم النهائي للعميل وإكمال الطلب قبل إضافة واعتماد جميع المهام المطلوبة.'
        );
      }

      const orderStatus =
        status === 'delivered'
          ? 'completed'
          : order.approvedTasksCount >= order.totalTasksCount && order.totalTasksCount > 0
            ? 'ready_for_client'
            : 'in_progress';

      await db.batch([
        db
          .prepare(
            `UPDATE weddingOrders SET
              clientDeliveryStatus = ?, clientDeliveryResponsible = ?, orderStatus = ?,
              actualClientDeliveryDate = ?, actualClientDeliveryTime = ?, clientDeliveryNotes = ?, updatedAt = ?
             WHERE id = ?`
          )
          .bind(
            status,
            responsible,
            orderStatus,
            status === 'delivered' ? riyadh.date : order.actualClientDeliveryDate,
            status === 'delivered' ? riyadh.time : order.actualClientDeliveryTime,
            notes,
            riyadh.iso,
            orderId
          ),
        activityLogStmt(db, {
          actor,
          actionType: 'client_delivery_updated',
          orderId,
          orderNumber: order.orderNumber,
          summary: `تحديث حالة التسليم النهائي للعميل للطلب ${order.orderNumber} إلى: ${status === 'delivered' ? 'تم التسليم للعميل' : status === 'ready_for_delivery' ? 'جاهز للتسليم' : 'لم يتم التسليم'}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      return jsonResponse({ ok: true });
    }

    const orderMatch = path.match(/^\/orders\/([^/]+)$/);
    if (orderMatch && method === 'PATCH') {
      requireAdmin(actor);
      const orderId = sanitizeText(decodeURIComponent(orderMatch[1]), 128);
      const body = await readJsonBody(request);
      const order = await db.prepare('SELECT * FROM weddingOrders WHERE id = ?').bind(orderId).first<Record<string, unknown>>();
      if (!order) throw new HttpError(404, 'الطلب غير موجود.');

      const riyadh = getRiyadhParts();
      const customerName = sanitizeText(body.customerName ?? order.customerName, 120);
      const customerPhone = sanitizeText(body.customerPhone ?? order.customerPhone, 30);
      const groomName = sanitizeText(body.groomName ?? order.groomName, 120);
      const coordinatorName =
        sanitizeText(body.coordinatorName ?? body.brideName ?? order.coordinatorName ?? order.brideName, 120) ||
        null;
      const coordinatorPhone =
        sanitizeText(body.coordinatorPhone ?? order.coordinatorPhone, 30) || null;
      const eventType = sanitizeText(body.eventType ?? order.eventType, 80);
      const weddingDate = sanitizeText(body.weddingDate ?? order.weddingDate, 20);
      const weddingTime = sanitizeText(body.weddingTime ?? order.weddingTime, 20);
      const eventLocation = sanitizeText(body.eventLocation ?? order.eventLocation, 200);
      const packageType = sanitizeText(body.packageType ?? order.packageType, 120);
      const packageDescription =
        sanitizeText(body.packageDescription ?? order.packageDescription, 2000) || null;
      const total = Math.max(0, Number(body.packageTotal ?? order.packageTotal));
      const paid = Math.min(total, Math.max(0, Number(body.clientPaidAmount ?? order.clientPaidAmount)));
      const remaining = Number((total - paid).toFixed(2));
      const agreedDeliveryDate = sanitizeText(body.agreedDeliveryDate ?? order.agreedDeliveryDate, 20);
      const agreedDeliveryTime = sanitizeText(body.agreedDeliveryTime ?? order.agreedDeliveryTime, 20);
      const adminNotes = sanitizeText(body.adminNotes ?? order.adminNotes, 2000) || null;

      if (customerName.length < 2) throw new HttpError(400, 'يجب أن يتكون اسم العميل من حرفين على الأقل.');
      if (customerPhone.length < 5) throw new HttpError(400, 'يرجى إدخال رقم جوال عميل صحيح.');
      if (groomName.length < 2) throw new HttpError(400, 'يجب أن يتكون اسم العريس من حرفين على الأقل.');
      if (eventLocation.length < 2) throw new HttpError(400, 'يرجى إدخال موقع المناسبة.');

      await db.batch([
        db
          .prepare(
            `UPDATE weddingOrders SET
              customerName = ?, customerPhone = ?, groomName = ?, brideName = ?,
              coordinatorName = ?, coordinatorPhone = ?,
              eventType = ?, weddingDate = ?, weddingTime = ?, eventLocation = ?,
              packageType = ?, packageDescription = ?,
              packageTotal = ?, clientPaidAmount = ?, clientRemainingAmount = ?,
              agreedDeliveryDate = ?, agreedDeliveryTime = ?, adminNotes = ?, updatedAt = ?
             WHERE id = ?`
          )
          .bind(
            customerName,
            customerPhone,
            groomName,
            coordinatorName,
            coordinatorName,
            coordinatorPhone,
            eventType,
            weddingDate,
            weddingTime,
            eventLocation,
            packageType,
            packageDescription,
            total,
            paid,
            remaining,
            agreedDeliveryDate,
            agreedDeliveryTime,
            adminNotes,
            riyadh.iso,
            orderId
          ),
        db
          .prepare(
            `UPDATE tasks SET
              groomName = ?, eventType = ?, packageType = ?, weddingDate = ?, weddingTime = ?,
              eventLocation = ?, clientDeliveryDate = ?, clientDeliveryTime = ?, updatedAt = ?
             WHERE orderId = ?`
          )
          .bind(
            groomName,
            eventType,
            packageType,
            weddingDate,
            weddingTime,
            eventLocation,
            agreedDeliveryDate,
            agreedDeliveryTime,
            riyadh.iso,
            orderId
          ),
        activityLogStmt(db, {
          actor,
          actionType: 'order_updated',
          orderId,
          orderNumber: String(order.orderNumber),
          summary: `تعديل بيانات الطلب ${String(order.orderNumber)}`,
          previousValues: `الإجمالي: ${String(order.packageTotal)} | المستلم: ${String(order.clientPaidAmount)}`,
          newValues: `الإجمالي: ${total} | المستلم: ${paid}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);
      return jsonResponse({ ok: true });
    }

    if (orderMatch && method === 'DELETE') {
      requireAdmin(actor);
      const orderId = sanitizeText(decodeURIComponent(orderMatch[1]), 128);
      const order = await db
        .prepare('SELECT * FROM weddingOrders WHERE id = ?')
        .bind(orderId)
        .first<Record<string, unknown>>();
      if (!order) throw new HttpError(404, 'الطلب غير موجود.');

      const payCount = await db
        .prepare('SELECT COUNT(*) as cnt FROM payments WHERE orderId = ?')
        .bind(orderId)
        .first<{ cnt: number }>();
      if (Number(payCount?.cnt || 0) > 0) {
        throw new HttpError(
          400,
          'لا يمكن حذف طلب مرتبط بحركات صرف مالية مسجلة؛ حفاظاً على دقة السجلات المحاسبية.'
        );
      }

      const riyadh = getRiyadhParts();
      await db.batch([
        db.prepare('UPDATE purchases SET orderId = NULL, orderNumber = NULL WHERE orderId = ?').bind(orderId),
        db.prepare('DELETE FROM deliveries WHERE orderId = ?').bind(orderId),
        db.prepare('DELETE FROM tasks WHERE orderId = ?').bind(orderId),
        db.prepare('DELETE FROM weddingOrders WHERE id = ?').bind(orderId),
        activityLogStmt(db, {
          actor,
          actionType: 'order_deleted',
          orderId,
          orderNumber: String(order.orderNumber),
          summary: `حذف الطلب ${String(order.orderNumber)} (${String(order.groomName)}) والمهام المرتبطة به`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);
      return jsonResponse({ deleted: true });
    }

    // ----------------------------------------------------------------
    // Tasks
    // ----------------------------------------------------------------
    if (method === 'POST' && path === '/tasks') {
      requireAdmin(actor);
      const body = await readJsonBody(request);
      const orderId = sanitizeText(body.orderId, 128);
      const assigneeId = sanitizeText(body.assigneeId, 128);
      const taskType = sanitizeText(body.taskType, 100);
      const segments = parseSegmentsValue(body.segments);
      const description = sanitizeText(body.description, 2000) || null;
      const assignedDate = sanitizeText(body.assignedDate, 20);
      const startDate = sanitizeText(body.startDate, 20);
      const dueDate = sanitizeText(body.dueDate, 20);
      const dueTime = sanitizeText(body.dueTime, 20);
      const dueDateMode = body.dueDateMode === 'auto' ? 'auto' : 'manual';
      const agreed = Math.max(0, Number(body.agreedAmount) || 0);
      const adminNotes = sanitizeText(body.adminNotes, 2000) || null;
      if (taskType.length < 2) throw new HttpError(400, 'يرجى تحديد نوع المهمة.');

      const [order, assignee] = await Promise.all([
        db.prepare('SELECT * FROM weddingOrders WHERE id = ?').bind(orderId).first<Record<string, unknown>>(),
        db.prepare('SELECT * FROM users WHERE uid = ?').bind(assigneeId).first<DbUserRow>(),
      ]);
      if (!order) throw new HttpError(404, 'الطلب غير موجود.');
      if (!assignee || assignee.status !== 'active') {
        throw new HttpError(400, 'الموظف أو المتعاون غير موجود أو موقوف.');
      }
      if (assignee.role === 'admin') throw new HttpError(400, 'يجب إسناد المهمة إلى موظف أو متعاون.');

      const riyadh = getRiyadhParts();
      const id = generateServerId('task');
      const paymentStatus = agreed === 0 ? 'paid' : 'unpaid';
      const newTotal = Number(order.totalTasksCount || 0) + 1;
      const nextClientDeliveryStatus =
        order.clientDeliveryStatus === 'ready_for_delivery' ? 'not_delivered' : String(order.clientDeliveryStatus);

      await db.batch([
        db
          .prepare(
            `INSERT INTO tasks (
              id, orderId, orderNumber, groomName, eventType, packageType,
              weddingDate, weddingTime, eventLocation, clientDeliveryDate, clientDeliveryTime,
              taskType, assigneeId, assigneeName, assigneeRole, segments, description,
              assignedDate, startDate, dueDate, dueTime, dueDateMode,
              agreedAmount, paidAmount, remainingAmount, paymentStatus, status,
              adminNotes, createdBy, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'new', ?, ?, ?, ?)`
          )
          .bind(
            id,
            orderId,
            String(order.orderNumber),
            String(order.groomName),
            String(order.eventType),
            String(order.packageType),
            String(order.weddingDate),
            String(order.weddingTime),
            String(order.eventLocation),
            String(order.agreedDeliveryDate),
            String(order.agreedDeliveryTime),
            taskType,
            assignee.uid,
            assignee.fullName,
            assignee.role,
            JSON.stringify(segments),
            description,
            assignedDate,
            startDate,
            dueDate,
            dueTime,
            dueDateMode,
            agreed,
            agreed,
            paymentStatus,
            adminNotes,
            actor.uid,
            riyadh.iso,
            riyadh.iso
          ),
        db
          .prepare(
            `UPDATE weddingOrders SET totalTasksCount = ?, orderStatus = 'in_progress', clientDeliveryStatus = ?, updatedAt = ? WHERE id = ?`
          )
          .bind(newTotal, nextClientDeliveryStatus, riyadh.iso, orderId),
        activityLogStmt(db, {
          actor,
          actionType: 'task_assigned',
          orderId,
          orderNumber: String(order.orderNumber),
          taskId: id,
          taskTitle: taskType,
          summary: `إسناد مهمة "${taskType}" إلى ${assignee.fullName} بمستحق ${agreed} ر.س${segments.length ? ` (الفقرات: ${segments.join('، ')})` : ''}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      return jsonResponse({ taskId: id }, 201);
    }

    const taskMatch = path.match(/^\/tasks\/([^/]+)$/);
    if (taskMatch && method === 'PATCH') {
      requireAdmin(actor);
      const taskId = sanitizeText(decodeURIComponent(taskMatch[1]), 128);
      const body = await readJsonBody(request);
      const task = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first<Record<string, unknown>>();
      if (!task) throw new HttpError(404, 'المهمة غير موجودة.');

      const taskType = sanitizeText(body.taskType ?? task.taskType, 100);
      if (taskType.length < 2) throw new HttpError(400, 'يرجى تحديد نوع المهمة.');

      const assigneeId = sanitizeText(body.assigneeId ?? task.assigneeId, 128);
      const assignee = await db.prepare('SELECT * FROM users WHERE uid = ?').bind(assigneeId).first<DbUserRow>();
      if (!assignee || assignee.status !== 'active') {
        throw new HttpError(400, 'الموظف أو المتعاون غير موجود أو موقوف.');
      }
      if (assignee.role === 'admin') {
        throw new HttpError(400, 'يجب إسناد المهمة إلى موظف أو متعاون.');
      }

      const segments =
        body.segments !== undefined
          ? parseSegmentsValue(body.segments)
          : parseSegmentsValue(task.segments);
      const description = sanitizeText(body.description ?? task.description, 2000) || null;
      const assignedDate = sanitizeText(body.assignedDate ?? task.assignedDate, 20);
      const startDate = sanitizeText(body.startDate ?? task.startDate, 20);
      const dueDate = sanitizeText(body.dueDate ?? task.dueDate, 20);
      const dueTime = sanitizeText(body.dueTime ?? task.dueTime, 20);
      const dueDateMode =
        body.dueDateMode === 'auto' || body.dueDateMode === 'manual'
          ? body.dueDateMode
          : task.dueDateMode === 'auto'
            ? 'auto'
            : 'manual';
      const safeAgreed = Math.max(0, Number(body.agreedAmount ?? task.agreedAmount) || 0);
      const paidAmount = Number(task.paidAmount || 0);
      if (safeAgreed < paidAmount) {
        throw new HttpError(400, 'لا يمكن تقليص قيمة المستحق لأقل من المبلغ المصروف فعلياً.');
      }
      const newRemaining = Number((safeAgreed - paidAmount).toFixed(2));
      const paymentStatus = newRemaining <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
      const adminNotes = sanitizeText(body.adminNotes ?? task.adminNotes, 2000) || null;
      const riyadh = getRiyadhParts();

      await db.batch([
        db
          .prepare(
            `UPDATE tasks SET
              taskType = ?, assigneeId = ?, assigneeName = ?, assigneeRole = ?,
              segments = ?, description = ?, assignedDate = ?, startDate = ?,
              dueDate = ?, dueTime = ?, dueDateMode = ?, agreedAmount = ?, remainingAmount = ?,
              paymentStatus = ?, adminNotes = ?, updatedAt = ?
             WHERE id = ?`
          )
          .bind(
            taskType,
            assignee.uid,
            assignee.fullName,
            assignee.role,
            JSON.stringify(segments),
            description,
            assignedDate,
            startDate,
            dueDate,
            dueTime,
            dueDateMode,
            safeAgreed,
            newRemaining,
            paymentStatus,
            adminNotes,
            riyadh.iso,
            taskId
          ),
        activityLogStmt(db, {
          actor,
          actionType: 'task_updated',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: taskType,
          summary: `تعديل المهمة "${taskType}" (${assignee.fullName}) — المستحق: ${safeAgreed} ر.س`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      return jsonResponse({ ok: true });
    }

    if (taskMatch && method === 'DELETE') {
      requireAdmin(actor);
      const taskId = sanitizeText(decodeURIComponent(taskMatch[1]), 128);
      const task = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first<Record<string, unknown>>();
      if (!task) throw new HttpError(404, 'المهمة غير موجودة.');

      const payCount = await db
        .prepare('SELECT COUNT(*) as cnt FROM payments WHERE taskId = ?')
        .bind(taskId)
        .first<{ cnt: number }>();
      if (Number(task.paidAmount || 0) > 0 || Number(payCount?.cnt || 0) > 0) {
        throw new HttpError(
          400,
          'لا يمكن حذف مهمة مرتبطة بعمليات صرف مالية مسجلة؛ حفاظاً على دقة السجلات المحاسبية.'
        );
      }

      const orderId = String(task.orderId);
      const riyadh = getRiyadhParts();
      await db.batch([
        db.prepare('DELETE FROM deliveries WHERE taskId = ?').bind(taskId),
        db.prepare('DELETE FROM tasks WHERE id = ?').bind(taskId),
      ]);

      const order = await db
        .prepare('SELECT * FROM weddingOrders WHERE id = ?')
        .bind(orderId)
        .first<Record<string, unknown>>();
      if (order) {
        const counts = await db
          .prepare(
            `SELECT COUNT(*) as totalCnt,
                    SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approvedCnt
             FROM tasks WHERE orderId = ?`
          )
          .bind(orderId)
          .first<{ totalCnt: number; approvedCnt: number | null }>();
        const totalCnt = Number(counts?.totalCnt || 0);
        const approvedCnt = Number(counts?.approvedCnt || 0);
        const allApproved = totalCnt > 0 && approvedCnt >= totalCnt;
        const nextDeliveryStatus =
          order.clientDeliveryStatus === 'delivered'
            ? 'delivered'
            : allApproved
              ? 'ready_for_delivery'
              : 'not_delivered';
        const nextOrderStatus =
          totalCnt === 0
            ? 'new'
            : order.clientDeliveryStatus === 'delivered' && allApproved
              ? 'completed'
              : allApproved
                ? 'ready_for_client'
                : 'in_progress';

        await db
          .prepare(
            `UPDATE weddingOrders SET totalTasksCount = ?, approvedTasksCount = ?, clientDeliveryStatus = ?, orderStatus = ?, updatedAt = ? WHERE id = ?`
          )
          .bind(totalCnt, approvedCnt, nextDeliveryStatus, nextOrderStatus, riyadh.iso, orderId)
          .run();
      }

      await activityLogStmt(db, {
        actor,
        actionType: 'task_deleted',
        orderId,
        orderNumber: String(task.orderNumber),
        taskId,
        taskTitle: String(task.taskType),
        summary: `حذف المهمة "${String(task.taskType)}" (${String(task.assigneeName)}) من الطلب ${String(task.orderNumber)}`,
        riyadhTimestamp: riyadh.display,
        nowIso: riyadh.iso,
      }).run();

      return jsonResponse({ deleted: true });
    }

    const taskCompMatch = path.match(/^\/tasks\/([^/]+)\/compensation$/);
    if (taskCompMatch && method === 'PATCH') {
      requireAdmin(actor);
      const taskId = sanitizeText(decodeURIComponent(taskCompMatch[1]), 128);
      const body = await readJsonBody(request);
      const safeAgreed = Math.max(0, Number(body.agreedAmount) || 0);
      const task = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first<Record<string, unknown>>();
      if (!task) throw new HttpError(404, 'المهمة غير موجودة.');
      const paidAmount = Number(task.paidAmount || 0);
      if (safeAgreed < paidAmount) {
        throw new HttpError(400, 'لا يمكن تقليص قيمة المستحق لأقل من المبلغ المصروف فعلياً.');
      }
      const newRemaining = Number((safeAgreed - paidAmount).toFixed(2));
      const paymentStatus = newRemaining <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
      const riyadh = getRiyadhParts();

      await db.batch([
        db
          .prepare('UPDATE tasks SET agreedAmount = ?, remainingAmount = ?, paymentStatus = ?, updatedAt = ? WHERE id = ?')
          .bind(safeAgreed, newRemaining, paymentStatus, riyadh.iso, taskId),
        activityLogStmt(db, {
          actor,
          actionType: 'compensation_updated',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: String(task.taskType),
          summary: `تعديل المستحق المالي لمهمة ${String(task.taskType)} (${String(task.assigneeName)})`,
          previousValues: `${String(task.agreedAmount)} ر.س`,
          newValues: `${safeAgreed} ر.س`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);
      return jsonResponse({ ok: true });
    }

    const taskActionMatch = path.match(/^\/tasks\/([^/]+)\/(receive|start|note|deliver|approve|revise)$/);
    if (taskActionMatch && method === 'POST') {
      const taskId = sanitizeText(decodeURIComponent(taskActionMatch[1]), 128);
      const action = taskActionMatch[2];
      const task = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first<Record<string, unknown>>();
      if (!task) throw new HttpError(404, 'المهمة غير موجودة.');
      const riyadh = getRiyadhParts();
      const body = await readJsonBody(request);

      if (action === 'receive' || action === 'start' || action === 'note' || action === 'deliver') {
        if (task.assigneeId !== actor.uid) throw new HttpError(403, 'هذه المهمة غير مسندة لحسابك الحالي.');
        if (task.status === 'approved') throw new HttpError(400, 'تم اعتماد هذه المهمة مسبقاً ولا يمكن تعديلها.');

        if (action === 'receive') {
          await db.batch([
            db
              .prepare("UPDATE tasks SET status = 'received', receivedAtServer = ?, updatedAt = ? WHERE id = ?")
              .bind(riyadh.display, riyadh.iso, taskId),
            activityLogStmt(db, {
              actor,
              actionType: 'task_received',
              orderId: String(task.orderId),
              orderNumber: String(task.orderNumber),
              taskId,
              taskTitle: String(task.taskType),
              summary: `استلام المهمة "${String(task.taskType)}" للطلب ${String(task.orderNumber)}`,
              riyadhTimestamp: riyadh.display,
              nowIso: riyadh.iso,
            }),
          ]);
          return jsonResponse({ ok: true });
        }

        if (action === 'start') {
          await db.batch([
            db
              .prepare("UPDATE tasks SET status = 'in_progress', startedAtServer = ?, updatedAt = ? WHERE id = ?")
              .bind(riyadh.display, riyadh.iso, taskId),
            activityLogStmt(db, {
              actor,
              actionType: 'task_started',
              orderId: String(task.orderId),
              orderNumber: String(task.orderNumber),
              taskId,
              taskTitle: String(task.taskType),
              summary: `بدء تنفيذ المهمة "${String(task.taskType)}" للطلب ${String(task.orderNumber)}`,
              riyadhTimestamp: riyadh.display,
              nowIso: riyadh.iso,
            }),
          ]);
          return jsonResponse({ ok: true });
        }

        if (action === 'note') {
          const note = sanitizeText(body.note, 2000);
          if (!note) throw new HttpError(400, 'يرجى كتابة نص الملاحظة قبل الحفظ.');
          await db.batch([
            db.prepare('UPDATE tasks SET assigneeNotes = ?, updatedAt = ? WHERE id = ?').bind(note, riyadh.iso, taskId),
            activityLogStmt(db, {
              actor,
              actionType: 'task_note_added',
              orderId: String(task.orderId),
              orderNumber: String(task.orderNumber),
              taskId,
              taskTitle: String(task.taskType),
              summary: `إضافة ملاحظة على المهمة "${String(task.taskType)}"`,
              newValues: sanitizeText(note, 500),
              riyadhTimestamp: riyadh.display,
              nowIso: riyadh.iso,
            }),
          ]);
          return jsonResponse({ ok: true });
        }

        const cleanNotes = sanitizeText(body.notes, 2000) || null;
        await db.batch([
          db
            .prepare(
              `UPDATE tasks SET
                status = 'awaiting_review', actualDeliveryDate = ?, actualDeliveryTime = ?,
                deliveredAtServer = ?, assigneeNotes = COALESCE(?, assigneeNotes), updatedAt = ?
               WHERE id = ?`
            )
            .bind(riyadh.date, riyadh.time, riyadh.display, cleanNotes, riyadh.iso, taskId),
          db
            .prepare(
              `INSERT INTO deliveries (
                id, orderId, orderNumber, taskId, taskType, assigneeId, assigneeName,
                action, actualDeliveryDate, actualDeliveryTime, riyadhTimestamp, notes,
                actorId, actorName, createdAt
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              generateServerId('del'),
              String(task.orderId),
              String(task.orderNumber),
              taskId,
              String(task.taskType),
              String(task.assigneeId),
              String(task.assigneeName),
              riyadh.date,
              riyadh.time,
              riyadh.display,
              cleanNotes ? sanitizeText(cleanNotes, 1500) : null,
              actor.uid,
              actor.fullName,
              riyadh.iso
            ),
          activityLogStmt(db, {
            actor,
            actionType: 'delivery_submitted',
            orderId: String(task.orderId),
            orderNumber: String(task.orderNumber),
            taskId,
            taskTitle: String(task.taskType),
            summary: `تسجيل تسليم المواد لمهمة "${String(task.taskType)}" بتوقيت الرياض (${riyadh.date} ${riyadh.time})`,
            riyadhTimestamp: riyadh.display,
            nowIso: riyadh.iso,
          }),
        ]);
        return jsonResponse({ date: riyadh.date, time: riyadh.time });
      }

      // Admin actions: approve / revise
      requireAdmin(actor);
      const order = await db
        .prepare('SELECT * FROM weddingOrders WHERE id = ?')
        .bind(String(task.orderId))
        .first<Record<string, unknown>>();
      if (!order) throw new HttpError(404, 'الطلب غير موجود.');

      if (action === 'approve') {
        const adminNotes = sanitizeText(body.adminNotes, 2000) || null;
        const wasApproved = task.status === 'approved';
        const newApprovedCount = wasApproved
          ? Number(order.approvedTasksCount || 0)
          : Number(order.approvedTasksCount || 0) + 1;
        const totalTasks = Number(order.totalTasksCount || 0);
        const allApproved = totalTasks > 0 && newApprovedCount >= totalTasks;
        const nextDeliveryStatus =
          order.clientDeliveryStatus === 'delivered'
            ? 'delivered'
            : allApproved
              ? 'ready_for_delivery'
              : 'not_delivered';
        const nextOrderStatus =
          order.clientDeliveryStatus === 'delivered' && allApproved
            ? 'completed'
            : allApproved
              ? 'ready_for_client'
              : 'in_progress';

        await db.batch([
          db
            .prepare(
              `UPDATE tasks SET status = 'approved', approvedAtServer = ?, adminNotes = COALESCE(?, adminNotes), updatedAt = ? WHERE id = ?`
            )
            .bind(riyadh.display, adminNotes, riyadh.iso, taskId),
          db
            .prepare(
              `UPDATE weddingOrders SET approvedTasksCount = ?, clientDeliveryStatus = ?, orderStatus = ?, updatedAt = ? WHERE id = ?`
            )
            .bind(newApprovedCount, nextDeliveryStatus, nextOrderStatus, riyadh.iso, String(order.id)),
          db
            .prepare(
              `INSERT INTO deliveries (
                id, orderId, orderNumber, taskId, taskType, assigneeId, assigneeName,
                action, riyadhTimestamp, notes, actorId, actorName, createdAt
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?)`
            )
            .bind(
              generateServerId('del'),
              String(task.orderId),
              String(task.orderNumber),
              taskId,
              String(task.taskType),
              String(task.assigneeId),
              String(task.assigneeName),
              riyadh.display,
              adminNotes ? sanitizeText(adminNotes, 1500) : null,
              actor.uid,
              actor.fullName,
              riyadh.iso
            ),
          activityLogStmt(db, {
            actor,
            actionType: 'task_approved',
            orderId: String(task.orderId),
            orderNumber: String(task.orderNumber),
            taskId,
            taskTitle: String(task.taskType),
            summary: `اعتماد المدير لتسليم مهمة "${String(task.taskType)}" (${String(task.assigneeName)})`,
            riyadhTimestamp: riyadh.display,
            nowIso: riyadh.iso,
          }),
        ]);
        return jsonResponse({ ok: true });
      }

      // revise
      const revisionNote = sanitizeText(body.revisionNote, 1500);
      if (!revisionNote) throw new HttpError(400, 'يرجى كتابة تفاصيل التعديل المطلوب.');
      const newDueDate = sanitizeText(body.newDueDate, 20) || String(task.dueDate);
      const newDueTime = sanitizeText(body.newDueTime, 20) || String(task.dueTime);
      const wasApproved = task.status === 'approved';
      const newApprovedCount = wasApproved
        ? Math.max(0, Number(order.approvedTasksCount || 1) - 1)
        : Number(order.approvedTasksCount || 0);
      const nextDelivery =
        order.clientDeliveryStatus === 'ready_for_delivery' ? 'not_delivered' : String(order.clientDeliveryStatus);

      await db.batch([
        db
          .prepare(
            `UPDATE tasks SET status = 'needs_revision', revisionNote = ?, revisionRequestedAtServer = ?, dueDate = ?, dueTime = ?, updatedAt = ? WHERE id = ?`
          )
          .bind(revisionNote, riyadh.display, newDueDate, newDueTime, riyadh.iso, taskId),
        db
          .prepare(
            `UPDATE weddingOrders SET approvedTasksCount = ?, orderStatus = 'in_progress', clientDeliveryStatus = ?, updatedAt = ? WHERE id = ?`
          )
          .bind(newApprovedCount, nextDelivery, riyadh.iso, String(order.id)),
        db
          .prepare(
            `INSERT INTO deliveries (
              id, orderId, orderNumber, taskId, taskType, assigneeId, assigneeName,
              action, riyadhTimestamp, notes, newDueDate, newDueTime, actorId, actorName, createdAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'revision_requested', ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            generateServerId('del'),
            String(task.orderId),
            String(task.orderNumber),
            taskId,
            String(task.taskType),
            String(task.assigneeId),
            String(task.assigneeName),
            riyadh.display,
            revisionNote,
            newDueDate,
            newDueTime,
            actor.uid,
            actor.fullName,
            riyadh.iso
          ),
        activityLogStmt(db, {
          actor,
          actionType: 'revision_requested',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: String(task.taskType),
          summary: `طلب تعديل على مهمة "${String(task.taskType)}" (${String(task.assigneeName)}): ${sanitizeText(revisionNote, 200)}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);
      return jsonResponse({ ok: true });
    }

    // ----------------------------------------------------------------
    // Payments
    // ----------------------------------------------------------------
    if (method === 'POST' && path === '/payments') {
      requireAdmin(actor);
      const body = await readJsonBody(request);
      const taskId = sanitizeText(body.taskId, 128);
      const requestedAmount = Number(Number(body.amount).toFixed(2));
      const paymentMethod = sanitizeText(body.paymentMethod, 60);
      const transferReference = sanitizeText(body.transferReference, 100) || null;
      const notes = sanitizeText(body.notes, 1000) || null;
      if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
        throw new HttpError(400, 'يجب أن يكون مبلغ الصرف أكبر من صفر.');
      }
      if (paymentMethod.length < 2) throw new HttpError(400, 'يرجى تحديد طريقة الدفع.');

      const task = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first<Record<string, unknown>>();
      if (!task) throw new HttpError(404, 'المهمة غير موجودة.');
      if (task.status !== 'approved') {
        throw new HttpError(400, 'لا يمكن صرف مستحقات مهمة قبل اعتماد المدير للتسليم.');
      }
      const currentRemaining = Number(task.remainingAmount || 0);
      if (requestedAmount > currentRemaining) {
        throw new HttpError(
          400,
          `المبلغ المطلوب (${requestedAmount} ر.س) يتجاوز الرصيد المتبقي (${currentRemaining} ر.س).`
        );
      }

      const riyadh = getRiyadhParts();
      const newPaid = Number((Number(task.paidAmount || 0) + requestedAmount).toFixed(2));
      const newRemaining = Number((Number(task.agreedAmount || 0) - newPaid).toFixed(2));
      const newPaymentStatus = newRemaining <= 0 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
      const randBytes = new Uint8Array(2);
      crypto.getRandomValues(randBytes);
      const receipt = `PAY-${riyadh.date.replace(/-/g, '')}-${toHex(randBytes).toUpperCase()}`;

      await db.batch([
        db
          .prepare(
            `INSERT INTO payments (
              id, receiptNumber, entryType, orderId, orderNumber, taskId, taskType,
              recipientId, recipientName, recipientRole, amount, paymentDate, paymentTime,
              paymentMethod, transferReference, notes, approvedById, approvedByName, createdAt
            ) VALUES (?, ?, 'disbursement', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            generateServerId('pay'),
            receipt,
            String(task.orderId),
            String(task.orderNumber),
            taskId,
            String(task.taskType),
            String(task.assigneeId),
            String(task.assigneeName),
            String(task.assigneeRole),
            requestedAmount,
            riyadh.date,
            riyadh.time,
            paymentMethod,
            transferReference,
            notes,
            actor.uid,
            actor.fullName,
            riyadh.iso
          ),
        db
          .prepare('UPDATE tasks SET paidAmount = ?, remainingAmount = ?, paymentStatus = ?, updatedAt = ? WHERE id = ?')
          .bind(newPaid, newRemaining, newPaymentStatus, riyadh.iso, taskId),
        activityLogStmt(db, {
          actor,
          actionType: 'payment_disbursed',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: String(task.taskType),
          summary: `صرف مبلغ ${requestedAmount} ر.س إلى ${String(task.assigneeName)} (${receipt})`,
          previousValues: `المتبقي: ${currentRemaining} ر.س`,
          newValues: `المصروف: ${newPaid} ر.س | المتبقي: ${newRemaining} ر.س`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      return jsonResponse({ receiptNumber: receipt }, 201);
    }

    const revMatch = path.match(/^\/payments\/([^/]+)\/reverse$/);
    if (revMatch && method === 'POST') {
      requireAdmin(actor);
      const paymentId = sanitizeText(decodeURIComponent(revMatch[1]), 128);
      const body = await readJsonBody(request);
      const reason = sanitizeText(body.reason, 1000);
      if (!reason) throw new HttpError(400, 'يرجى كتابة سبب التسوية والعكس المالي.');

      const orig = await db.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first<Record<string, unknown>>();
      if (!orig) throw new HttpError(404, 'عملية الصرف غير موجودة.');
      if (orig.entryType !== 'disbursement') throw new HttpError(400, 'يمكن عكس عمليات الصرف الأصلية فقط.');

      const existingRev = await db
        .prepare("SELECT id FROM payments WHERE entryType = 'reversal' AND relatedPaymentId = ?")
        .bind(paymentId)
        .first();
      if (existingRev) throw new HttpError(400, 'تمت تسوية وعكس هذه العملية مسبقاً.');

      const task = await db
        .prepare('SELECT * FROM tasks WHERE id = ?')
        .bind(String(orig.taskId))
        .first<Record<string, unknown>>();
      if (!task) throw new HttpError(404, 'المهمة المرتبطة غير موجودة.');

      const origAmount = Number(orig.amount || 0);
      const currentPaid = Number(task.paidAmount || 0);
      if (origAmount > currentPaid) {
        throw new HttpError(400, 'قيمة العكس تتجاوز إجمالي المبالغ المصروفة حالياً على المهمة.');
      }

      const riyadh = getRiyadhParts();
      const newPaid = Number((currentPaid - origAmount).toFixed(2));
      const newRemaining = Number((Number(task.agreedAmount || 0) - newPaid).toFixed(2));
      const newPaymentStatus = newRemaining <= 0 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
      const randBytes = new Uint8Array(2);
      crypto.getRandomValues(randBytes);
      const receipt = `REV-${riyadh.date.replace(/-/g, '')}-${toHex(randBytes).toUpperCase()}`;

      await db.batch([
        db
          .prepare(
            `INSERT INTO payments (
              id, receiptNumber, entryType, relatedPaymentId, orderId, orderNumber, taskId, taskType,
              recipientId, recipientName, recipientRole, amount, paymentDate, paymentTime,
              paymentMethod, notes, approvedById, approvedByName, createdAt
            ) VALUES (?, ?, 'reversal', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            generateServerId('rev'),
            receipt,
            paymentId,
            String(orig.orderId),
            String(orig.orderNumber),
            String(orig.taskId),
            String(orig.taskType),
            String(orig.recipientId),
            String(orig.recipientName),
            String(orig.recipientRole),
            -Math.abs(origAmount),
            riyadh.date,
            riyadh.time,
            String(orig.paymentMethod),
            sanitizeText(`تسوية وعكس عملية ${String(orig.receiptNumber)}: ${reason}`, 1000),
            actor.uid,
            actor.fullName,
            riyadh.iso
          ),
        db
          .prepare('UPDATE tasks SET paidAmount = ?, remainingAmount = ?, paymentStatus = ?, updatedAt = ? WHERE id = ?')
          .bind(newPaid, newRemaining, newPaymentStatus, riyadh.iso, String(orig.taskId)),
        activityLogStmt(db, {
          actor,
          actionType: 'payment_reversed',
          orderId: String(orig.orderId),
          orderNumber: String(orig.orderNumber),
          taskId: String(orig.taskId),
          taskTitle: String(orig.taskType),
          summary: `تسوية وعكس صرف ${String(orig.receiptNumber)} بمبلغ ${origAmount} ر.س (${reason})`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      return jsonResponse({ receiptNumber: receipt }, 201);
    }

    // ----------------------------------------------------------------
    // Admin Purchases (Services & General)
    // ----------------------------------------------------------------
    if (method === 'POST' && path === '/purchases') {
      requireAdmin(actor);
      const body = await readJsonBody(request);
      const category = body.category;
      if (category !== 'services' && category !== 'general') {
        throw new HttpError(400, 'يرجى تحديد تصنيف المشتريات (خدمات أو عامة).');
      }
      const title = sanitizeText(body.title, 180);
      const vendorName = sanitizeText(body.vendorName, 140) || null;
      const orderId = sanitizeText(body.orderId, 128) || null;
      const amount = Number(Number(body.amount).toFixed(2));
      const riyadh = getRiyadhParts();
      const purchaseDate = sanitizeText(body.purchaseDate, 20) || riyadh.date;
      const paymentMethod = sanitizeText(body.paymentMethod, 60);
      const invoiceReference = sanitizeText(body.invoiceReference, 100) || null;
      const notes = sanitizeText(body.notes, 1500) || null;

      if (title.length < 2) throw new HttpError(400, 'يرجى كتابة اسم البند أو المشتريات (حرفان على الأقل).');
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new HttpError(400, 'يجب أن يكون مبلغ الشراء أكبر من صفر.');
      }
      if (paymentMethod.length < 2) throw new HttpError(400, 'يرجى تحديد طريقة الدفع.');

      let orderNumber: string | null = null;
      if (orderId) {
        const order = await db
          .prepare('SELECT orderNumber FROM weddingOrders WHERE id = ?')
          .bind(orderId)
          .first<{ orderNumber: string }>();
        if (!order) throw new HttpError(404, 'الطلب المرتبط غير موجود.');
        orderNumber = order.orderNumber;
      }

      const counterRow = await db
        .prepare('SELECT nextNumber FROM counters WHERE id = ?')
        .bind('purchases')
        .first<{ nextNumber: number }>();
      const nextNum = counterRow ? Number(counterRow.nextNumber) : 1;
      const purchaseNumber = `PUR-${String(nextNum).padStart(4, '0')}`;
      const id = generateServerId('pur');

      await db.batch([
        db
          .prepare(
            `INSERT INTO counters (id, nextNumber, updatedAt)
             VALUES ('purchases', ?, ?)
             ON CONFLICT(id) DO UPDATE SET nextNumber = excluded.nextNumber, updatedAt = excluded.updatedAt`
          )
          .bind(nextNum + 1, riyadh.iso),
        db
          .prepare(
            `INSERT INTO purchases (
              id, purchaseNumber, category, title, vendorName, orderId, orderNumber,
              amount, purchaseDate, paymentMethod, invoiceReference, notes,
              createdBy, createdByName, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            purchaseNumber,
            category,
            title,
            vendorName,
            orderId,
            orderNumber,
            amount,
            purchaseDate,
            paymentMethod,
            invoiceReference,
            notes,
            actor.uid,
            actor.fullName,
            riyadh.iso,
            riyadh.iso
          ),
        activityLogStmt(db, {
          actor,
          actionType: 'purchase_created',
          orderId,
          orderNumber,
          summary: `تسجيل عملية شراء ${purchaseNumber} (${category === 'services' ? 'خدمات' : 'عامة'}): ${title} بمبلغ ${amount} ر.س`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      const purchase = await db.prepare('SELECT * FROM purchases WHERE id = ?').bind(id).first();
      return jsonResponse({ purchase }, 201);
    }

    const purchaseMatch = path.match(/^\/purchases\/([^/]+)$/);
    if (purchaseMatch && method === 'PATCH') {
      requireAdmin(actor);
      const purchaseId = sanitizeText(decodeURIComponent(purchaseMatch[1]), 128);
      const body = await readJsonBody(request);
      const existing = await db
        .prepare('SELECT * FROM purchases WHERE id = ?')
        .bind(purchaseId)
        .first<Record<string, unknown>>();
      if (!existing) throw new HttpError(404, 'سجل الشراء غير موجود.');

      const category = body.category ?? existing.category;
      if (category !== 'services' && category !== 'general') {
        throw new HttpError(400, 'تصنيف المشتريات غير صالح.');
      }
      const title = sanitizeText(body.title ?? existing.title, 180);
      const vendorName = sanitizeText(body.vendorName ?? existing.vendorName, 140) || null;
      const orderId =
        body.orderId !== undefined
          ? sanitizeText(body.orderId, 128) || null
          : (existing.orderId as string | null);
      const amount = Number(Number(body.amount ?? existing.amount).toFixed(2));
      const purchaseDate = sanitizeText(body.purchaseDate ?? existing.purchaseDate, 20);
      const paymentMethod = sanitizeText(body.paymentMethod ?? existing.paymentMethod, 60);
      const invoiceReference = sanitizeText(body.invoiceReference ?? existing.invoiceReference, 100) || null;
      const notes = sanitizeText(body.notes ?? existing.notes, 1500) || null;

      if (title.length < 2) throw new HttpError(400, 'يرجى كتابة اسم البند أو المشتريات.');
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new HttpError(400, 'يجب أن يكون مبلغ الشراء أكبر من صفر.');
      }

      let orderNumber: string | null = null;
      if (orderId) {
        const order = await db
          .prepare('SELECT orderNumber FROM weddingOrders WHERE id = ?')
          .bind(orderId)
          .first<{ orderNumber: string }>();
        if (!order) throw new HttpError(404, 'الطلب المرتبط غير موجود.');
        orderNumber = order.orderNumber;
      }

      const riyadh = getRiyadhParts();
      await db.batch([
        db
          .prepare(
            `UPDATE purchases SET
              category = ?, title = ?, vendorName = ?, orderId = ?, orderNumber = ?,
              amount = ?, purchaseDate = ?, paymentMethod = ?, invoiceReference = ?, notes = ?, updatedAt = ?
             WHERE id = ?`
          )
          .bind(
            category,
            title,
            vendorName,
            orderId,
            orderNumber,
            amount,
            purchaseDate,
            paymentMethod,
            invoiceReference,
            notes,
            riyadh.iso,
            purchaseId
          ),
        activityLogStmt(db, {
          actor,
          actionType: 'purchase_updated',
          orderId,
          orderNumber,
          summary: `تعديل سجل شراء ${String(existing.purchaseNumber)}: ${title} (${amount} ر.س)`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      const purchase = await db.prepare('SELECT * FROM purchases WHERE id = ?').bind(purchaseId).first();
      return jsonResponse({ purchase });
    }

    if (purchaseMatch && method === 'DELETE') {
      requireAdmin(actor);
      const purchaseId = sanitizeText(decodeURIComponent(purchaseMatch[1]), 128);
      const existing = await db
        .prepare('SELECT * FROM purchases WHERE id = ?')
        .bind(purchaseId)
        .first<Record<string, unknown>>();
      if (!existing) throw new HttpError(404, 'سجل الشراء غير موجود.');

      const riyadh = getRiyadhParts();
      await db.batch([
        db.prepare('DELETE FROM purchases WHERE id = ?').bind(purchaseId),
        activityLogStmt(db, {
          actor,
          actionType: 'purchase_deleted',
          orderId: (existing.orderId as string | null) ?? null,
          orderNumber: (existing.orderNumber as string | null) ?? null,
          summary: `حذف سجل شراء ${String(existing.purchaseNumber)}: ${String(existing.title)}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        }),
      ]);

      return jsonResponse({ deleted: true });
    }

    if (method === 'POST' && path === '/reports/audit-export') {
      requireAdmin(actor);
      const body = await readJsonBody(request);
      const reportType = sanitizeText(body.reportType, 80);
      const format = sanitizeText(body.format, 20);
      if (!reportType || (format !== 'pdf' && format !== 'excel')) {
        throw new HttpError(400, 'بيانات التصدير غير صالحة');
      }
      return jsonResponse({
        authorized: true,
        reportType,
        format,
        exportedAt: getRiyadhParts(),
        exportedByUid: actor.uid,
      });
    }

    return jsonResponse({ error: 'المسار المطلوب غير موجود.' }, 404);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse({ error: err.message, ...(err.extra || {}) }, err.status);
    }
    return jsonResponse({ error: 'حدث خطأ داخلي في الخادم.' }, 500);
  }
}
