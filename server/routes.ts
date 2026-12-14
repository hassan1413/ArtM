import crypto from 'node:crypto';
import express from 'express';
import {
  DEFAULT_PACKAGE_TYPES,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_SPECIALTIES,
  DEFAULT_TASK_DELIVERY_RULES,
  DEFAULT_TASK_SEGMENTS,
  DEFAULT_TASK_TYPES,
  type DbUserRow,
  db,
  generateServerId,
  hashPassword,
  isValidUsernameServer,
  normalizeUsernameServer,
  runInTransaction,
  sanitizeText,
  toPublicUser,
  verifyPassword,
} from './db.ts';

export function getRiyadhParts(now = new Date()) {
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
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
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

const ROLE_AR: Record<'admin' | 'employee' | 'freelancer', string> = {
  admin: 'إداري / مدير',
  employee: 'موظف',
  freelancer: 'متعاون مستقل',
};

interface SessionPayload {
  uid: string;
  tv: number;
  exp: number;
}

function signSessionToken(uid: string, tokenVersion: number, secret: string): string {
  const payload: SessionPayload = {
    uid,
    tv: tokenVersion,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string, secret: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed.uid || typeof parsed.tv !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthedRequest extends express.Request {
  user?: DbUserRow;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function parseSegmentsValue(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => sanitizeText(item, 80)).filter(Boolean).slice(0, 30);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => sanitizeText(item, 80)).filter(Boolean).slice(0, 30);
      }
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeOrderRow(row: Record<string, unknown>) {
  return {
    ...row,
    coordinatorName: row.coordinatorName ?? row.brideName ?? '',
    coordinatorPhone: row.coordinatorPhone ?? '',
  };
}

function normalizeTaskRow(row: Record<string, unknown>) {
  return {
    ...row,
    segments: parseSegmentsValue(row.segments),
    dueDateMode: row.dueDateMode === 'auto' ? 'auto' : 'manual',
  };
}

interface ServerTaskDeliveryRule {
  daysOffset: number;
  defaultTime: string;
  referenceBase: 'wedding_date' | 'start_date' | 'assigned_date';
}

function sanitizeTaskDeliveryRules(
  rawRules: unknown,
  taskTypes: string[]
): Record<string, ServerTaskDeliveryRule> {
  const source =
    rawRules && typeof rawRules === 'object' && !Array.isArray(rawRules)
      ? (rawRules as Record<string, unknown>)
      : {};
  const result: Record<string, ServerTaskDeliveryRule> = {};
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

function getSettingsRow() {
  const row = db.prepare('SELECT * FROM settings WHERE id = ?').get('global') as
    | {
        studioName: string;
        specialties: string;
        taskTypes: string;
        packageTypes: string;
        paymentMethods: string;
        taskSegments?: string | null;
        taskDeliveryRules?: string | null;
        updatedAt: string;
      }
    | undefined;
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
  let taskSegments = DEFAULT_TASK_SEGMENTS;
  if (row.taskSegments) {
    try {
      const parsed = JSON.parse(row.taskSegments);
      if (Array.isArray(parsed) && parsed.length > 0) taskSegments = parsed as string[];
    } catch {
      taskSegments = DEFAULT_TASK_SEGMENTS;
    }
  }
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
    taskSegments,
    taskDeliveryRules: sanitizeTaskDeliveryRules(rawRules, taskTypes),
    updatedAt: row.updatedAt,
  };
}

function insertActivityLog(params: {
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
}) {
  db.prepare(
    `INSERT INTO activityLogs (
      id, actorId, actorName, actorRole, actionType, orderId, orderNumber,
      taskId, taskTitle, summary, previousValues, newValues, riyadhTimestamp, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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

export function createStudioRouter(hmacSecret: string): express.Router {
  const router = express.Router();

  const requireAuth = (req: AuthedRequest, res: express.Response, next: express.NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    const payload = verifySessionToken(token, hmacSecret);
    if (!payload) {
      res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.' });
      return;
    }
    const user = db.prepare('SELECT * FROM users WHERE uid = ?').get(payload.uid) as
      | DbUserRow
      | undefined;
    if (!user || user.tokenVersion !== payload.tv) {
      res.status(401).json({ error: 'الجلسة غير صالحة أو تم تحديث بيانات الحساب.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({
        error: 'تم إيقاف هذا الحساب من قبل مدير النظام. يرجى مراجعة الإدارة.',
        suspended: true,
      });
      return;
    }
    req.user = user;
    next();
  };

  const requireAdmin = (req: AuthedRequest, res: express.Response, next: express.NextFunction) => {
    if (!req.user || req.user.role !== 'admin') {
      res.status(403).json({ error: 'هذه العملية متاحة للمدير والإداريين فقط.' });
      return;
    }
    next();
  };

  // ------------------------------------------------------------------
  // Auth & First-Run Admin Bootstrap
  // ------------------------------------------------------------------
  router.get('/auth/bootstrap-status', (_req, res) => {
    const adminCountRow = db
      .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'")
      .get() as { cnt: number };
    const envConfigured = Boolean(
      process.env.ADMIN_BOOTSTRAP_PASSWORD && process.env.ADMIN_BOOTSTRAP_PASSWORD.trim()
    );
    res.json({
      needsSetup: adminCountRow.cnt === 0 && !envConfigured,
      hasAdmins: adminCountRow.cnt > 0,
    });
  });

  router.post('/auth/bootstrap-admin', (req, res) => {
    try {
      const envPass = process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim();
      if (envPass) {
        throw new HttpError(409, 'تم تكوين حساب المدير مسبقاً عبر إعدادات البيئة.');
      }

      const fullName = sanitizeText(req.body?.fullName, 120);
      const username = normalizeUsernameServer(req.body?.username);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const phone = sanitizeText(req.body?.phone, 30) || '0500000000';

      if (fullName.length < 2) {
        throw new HttpError(400, 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
      }
      if (!isValidUsernameServer(username)) {
        throw new HttpError(
          400,
          'يجب أن يتكون اسم المستخدم من أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 أحرف على الأقل بدون مسافات).'
        );
      }
      if (password.length < 6) {
        throw new HttpError(400, 'يجب أن تتكون كلمة المرور من 6 أحرف أو أرقام على الأقل.');
      }
      if (phone.length < 5) {
        throw new HttpError(400, 'رقم الجوال غير صالح.');
      }

      const riyadh = getRiyadhParts();
      const createdUser = runInTransaction(() => {
        const countRow = db
          .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'")
          .get() as { cnt: number };
        if (countRow.cnt > 0) {
          throw new HttpError(409, 'تم إنشاء حساب المدير مسبقاً. يرجى تسجيل الدخول.');
        }

        const existingUsername = db
          .prepare('SELECT uid FROM users WHERE username = ?')
          .get(username);
        if (existingUsername) {
          throw new HttpError(400, 'اسم المستخدم مستخدم بالفعل.');
        }

        const uid = generateServerId('usr');
        const passwordHash = hashPassword(password);
        const nowIso = riyadh.iso;
        const email = `${username}@artmoment.local`;

        db.prepare(
          `INSERT INTO users (
            uid, fullName, username, email, phone, role, specialty, status,
            joinedDate, passwordHash, tokenVersion, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, 'admin', 'الإدارة العامة', 'active', ?, ?, 1, ?, ?)`
        ).run(uid, fullName, username, email, phone, riyadh.date, passwordHash, nowIso, nowIso);

        const row = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as unknown as DbUserRow;
        insertActivityLog({
          actor: row,
          actionType: 'admin_bootstrapped',
          summary: `تأسيس حساب المدير الرئيسي: ${fullName} (@${username})`,
          riyadhTimestamp: riyadh.display,
          nowIso,
        });
        return row;
      });

      const token = signSessionToken(createdUser.uid, createdUser.tokenVersion, hmacSecret);
      res.status(201).json({ token, user: toPublicUser(createdUser) });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر إعداد حساب المدير الأول.' });
    }
  });

  router.post('/auth/login', (req, res) => {
    try {
      const rawIdentifier = normalizeUsernameServer(req.body?.username);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!rawIdentifier || !password) {
        throw new HttpError(400, 'يرجى إدخال اسم المستخدم وكلمة المرور.');
      }

      // Support optional env-configured bootstrap admin override if explicitly set in Secrets
      const envPass = process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim();
      const envUser = normalizeUsernameServer(process.env.ADMIN_BOOTSTRAP_USERNAME || 'admin');
      if (envPass && rawIdentifier === envUser) {
        const expectedBuf = Buffer.from(envPass);
        const providedBuf = Buffer.from(password);
        if (
          expectedBuf.length === providedBuf.length &&
          crypto.timingSafeEqual(expectedBuf, providedBuf)
        ) {
          const riyadh = getRiyadhParts();
          let user = db.prepare('SELECT * FROM users WHERE username = ?').get(envUser) as
            | DbUserRow
            | undefined;
          if (!user) {
            const uid = generateServerId('usr');
            db.prepare(
              `INSERT INTO users (
                uid, fullName, username, email, phone, role, specialty, status,
                joinedDate, passwordHash, tokenVersion, createdAt, updatedAt
              ) VALUES (?, 'المدير العام', ?, ?, '0500000000', 'admin', 'الإدارة العامة', 'active', ?, ?, 1, ?, ?)`
            ).run(
              uid,
              envUser,
              `${envUser}@artmoment.local`,
              riyadh.date,
              hashPassword(envPass),
              riyadh.iso,
              riyadh.iso
            );
            user = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as unknown as DbUserRow;
          }
          if (user.status !== 'active') {
            throw new HttpError(403, 'تم إيقاف هذا الحساب من قبل الإدارة.');
          }
          const token = signSessionToken(user.uid, user.tokenVersion, hmacSecret);
          res.json({ token, user: toPublicUser(user) });
          return;
        }
      }

      const user = db
        .prepare('SELECT * FROM users WHERE username = ? OR LOWER(email) = ?')
        .get(rawIdentifier, rawIdentifier) as DbUserRow | undefined;

      if (!user || !verifyPassword(password, user.passwordHash)) {
        throw new HttpError(401, 'اسم المستخدم أو كلمة المرور غير صحيحة.');
      }

      if (user.status !== 'active') {
        throw new HttpError(
          403,
          'تم إيقاف هذا الحساب من قبل مدير النظام. يرجى مراجعة الإدارة لإعادة التفعيل.'
        );
      }

      const token = signSessionToken(user.uid, user.tokenVersion, hmacSecret);
      res.json({ token, user: toPublicUser(user) });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تسجيل الدخول.' });
    }
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: toPublicUser(req.user!) });
  });

  router.patch('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const fullName = sanitizeText(req.body?.fullName, 120);
      const phone = sanitizeText(req.body?.phone, 30);
      if (fullName.length < 2) {
        throw new HttpError(400, 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
      }
      if (phone.length < 5) {
        throw new HttpError(400, 'يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.');
      }
      const nowIso = new Date().toISOString();
      db.prepare('UPDATE users SET fullName = ?, phone = ?, updatedAt = ? WHERE uid = ?').run(
        fullName,
        phone,
        nowIso,
        actor.uid
      );
      const updated = db.prepare('SELECT * FROM users WHERE uid = ?').get(actor.uid) as unknown as DbUserRow;
      res.json({ user: toPublicUser(updated) });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تحديث بيانات الحساب.' });
    }
  });

  router.post('/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (currentPassword && !verifyPassword(currentPassword, actor.passwordHash)) {
        throw new HttpError(400, 'كلمة المرور الحالية غير صحيحة.');
      }
      if (!currentPassword) {
        throw new HttpError(400, 'يرجى إدخال كلمة المرور الحالية.');
      }
      if (newPassword.length < 6) {
        throw new HttpError(400, 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.');
      }

      const nowIso = new Date().toISOString();
      const nextTv = actor.tokenVersion + 1;
      db.prepare(
        'UPDATE users SET passwordHash = ?, tokenVersion = ?, updatedAt = ? WHERE uid = ?'
      ).run(hashPassword(newPassword), nextTv, nowIso, actor.uid);

      const newToken = signSessionToken(actor.uid, nextTv, hmacSecret);
      res.json({ ok: true, token: newToken });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تحديث كلمة المرور.' });
    }
  });

  // ------------------------------------------------------------------
  // Server Time & Studio Snapshot
  // ------------------------------------------------------------------
  router.get('/time/riyadh', requireAuth, (req: AuthedRequest, res) => {
    const now = new Date();
    const riyadh = getRiyadhParts(now);
    const signature = crypto
      .createHmac('sha256', hmacSecret)
      .update(`${riyadh.date}|${riyadh.timeWithSeconds}|${riyadh.iso}|${req.user!.uid}`)
      .digest('hex');
    res.json({ ...riyadh, signature });
  });

  router.get('/studio/state', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.user!;
    const settings = getSettingsRow();

    if (actor.role === 'admin') {
      const orders = (
        db.prepare('SELECT * FROM weddingOrders ORDER BY orderNumber DESC LIMIT 300').all() as Record<
          string,
          unknown
        >[]
      ).map(normalizeOrderRow);
      const tasks = (
        db.prepare('SELECT * FROM tasks ORDER BY dueDate ASC LIMIT 400').all() as Record<
          string,
          unknown
        >[]
      ).map(normalizeTaskRow);
      const staffRows = db
        .prepare('SELECT * FROM users ORDER BY fullName ASC LIMIT 200')
        .all() as unknown as DbUserRow[];
      const staff = staffRows.map(toPublicUser);
      const payments = db
        .prepare('SELECT * FROM payments ORDER BY paymentDate DESC, paymentTime DESC LIMIT 400')
        .all();
      const deliveries = db
        .prepare('SELECT * FROM deliveries ORDER BY riyadhTimestamp DESC LIMIT 400')
        .all();
      const activityLogs = db
        .prepare('SELECT * FROM activityLogs ORDER BY riyadhTimestamp DESC LIMIT 400')
        .all();
      const purchases = db
        .prepare('SELECT * FROM purchases ORDER BY purchaseDate DESC, createdAt DESC LIMIT 400')
        .all();

      res.json({
        orders,
        tasks,
        staff,
        payments,
        deliveries,
        activityLogs,
        purchases,
        settings,
      });
      return;
    }

    // Employee or Freelancer: strictly scoped
    const tasks = (
      db
        .prepare('SELECT * FROM tasks WHERE assigneeId = ? ORDER BY dueDate ASC LIMIT 300')
        .all(actor.uid) as Record<string, unknown>[]
    ).map(normalizeTaskRow);
    const payments = db
      .prepare(
        'SELECT * FROM payments WHERE recipientId = ? ORDER BY paymentDate DESC, paymentTime DESC LIMIT 300'
      )
      .all(actor.uid);
    const deliveries = db
      .prepare('SELECT * FROM deliveries WHERE assigneeId = ? ORDER BY riyadhTimestamp DESC LIMIT 300')
      .all(actor.uid);
    const activityLogs = db
      .prepare('SELECT * FROM activityLogs WHERE actorId = ? ORDER BY riyadhTimestamp DESC LIMIT 300')
      .all(actor.uid);

    res.json({
      orders: [],
      tasks,
      staff: [],
      payments,
      deliveries,
      activityLogs,
      purchases: [],
      settings,
    });
  });

  // ------------------------------------------------------------------
  // User / Account Management (Admin: Create, Edit, Status, Delete)
  // ------------------------------------------------------------------
  router.post('/users', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const fullName = sanitizeText(req.body?.fullName, 120);
      const username = normalizeUsernameServer(req.body?.username);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const phone = sanitizeText(req.body?.phone, 30);
      const role = req.body?.role;
      const rawSpecialty = sanitizeText(req.body?.specialty, 80);
      const optionalEmail = sanitizeText(req.body?.email, 180).toLowerCase();

      if (fullName.length < 2) {
        throw new HttpError(400, 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
      }
      if (!isValidUsernameServer(username)) {
        throw new HttpError(
          400,
          'يجب أن يتكون اسم المستخدم من أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 إلى 40 حرفاً بدون مسافات).'
        );
      }
      if (password.length < 6) {
        throw new HttpError(400, 'يجب أن تتكون كلمة المرور من 6 أحرف أو أرقام على الأقل.');
      }
      if (phone.length < 5) {
        throw new HttpError(400, 'يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.');
      }
      if (role !== 'admin' && role !== 'employee' && role !== 'freelancer') {
        throw new HttpError(400, 'نوع الحساب غير صالح.');
      }
      const validRole: 'admin' | 'employee' | 'freelancer' = role;
      const specialty = rawSpecialty.length >= 2 ? rawSpecialty : validRole === 'admin' ? 'إدارة النظام' : '';
      if (specialty.length < 2) {
        throw new HttpError(400, 'يرجى تحديد التخصص.');
      }
      if (optionalEmail && (!optionalEmail.includes('@') || optionalEmail.length < 5)) {
        throw new HttpError(400, 'صيغة البريد الإلكتروني الاختياري غير صحيحة.');
      }

      const riyadh = getRiyadhParts();
      const created = runInTransaction(() => {
        const dup = db.prepare('SELECT uid FROM users WHERE username = ?').get(username);
        if (dup) {
          throw new HttpError(400, 'اسم المستخدم مستخدم بالفعل، يرجى اختيار اسم مستخدم آخر.');
        }

        const uid = generateServerId('usr');
        const email = optionalEmail || `${username}@artmoment.local`;
        const nowIso = riyadh.iso;

        db.prepare(
          `INSERT INTO users (
            uid, fullName, username, email, phone, role, specialty, status,
            joinedDate, passwordHash, tokenVersion, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, 1, ?, ?)`
        ).run(
          uid,
          fullName,
          username,
          email,
          phone,
          validRole,
          specialty,
          riyadh.date,
          hashPassword(password),
          nowIso,
          nowIso
        );

        insertActivityLog({
          actor,
          actionType: 'staff_created',
          summary: `إنشاء حساب ${ROLE_AR[validRole]}: ${fullName} (@${username})`,
          riyadhTimestamp: riyadh.display,
          nowIso,
        });

        const row = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as unknown as DbUserRow;
        return toPublicUser(row);
      });

      res.status(201).json({
        user: created,
        message: `تم إنشاء حساب ${ROLE_AR[created.role]} (${created.fullName}) بنجاح. يمكنه الآن تسجيل الدخول باسم المستخدم (@${created.username}) وكلمة المرور.`,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر إنشاء الحساب.' });
    }
  });

  router.patch('/users/:uid', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const targetUid = sanitizeText(req.params.uid, 128);
      const fullName = sanitizeText(req.body?.fullName, 120);
      const username = normalizeUsernameServer(req.body?.username);
      const phone = sanitizeText(req.body?.phone, 30);
      const role = req.body?.role;
      const status = req.body?.status;
      const rawSpecialty = sanitizeText(req.body?.specialty, 80);
      const optionalEmail = sanitizeText(req.body?.email, 180).toLowerCase();
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (fullName.length < 2) {
        throw new HttpError(400, 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
      }
      if (!isValidUsernameServer(username)) {
        throw new HttpError(
          400,
          'يجب أن يتكون اسم المستخدم من أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 إلى 40 حرفاً بدون مسافات).'
        );
      }
      if (phone.length < 5) {
        throw new HttpError(400, 'يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.');
      }
      if (role !== 'admin' && role !== 'employee' && role !== 'freelancer') {
        throw new HttpError(400, 'نوع الحساب غير صالح.');
      }
      if (status !== 'active' && status !== 'suspended') {
        throw new HttpError(400, 'حالة الحساب غير صالحة.');
      }
      const validRole: 'admin' | 'employee' | 'freelancer' = role;
      const validStatus: 'active' | 'suspended' = status;
      const specialty =
        rawSpecialty.length >= 2 ? rawSpecialty : validRole === 'admin' ? 'إدارة النظام' : '';
      if (specialty.length < 2) {
        throw new HttpError(400, 'يرجى تحديد التخصص.');
      }
      if (newPassword && newPassword.length < 6) {
        throw new HttpError(400, 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.');
      }
      if (optionalEmail && (!optionalEmail.includes('@') || optionalEmail.length < 5)) {
        throw new HttpError(400, 'صيغة البريد الإلكتروني غير صحيحة.');
      }

      const riyadh = getRiyadhParts();
      const updated = runInTransaction(() => {
        const target = db.prepare('SELECT * FROM users WHERE uid = ?').get(targetUid) as
          | DbUserRow
          | undefined;
        if (!target) {
          throw new HttpError(404, 'الحساب غير موجود.');
        }

        if (targetUid === actor.uid && (validRole !== 'admin' || validStatus !== 'active')) {
          throw new HttpError(400, 'لا يمكنك إيقاف حسابك الحالي أو سحب صلاحية الإدارة منه.');
        }

        if (target.role === 'admin' && (validRole !== 'admin' || validStatus !== 'active')) {
          const activeAdmins = db
            .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND status = 'active'")
            .get() as { cnt: number };
          if (activeAdmins.cnt <= 1) {
            throw new HttpError(400, 'لا يمكن سحب صلاحية أو إيقاف آخر حساب مدير نشط في النظام.');
          }
        }

        const dup = db
          .prepare('SELECT uid FROM users WHERE username = ? AND uid != ?')
          .get(username, targetUid);
        if (dup) {
          throw new HttpError(400, 'اسم المستخدم مستخدم من حساب آخر.');
        }

        const nextEmail = optionalEmail || `${username}@artmoment.local`;
        const nextHash = newPassword ? hashPassword(newPassword) : target.passwordHash;
        const shouldBumpTv =
          Boolean(newPassword) || target.role !== validRole || target.status !== validStatus;
        const nextTv = shouldBumpTv ? target.tokenVersion + 1 : target.tokenVersion;
        const nowIso = riyadh.iso;

        db.prepare(
          `UPDATE users SET
            fullName = ?, username = ?, email = ?, phone = ?, role = ?, specialty = ?,
            status = ?, passwordHash = ?, tokenVersion = ?, updatedAt = ?
           WHERE uid = ?`
        ).run(
          fullName,
          username,
          nextEmail,
          phone,
          validRole,
          specialty,
          validStatus,
          nextHash,
          nextTv,
          nowIso,
          targetUid
        );

        insertActivityLog({
          actor,
          actionType: 'staff_updated',
          summary: `تعديل بيانات حساب: ${fullName} (@${username}) — ${ROLE_AR[validRole]}`,
          previousValues: `${target.fullName} | @${target.username} | ${ROLE_AR[target.role]} | ${target.status}`,
          newValues: `${fullName} | @${username} | ${ROLE_AR[validRole]} | ${validStatus}${newPassword ? ' | تم تحديث كلمة المرور' : ''}`,
          riyadhTimestamp: riyadh.display,
          nowIso,
        });

        const row = db
          .prepare('SELECT * FROM users WHERE uid = ?')
          .get(targetUid) as unknown as DbUserRow;
        return toPublicUser(row);
      });

      res.json({ user: updated });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تعديل الحساب.' });
    }
  });

  router.patch('/users/:uid/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const targetUid = sanitizeText(req.params.uid, 128);
      const nextStatus = req.body?.status;
      if (nextStatus !== 'active' && nextStatus !== 'suspended') {
        throw new HttpError(400, 'الحالة المطلوبة غير صالحة.');
      }

      const riyadh = getRiyadhParts();
      runInTransaction(() => {
        const target = db.prepare('SELECT * FROM users WHERE uid = ?').get(targetUid) as
          | DbUserRow
          | undefined;
        if (!target) throw new HttpError(404, 'الحساب غير موجود.');
        if (targetUid === actor.uid) {
          throw new HttpError(400, 'لا يمكنك إيقاف حسابك الحالي.');
        }
        if (target.role === 'admin' && nextStatus === 'suspended') {
          const activeAdmins = db
            .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND status = 'active'")
            .get() as { cnt: number };
          if (activeAdmins.cnt <= 1) {
            throw new HttpError(400, 'لا يمكن إيقاف آخر حساب مدير نشط في النظام.');
          }
        }

        const nextTv = nextStatus === 'suspended' ? target.tokenVersion + 1 : target.tokenVersion;
        db.prepare('UPDATE users SET status = ?, tokenVersion = ?, updatedAt = ? WHERE uid = ?').run(
          nextStatus,
          nextTv,
          riyadh.iso,
          targetUid
        );

        insertActivityLog({
          actor,
          actionType: 'staff_status_changed',
          summary: `${nextStatus === 'suspended' ? 'إيقاف' : 'إعادة تفعيل'} حساب ${target.fullName} (@${target.username})`,
          previousValues: target.status,
          newValues: nextStatus,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تغيير حالة الحساب.' });
    }
  });

  router.delete('/users/:uid', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const targetUid = sanitizeText(req.params.uid, 128);
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const target = db.prepare('SELECT * FROM users WHERE uid = ?').get(targetUid) as
          | DbUserRow
          | undefined;
        if (!target) {
          throw new HttpError(404, 'الحساب غير موجود.');
        }
        if (targetUid === actor.uid) {
          throw new HttpError(400, 'لا يمكنك حذف حسابك الذي تستخدمه حالياً.');
        }
        if (target.role === 'admin') {
          const activeAdmins = db
            .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND status = 'active'")
            .get() as { cnt: number };
          if (activeAdmins.cnt <= 1 && target.status === 'active') {
            throw new HttpError(400, 'لا يمكن حذف آخر حساب مدير نشط في النظام.');
          }
        }

        const linkedTasks = db
          .prepare('SELECT COUNT(*) as cnt FROM tasks WHERE assigneeId = ?')
          .get(targetUid) as { cnt: number };
        const linkedPayments = db
          .prepare('SELECT COUNT(*) as cnt FROM payments WHERE recipientId = ?')
          .get(targetUid) as { cnt: number };

        if (linkedTasks.cnt > 0 || linkedPayments.cnt > 0) {
          throw new HttpError(
            400,
            'لا يمكن حذف حساب مرتبط بمهام أو حركات مالية؛ يمكنك استخدام زر «إيقاف» للحفاظ على دقة السجلات المحاسبية.'
          );
        }

        db.prepare('DELETE FROM users WHERE uid = ?').run(targetUid);
        insertActivityLog({
          actor,
          actionType: 'staff_deleted',
          summary: `حذف حساب ${ROLE_AR[target.role]}: ${target.fullName} (@${target.username})`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ deleted: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر حذف الحساب.' });
    }
  });

  // ------------------------------------------------------------------
  // System Settings (Admin)
  // ------------------------------------------------------------------
  router.put('/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const studioName = sanitizeText(req.body?.studioName, 120) || 'ART MOMENT';
      const cleanList = (arr: unknown, maxLen: number, limit: number, fallback: string[]) => {
        if (!Array.isArray(arr)) return fallback;
        const cleaned = arr
          .slice(0, limit)
          .map((item) => sanitizeText(item, maxLen))
          .filter(Boolean);
        return cleaned.length > 0 ? cleaned : fallback;
      };

      const specialties = cleanList(req.body?.specialties, 80, 30, DEFAULT_SPECIALTIES);
      const taskTypes = cleanList(req.body?.taskTypes, 100, 30, DEFAULT_TASK_TYPES);
      const packageTypes = cleanList(req.body?.packageTypes, 120, 30, DEFAULT_PACKAGE_TYPES);
      const paymentMethods = cleanList(req.body?.paymentMethods, 60, 20, DEFAULT_PAYMENT_METHODS);
      const taskSegments = cleanList(req.body?.taskSegments, 80, 30, DEFAULT_TASK_SEGMENTS);
      const taskDeliveryRules = sanitizeTaskDeliveryRules(req.body?.taskDeliveryRules, taskTypes);

      db.prepare(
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
      ).run(
        studioName.length >= 2 ? studioName : 'ART MOMENT',
        JSON.stringify(specialties),
        JSON.stringify(taskTypes),
        JSON.stringify(packageTypes),
        JSON.stringify(paymentMethods),
        JSON.stringify(taskSegments),
        JSON.stringify(taskDeliveryRules),
        new Date().toISOString()
      );

      res.json({ settings: getSettingsRow() });
    } catch {
      res.status(500).json({ error: 'تعذر حفظ الإعدادات.' });
    }
  });

  // ------------------------------------------------------------------
  // Wedding Orders (Admin)
  // ------------------------------------------------------------------
  router.post('/orders', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const customerName = sanitizeText(req.body?.customerName, 120);
      const customerPhone = sanitizeText(req.body?.customerPhone, 30);
      const groomName = sanitizeText(req.body?.groomName, 120);
      const coordinatorName = sanitizeText(req.body?.coordinatorName ?? req.body?.brideName, 120);
      const coordinatorPhone = sanitizeText(req.body?.coordinatorPhone, 30);
      const eventType = sanitizeText(req.body?.eventType, 80);
      const weddingDate = sanitizeText(req.body?.weddingDate, 20);
      const weddingTime = sanitizeText(req.body?.weddingTime, 20);
      const eventLocation = sanitizeText(req.body?.eventLocation, 200);
      const packageType = sanitizeText(req.body?.packageType, 120);
      const packageDescription = sanitizeText(req.body?.packageDescription, 2000);
      const agreedDeliveryDate = sanitizeText(req.body?.agreedDeliveryDate, 20);
      const agreedDeliveryTime = sanitizeText(req.body?.agreedDeliveryTime, 20);
      const adminNotes = sanitizeText(req.body?.adminNotes, 2000);

      if (customerName.length < 2) throw new HttpError(400, 'يجب أن يتكون اسم العميل من حرفين على الأقل.');
      if (customerPhone.length < 5) throw new HttpError(400, 'يرجى إدخال رقم جوال عميل صحيح.');
      if (groomName.length < 2) throw new HttpError(400, 'يجب أن يتكون اسم العريس من حرفين على الأقل.');
      if (eventLocation.length < 2) throw new HttpError(400, 'يرجى إدخال موقع المناسبة.');

      const total = Math.max(0, Number(req.body?.packageTotal) || 0);
      const paid = Math.min(total, Math.max(0, Number(req.body?.clientPaidAmount) || 0));
      const remaining = Number((total - paid).toFixed(2));
      const riyadh = getRiyadhParts();

      const result = runInTransaction(() => {
        const counterRow = db
          .prepare('SELECT nextNumber FROM counters WHERE id = ?')
          .get('weddingOrders') as { nextNumber: number } | undefined;
        const nextNum = counterRow ? Number(counterRow.nextNumber) : 1;
        const formattedNum = `AM-${String(nextNum).padStart(4, '0')}`;

        db.prepare(
          `INSERT INTO counters (id, nextNumber, updatedAt)
           VALUES ('weddingOrders', ?, ?)
           ON CONFLICT(id) DO UPDATE SET nextNumber = excluded.nextNumber, updatedAt = excluded.updatedAt`
        ).run(nextNum + 1, riyadh.iso);

        const customerId = generateServerId('cust');
        const orderId = generateServerId('ord');

        db.prepare(
          `INSERT INTO customers (id, fullName, phone, createdBy, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(customerId, customerName, customerPhone, actor.uid, riyadh.iso, riyadh.iso);

        db.prepare(
          `INSERT INTO weddingOrders (
            id, orderNumber, customerId, customerName, customerPhone, groomName, brideName,
            coordinatorName, coordinatorPhone,
            eventType, weddingDate, weddingTime, eventLocation, packageType, packageDescription,
            packageTotal, clientPaidAmount, clientRemainingAmount, agreedDeliveryDate, agreedDeliveryTime,
            adminNotes, clientDeliveryStatus, orderStatus, totalTasksCount, approvedTasksCount,
            createdBy, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_delivered', 'new', 0, 0, ?, ?, ?)`
        ).run(
          orderId,
          formattedNum,
          customerId,
          customerName,
          customerPhone,
          groomName,
          coordinatorName || null,
          coordinatorName || null,
          coordinatorPhone || null,
          eventType,
          weddingDate,
          weddingTime,
          eventLocation,
          packageType,
          packageDescription || null,
          total,
          paid,
          remaining,
          agreedDeliveryDate,
          agreedDeliveryTime,
          adminNotes || null,
          actor.uid,
          riyadh.iso,
          riyadh.iso
        );

        insertActivityLog({
          actor,
          actionType: 'order_created',
          orderId,
          orderNumber: formattedNum,
          summary: `إنشاء طلب زواج جديد ${formattedNum} للعريس ${groomName}`,
          newValues: `قيمة الباقة: ${total} ر.س | المستلم: ${paid} ر.س`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });

        return { orderId, orderNumber: formattedNum };
      });

      res.status(201).json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر إنشاء الطلب.' });
    }
  });

  router.patch('/orders/:orderId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const orderId = sanitizeText(req.params.orderId, 128);
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const order = db.prepare('SELECT * FROM weddingOrders WHERE id = ?').get(orderId) as
          | Record<string, unknown>
          | undefined;
        if (!order) throw new HttpError(404, 'الطلب غير موجود.');

        const customerName = sanitizeText(req.body?.customerName ?? order.customerName, 120);
        const customerPhone = sanitizeText(req.body?.customerPhone ?? order.customerPhone, 30);
        const groomName = sanitizeText(req.body?.groomName ?? order.groomName, 120);
        const coordinatorName =
          sanitizeText(req.body?.coordinatorName ?? req.body?.brideName ?? order.coordinatorName ?? order.brideName, 120) ||
          null;
        const coordinatorPhone =
          sanitizeText(req.body?.coordinatorPhone ?? order.coordinatorPhone, 30) || null;
        const eventType = sanitizeText(req.body?.eventType ?? order.eventType, 80);
        const weddingDate = sanitizeText(req.body?.weddingDate ?? order.weddingDate, 20);
        const weddingTime = sanitizeText(req.body?.weddingTime ?? order.weddingTime, 20);
        const eventLocation = sanitizeText(req.body?.eventLocation ?? order.eventLocation, 200);
        const packageType = sanitizeText(req.body?.packageType ?? order.packageType, 120);
        const packageDescription =
          sanitizeText(req.body?.packageDescription ?? order.packageDescription, 2000) || null;
        const total = Math.max(0, Number(req.body?.packageTotal ?? order.packageTotal));
        const paid = Math.min(total, Math.max(0, Number(req.body?.clientPaidAmount ?? order.clientPaidAmount)));
        const remaining = Number((total - paid).toFixed(2));
        const agreedDeliveryDate = sanitizeText(
          req.body?.agreedDeliveryDate ?? order.agreedDeliveryDate,
          20
        );
        const agreedDeliveryTime = sanitizeText(
          req.body?.agreedDeliveryTime ?? order.agreedDeliveryTime,
          20
        );
        const adminNotes = sanitizeText(req.body?.adminNotes ?? order.adminNotes, 2000) || null;

        if (customerName.length < 2) throw new HttpError(400, 'يجب أن يتكون اسم العميل من حرفين على الأقل.');
        if (customerPhone.length < 5) throw new HttpError(400, 'يرجى إدخال رقم جوال عميل صحيح.');
        if (groomName.length < 2) throw new HttpError(400, 'يجب أن يتكون اسم العريس من حرفين على الأقل.');
        if (eventLocation.length < 2) throw new HttpError(400, 'يرجى إدخال موقع المناسبة.');

        db.prepare(
          `UPDATE weddingOrders SET
            customerName = ?, customerPhone = ?, groomName = ?, brideName = ?,
            coordinatorName = ?, coordinatorPhone = ?,
            eventType = ?, weddingDate = ?, weddingTime = ?, eventLocation = ?,
            packageType = ?, packageDescription = ?,
            packageTotal = ?, clientPaidAmount = ?, clientRemainingAmount = ?,
            agreedDeliveryDate = ?, agreedDeliveryTime = ?, adminNotes = ?, updatedAt = ?
           WHERE id = ?`
        ).run(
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
        );

        db.prepare(
          `UPDATE tasks SET
            groomName = ?, eventType = ?, packageType = ?, weddingDate = ?, weddingTime = ?,
            eventLocation = ?, clientDeliveryDate = ?, clientDeliveryTime = ?, updatedAt = ?
           WHERE orderId = ?`
        ).run(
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
        );

        insertActivityLog({
          actor,
          actionType: 'order_updated',
          orderId,
          orderNumber: String(order.orderNumber),
          summary: `تعديل بيانات الطلب ${String(order.orderNumber)}`,
          previousValues: `الإجمالي: ${String(order.packageTotal)} | المستلم: ${String(order.clientPaidAmount)}`,
          newValues: `الإجمالي: ${total} | المستلم: ${paid}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تحديث بيانات الطلب.' });
    }
  });

  router.delete('/orders/:orderId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const orderId = sanitizeText(req.params.orderId, 128);
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const order = db.prepare('SELECT * FROM weddingOrders WHERE id = ?').get(orderId) as
          | Record<string, unknown>
          | undefined;
        if (!order) throw new HttpError(404, 'الطلب غير موجود.');

        const payCount = db
          .prepare('SELECT COUNT(*) as cnt FROM payments WHERE orderId = ?')
          .get(orderId) as { cnt: number };
        if (Number(payCount?.cnt || 0) > 0) {
          throw new HttpError(
            400,
            'لا يمكن حذف طلب مرتبط بحركات صرف مالية مسجلة؛ حفاظاً على دقة السجلات المحاسبية.'
          );
        }

        db.prepare('UPDATE purchases SET orderId = NULL, orderNumber = NULL WHERE orderId = ?').run(orderId);
        db.prepare('DELETE FROM deliveries WHERE orderId = ?').run(orderId);
        db.prepare('DELETE FROM tasks WHERE orderId = ?').run(orderId);
        db.prepare('DELETE FROM weddingOrders WHERE id = ?').run(orderId);

        insertActivityLog({
          actor,
          actionType: 'order_deleted',
          orderId,
          orderNumber: String(order.orderNumber),
          summary: `حذف الطلب ${String(order.orderNumber)} (${String(order.groomName)}) والمهام المرتبطة به`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ deleted: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر حذف الطلب.' });
    }
  });

  router.post('/orders/:orderId/delivery', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const orderId = sanitizeText(req.params.orderId, 128);
      const status = req.body?.status;
      if (status !== 'not_delivered' && status !== 'ready_for_delivery' && status !== 'delivered') {
        throw new HttpError(400, 'حالة التسليم غير صالحة.');
      }
      const responsible = sanitizeText(req.body?.responsibleName, 120) || actor.fullName;
      const notes = sanitizeText(req.body?.notes, 1500) || null;
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const order = db.prepare('SELECT * FROM weddingOrders WHERE id = ?').get(orderId) as
          | {
              id: string;
              orderNumber: string;
              totalTasksCount: number;
              approvedTasksCount: number;
              actualClientDeliveryDate: string | null;
              actualClientDeliveryTime: string | null;
            }
          | undefined;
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

        db.prepare(
          `UPDATE weddingOrders SET
            clientDeliveryStatus = ?, clientDeliveryResponsible = ?, orderStatus = ?,
            actualClientDeliveryDate = ?, actualClientDeliveryTime = ?, clientDeliveryNotes = ?, updatedAt = ?
           WHERE id = ?`
        ).run(
          status,
          responsible,
          orderStatus,
          status === 'delivered' ? riyadh.date : order.actualClientDeliveryDate,
          status === 'delivered' ? riyadh.time : order.actualClientDeliveryTime,
          notes,
          riyadh.iso,
          orderId
        );

        insertActivityLog({
          actor,
          actionType: 'client_delivery_updated',
          orderId,
          orderNumber: order.orderNumber,
          summary: `تحديث حالة التسليم النهائي للعميل للطلب ${order.orderNumber} إلى: ${status === 'delivered' ? 'تم التسليم للعميل' : status === 'ready_for_delivery' ? 'جاهز للتسليم' : 'لم يتم التسليم'}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تحديث التسليم النهائي.' });
    }
  });

  router.get('/orders/:orderId/deliveries', requireAuth, requireAdmin, (req, res) => {
    const orderId = sanitizeText(req.params.orderId, 128);
    const items = db
      .prepare('SELECT * FROM deliveries WHERE orderId = ? ORDER BY riyadhTimestamp DESC LIMIT 100')
      .all(orderId);
    res.json({ deliveries: items });
  });

  // ------------------------------------------------------------------
  // Production Tasks (Admin & Staff)
  // ------------------------------------------------------------------
  router.post('/tasks', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const orderId = sanitizeText(req.body?.orderId, 128);
      const assigneeId = sanitizeText(req.body?.assigneeId, 128);
      const taskType = sanitizeText(req.body?.taskType, 100);
      const segments = parseSegmentsValue(req.body?.segments);
      const description = sanitizeText(req.body?.description, 2000) || null;
      const assignedDate = sanitizeText(req.body?.assignedDate, 20);
      const startDate = sanitizeText(req.body?.startDate, 20);
      const dueDate = sanitizeText(req.body?.dueDate, 20);
      const dueTime = sanitizeText(req.body?.dueTime, 20);
      const dueDateMode = req.body?.dueDateMode === 'auto' ? 'auto' : 'manual';
      const agreed = Math.max(0, Number(req.body?.agreedAmount) || 0);
      const adminNotes = sanitizeText(req.body?.adminNotes, 2000) || null;
      const riyadh = getRiyadhParts();

      if (taskType.length < 2) throw new HttpError(400, 'يرجى تحديد نوع المهمة.');

      const taskId = runInTransaction(() => {
        const order = db.prepare('SELECT * FROM weddingOrders WHERE id = ?').get(orderId) as
          | Record<string, unknown>
          | undefined;
        if (!order) throw new HttpError(404, 'الطلب غير موجود.');

        const assignee = db.prepare('SELECT * FROM users WHERE uid = ?').get(assigneeId) as
          | DbUserRow
          | undefined;
        if (!assignee || assignee.status !== 'active') {
          throw new HttpError(400, 'الموظف أو المتعاون غير موجود أو موقوف.');
        }
        if (assignee.role === 'admin') {
          throw new HttpError(400, 'يجب إسناد المهمة إلى موظف أو متعاون.');
        }

        const id = generateServerId('task');
        const paymentStatus = agreed === 0 ? 'paid' : 'unpaid';

        db.prepare(
          `INSERT INTO tasks (
            id, orderId, orderNumber, groomName, eventType, packageType,
            weddingDate, weddingTime, eventLocation, clientDeliveryDate, clientDeliveryTime,
            taskType, assigneeId, assigneeName, assigneeRole, segments, description,
            assignedDate, startDate, dueDate, dueTime, dueDateMode,
            agreedAmount, paidAmount, remainingAmount, paymentStatus, status,
            adminNotes, createdBy, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'new', ?, ?, ?, ?)`
        ).run(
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
        );

        const newTotal = Number(order.totalTasksCount || 0) + 1;
        const nextClientDeliveryStatus =
          order.clientDeliveryStatus === 'ready_for_delivery'
            ? 'not_delivered'
            : String(order.clientDeliveryStatus);

        db.prepare(
          `UPDATE weddingOrders SET totalTasksCount = ?, orderStatus = 'in_progress', clientDeliveryStatus = ?, updatedAt = ? WHERE id = ?`
        ).run(newTotal, nextClientDeliveryStatus, riyadh.iso, orderId);

        insertActivityLog({
          actor,
          actionType: 'task_assigned',
          orderId,
          orderNumber: String(order.orderNumber),
          taskId: id,
          taskTitle: taskType,
          summary: `إسناد مهمة "${taskType}" إلى ${assignee.fullName} بمستحق ${agreed} ر.س${segments.length ? ` (الفقرات: ${segments.join('، ')})` : ''}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });

        return id;
      });

      res.status(201).json({ taskId });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر إسناد المهمة.' });
    }
  });

  router.patch('/tasks/:taskId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.params.taskId, 128);
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة غير موجودة.');

        const taskType = sanitizeText(req.body?.taskType ?? task.taskType, 100);
        if (taskType.length < 2) throw new HttpError(400, 'يرجى تحديد نوع المهمة.');

        const assigneeId = sanitizeText(req.body?.assigneeId ?? task.assigneeId, 128);
        const assignee = db.prepare('SELECT * FROM users WHERE uid = ?').get(assigneeId) as
          | DbUserRow
          | undefined;
        if (!assignee || assignee.status !== 'active') {
          throw new HttpError(400, 'الموظف أو المتعاون غير موجود أو موقوف.');
        }
        if (assignee.role === 'admin') {
          throw new HttpError(400, 'يجب إسناد المهمة إلى موظف أو متعاون.');
        }

        const segments =
          req.body?.segments !== undefined
            ? parseSegmentsValue(req.body.segments)
            : parseSegmentsValue(task.segments);
        const description = sanitizeText(req.body?.description ?? task.description, 2000) || null;
        const assignedDate = sanitizeText(req.body?.assignedDate ?? task.assignedDate, 20);
        const startDate = sanitizeText(req.body?.startDate ?? task.startDate, 20);
        const dueDate = sanitizeText(req.body?.dueDate ?? task.dueDate, 20);
        const dueTime = sanitizeText(req.body?.dueTime ?? task.dueTime, 20);
        const dueDateMode =
          req.body?.dueDateMode === 'auto' || req.body?.dueDateMode === 'manual'
            ? req.body.dueDateMode
            : task.dueDateMode === 'auto'
              ? 'auto'
              : 'manual';
        const safeAgreed = Math.max(0, Number(req.body?.agreedAmount ?? task.agreedAmount) || 0);
        const paidAmount = Number(task.paidAmount || 0);
        if (safeAgreed < paidAmount) {
          throw new HttpError(400, 'لا يمكن تقليص قيمة المستحق لأقل من المبلغ المصروف فعلياً.');
        }
        const newRemaining = Number((safeAgreed - paidAmount).toFixed(2));
        const paymentStatus = newRemaining <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
        const adminNotes = sanitizeText(req.body?.adminNotes ?? task.adminNotes, 2000) || null;

        db.prepare(
          `UPDATE tasks SET
            taskType = ?, assigneeId = ?, assigneeName = ?, assigneeRole = ?,
            segments = ?, description = ?, assignedDate = ?, startDate = ?,
            dueDate = ?, dueTime = ?, dueDateMode = ?, agreedAmount = ?, remainingAmount = ?,
            paymentStatus = ?, adminNotes = ?, updatedAt = ?
           WHERE id = ?`
        ).run(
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
        );

        insertActivityLog({
          actor,
          actionType: 'task_updated',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: taskType,
          summary: `تعديل المهمة "${taskType}" (${assignee.fullName}) — المستحق: ${safeAgreed} ر.س`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تعديل المهمة.' });
    }
  });

  router.delete('/tasks/:taskId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.params.taskId, 128);
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة غير موجودة.');

        const payCount = db
          .prepare('SELECT COUNT(*) as cnt FROM payments WHERE taskId = ?')
          .get(taskId) as { cnt: number };
        if (Number(task.paidAmount || 0) > 0 || Number(payCount?.cnt || 0) > 0) {
          throw new HttpError(
            400,
            'لا يمكن حذف مهمة مرتبطة بعمليات صرف مالية مسجلة؛ حفاظاً على دقة السجلات المحاسبية.'
          );
        }

        const orderId = String(task.orderId);
        db.prepare('DELETE FROM deliveries WHERE taskId = ?').run(taskId);
        db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);

        const order = db.prepare('SELECT * FROM weddingOrders WHERE id = ?').get(orderId) as
          | Record<string, unknown>
          | undefined;
        if (order) {
          const counts = db
            .prepare(
              `SELECT COUNT(*) as totalCnt,
                      SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approvedCnt
               FROM tasks WHERE orderId = ?`
            )
            .get(orderId) as { totalCnt: number; approvedCnt: number | null };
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

          db.prepare(
            `UPDATE weddingOrders SET totalTasksCount = ?, approvedTasksCount = ?, clientDeliveryStatus = ?, orderStatus = ?, updatedAt = ? WHERE id = ?`
          ).run(totalCnt, approvedCnt, nextDeliveryStatus, nextOrderStatus, riyadh.iso, orderId);
        }

        insertActivityLog({
          actor,
          actionType: 'task_deleted',
          orderId,
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: String(task.taskType),
          summary: `حذف المهمة "${String(task.taskType)}" (${String(task.assigneeName)}) من الطلب ${String(task.orderNumber)}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ deleted: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر حذف المهمة.' });
    }
  });

  router.patch('/tasks/:taskId/compensation', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.params.taskId, 128);
      const safeAgreed = Math.max(0, Number(req.body?.agreedAmount) || 0);
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة غير موجودة.');
        const paidAmount = Number(task.paidAmount || 0);
        if (safeAgreed < paidAmount) {
          throw new HttpError(400, 'لا يمكن تقليص قيمة المستحق لأقل من المبلغ المصروف فعلياً.');
        }
        const newRemaining = Number((safeAgreed - paidAmount).toFixed(2));
        const paymentStatus = newRemaining <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';

        db.prepare(
          'UPDATE tasks SET agreedAmount = ?, remainingAmount = ?, paymentStatus = ?, updatedAt = ? WHERE id = ?'
        ).run(safeAgreed, newRemaining, paymentStatus, riyadh.iso, taskId);

        insertActivityLog({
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
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تعديل المستحق المالي.' });
    }
  });

  // Staff Operational Task Actions
  router.post('/tasks/:taskId/receive', requireAuth, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.params.taskId, 128);
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة غير موجودة.');
        if (task.assigneeId !== actor.uid) {
          throw new HttpError(403, 'هذه المهمة غير مسندة لحسابك الحالي.');
        }
        if (task.status === 'approved') {
          throw new HttpError(400, 'تم اعتماد هذه المهمة مسبقاً ولا يمكن تعديلها.');
        }

        db.prepare(
          "UPDATE tasks SET status = 'received', receivedAtServer = ?, updatedAt = ? WHERE id = ?"
        ).run(riyadh.display, riyadh.iso, taskId);

        insertActivityLog({
          actor,
          actionType: 'task_received',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: String(task.taskType),
          summary: `استلام المهمة "${String(task.taskType)}" للطلب ${String(task.orderNumber)}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تسجيل استلام المهمة.' });
    }
  });

  router.post('/tasks/:taskId/start', requireAuth, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.params.taskId, 128);
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة غير موجودة.');
        if (task.assigneeId !== actor.uid) {
          throw new HttpError(403, 'هذه المهمة غير مسندة لحسابك الحالي.');
        }
        if (task.status === 'approved') {
          throw new HttpError(400, 'تم اعتماد هذه المهمة مسبقاً ولا يمكن تعديلها.');
        }

        db.prepare(
          "UPDATE tasks SET status = 'in_progress', startedAtServer = ?, updatedAt = ? WHERE id = ?"
        ).run(riyadh.display, riyadh.iso, taskId);

        insertActivityLog({
          actor,
          actionType: 'task_started',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: String(task.taskType),
          summary: `بدء تنفيذ المهمة "${String(task.taskType)}" للطلب ${String(task.orderNumber)}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تسجيل بدء التنفيذ.' });
    }
  });

  router.post('/tasks/:taskId/note', requireAuth, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.params.taskId, 128);
      const note = sanitizeText(req.body?.note, 2000);
      if (!note) throw new HttpError(400, 'يرجى كتابة نص الملاحظة قبل الحفظ.');
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة غير موجودة.');
        if (task.assigneeId !== actor.uid) {
          throw new HttpError(403, 'هذه المهمة غير مسندة لحسابك الحالي.');
        }
        if (task.status === 'approved') {
          throw new HttpError(400, 'تم اعتماد هذه المهمة مسبقاً ولا يمكن تعديلها.');
        }

        db.prepare('UPDATE tasks SET assigneeNotes = ?, updatedAt = ? WHERE id = ?').run(
          note,
          riyadh.iso,
          taskId
        );

        insertActivityLog({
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
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر حفظ الملاحظة.' });
    }
  });

  router.post('/tasks/:taskId/deliver', requireAuth, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.params.taskId, 128);
      const cleanNotes = sanitizeText(req.body?.notes, 2000) || null;
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة غير موجودة.');
        if (task.assigneeId !== actor.uid) {
          throw new HttpError(403, 'هذه المهمة غير مسندة لحسابك الحالي.');
        }
        if (task.status === 'approved') {
          throw new HttpError(400, 'تم اعتماد هذه المهمة مسبقاً ولا يمكن تعديلها.');
        }

        db.prepare(
          `UPDATE tasks SET
            status = 'awaiting_review', actualDeliveryDate = ?, actualDeliveryTime = ?,
            deliveredAtServer = ?, assigneeNotes = COALESCE(?, assigneeNotes), updatedAt = ?
           WHERE id = ?`
        ).run(riyadh.date, riyadh.time, riyadh.display, cleanNotes, riyadh.iso, taskId);

        db.prepare(
          `INSERT INTO deliveries (
            id, orderId, orderNumber, taskId, taskType, assigneeId, assigneeName,
            action, actualDeliveryDate, actualDeliveryTime, riyadhTimestamp, notes,
            actorId, actorName, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
        );

        insertActivityLog({
          actor,
          actionType: 'delivery_submitted',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: String(task.taskType),
          summary: `تسجيل تسليم المواد لمهمة "${String(task.taskType)}" بتوقيت الرياض (${riyadh.date} ${riyadh.time})`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ date: riyadh.date, time: riyadh.time });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تسجيل التسليم.' });
    }
  });

  // Admin Task Review Actions
  router.post('/tasks/:taskId/approve', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.params.taskId, 128);
      const adminNotes = sanitizeText(req.body?.adminNotes, 2000) || null;
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة غير موجودة.');

        const order = db
          .prepare('SELECT * FROM weddingOrders WHERE id = ?')
          .get(String(task.orderId)) as Record<string, unknown> | undefined;
        if (!order) throw new HttpError(404, 'الطلب غير موجود.');

        const wasApproved = task.status === 'approved';
        const newApprovedCount = wasApproved
          ? Number(order.approvedTasksCount || 0)
          : Number(order.approvedTasksCount || 0) + 1;

        db.prepare(
          `UPDATE tasks SET status = 'approved', approvedAtServer = ?, adminNotes = COALESCE(?, adminNotes), updatedAt = ? WHERE id = ?`
        ).run(riyadh.display, adminNotes, riyadh.iso, taskId);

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

        db.prepare(
          `UPDATE weddingOrders SET approvedTasksCount = ?, clientDeliveryStatus = ?, orderStatus = ?, updatedAt = ? WHERE id = ?`
        ).run(newApprovedCount, nextDeliveryStatus, nextOrderStatus, riyadh.iso, String(order.id));

        db.prepare(
          `INSERT INTO deliveries (
            id, orderId, orderNumber, taskId, taskType, assigneeId, assigneeName,
            action, riyadhTimestamp, notes, actorId, actorName, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?)`
        ).run(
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
        );

        insertActivityLog({
          actor,
          actionType: 'task_approved',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: String(task.taskType),
          summary: `اعتماد المدير لتسليم مهمة "${String(task.taskType)}" (${String(task.assigneeName)})`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر اعتماد المهمة.' });
    }
  });

  router.post('/tasks/:taskId/revise', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.params.taskId, 128);
      const revisionNote = sanitizeText(req.body?.revisionNote, 1500);
      if (!revisionNote) throw new HttpError(400, 'يرجى كتابة تفاصيل التعديل المطلوب.');
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة غير موجودة.');

        const order = db
          .prepare('SELECT * FROM weddingOrders WHERE id = ?')
          .get(String(task.orderId)) as Record<string, unknown> | undefined;
        if (!order) throw new HttpError(404, 'الطلب غير موجود.');

        const newDueDate = sanitizeText(req.body?.newDueDate, 20) || String(task.dueDate);
        const newDueTime = sanitizeText(req.body?.newDueTime, 20) || String(task.dueTime);

        const wasApproved = task.status === 'approved';
        const newApprovedCount = wasApproved
          ? Math.max(0, Number(order.approvedTasksCount || 1) - 1)
          : Number(order.approvedTasksCount || 0);

        db.prepare(
          `UPDATE tasks SET status = 'needs_revision', revisionNote = ?, revisionRequestedAtServer = ?, dueDate = ?, dueTime = ?, updatedAt = ? WHERE id = ?`
        ).run(revisionNote, riyadh.display, newDueDate, newDueTime, riyadh.iso, taskId);

        const nextDelivery =
          order.clientDeliveryStatus === 'ready_for_delivery'
            ? 'not_delivered'
            : String(order.clientDeliveryStatus);

        db.prepare(
          `UPDATE weddingOrders SET approvedTasksCount = ?, orderStatus = 'in_progress', clientDeliveryStatus = ?, updatedAt = ? WHERE id = ?`
        ).run(newApprovedCount, nextDelivery, riyadh.iso, String(order.id));

        db.prepare(
          `INSERT INTO deliveries (
            id, orderId, orderNumber, taskId, taskType, assigneeId, assigneeName,
            action, riyadhTimestamp, notes, newDueDate, newDueTime, actorId, actorName, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'revision_requested', ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
        );

        insertActivityLog({
          actor,
          actionType: 'revision_requested',
          orderId: String(task.orderId),
          orderNumber: String(task.orderNumber),
          taskId,
          taskTitle: String(task.taskType),
          summary: `طلب تعديل على مهمة "${String(task.taskType)}" (${String(task.assigneeName)}): ${sanitizeText(revisionNote, 200)}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر إرجاع المهمة للتعديل.' });
    }
  });

  // ------------------------------------------------------------------
  // Financial Disbursements & Reversals (Admin)
  // ------------------------------------------------------------------
  router.post('/payments', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const taskId = sanitizeText(req.body?.taskId, 128);
      const requestedAmount = Number(Number(req.body?.amount).toFixed(2));
      const paymentMethod = sanitizeText(req.body?.paymentMethod, 60);
      const transferReference = sanitizeText(req.body?.transferReference, 100) || null;
      const notes = sanitizeText(req.body?.notes, 1000) || null;

      if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
        throw new HttpError(400, 'يجب أن يكون مبلغ الصرف أكبر من صفر.');
      }
      if (paymentMethod.length < 2) {
        throw new HttpError(400, 'يرجى تحديد طريقة الدفع.');
      }

      const riyadh = getRiyadhParts();
      const receiptNumber = runInTransaction(() => {
        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
          | Record<string, unknown>
          | undefined;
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

        const newPaid = Number((Number(task.paidAmount || 0) + requestedAmount).toFixed(2));
        const newRemaining = Number((Number(task.agreedAmount || 0) - newPaid).toFixed(2));
        const newPaymentStatus = newRemaining <= 0 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

        const receipt = `PAY-${riyadh.date.replace(/-/g, '')}-${crypto
          .randomBytes(2)
          .toString('hex')
          .toUpperCase()}`;

        db.prepare(
          `INSERT INTO payments (
            id, receiptNumber, entryType, orderId, orderNumber, taskId, taskType,
            recipientId, recipientName, recipientRole, amount, paymentDate, paymentTime,
            paymentMethod, transferReference, notes, approvedById, approvedByName, createdAt
          ) VALUES (?, ?, 'disbursement', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
        );

        db.prepare(
          'UPDATE tasks SET paidAmount = ?, remainingAmount = ?, paymentStatus = ?, updatedAt = ? WHERE id = ?'
        ).run(newPaid, newRemaining, newPaymentStatus, riyadh.iso, taskId);

        insertActivityLog({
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
        });

        return receipt;
      });

      res.status(201).json({ receiptNumber });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تسجيل الصرف.' });
    }
  });

  router.post('/payments/:paymentId/reverse', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const paymentId = sanitizeText(req.params.paymentId, 128);
      const reason = sanitizeText(req.body?.reason, 1000);
      if (!reason) throw new HttpError(400, 'يرجى كتابة سبب التسوية والعكس المالي.');

      const riyadh = getRiyadhParts();
      const revReceipt = runInTransaction(() => {
        const orig = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId) as
          | Record<string, unknown>
          | undefined;
        if (!orig) throw new HttpError(404, 'عملية الصرف غير موجودة.');
        if (orig.entryType !== 'disbursement') {
          throw new HttpError(400, 'يمكن عكس عمليات الصرف الأصلية فقط.');
        }

        const existingReversal = db
          .prepare("SELECT id FROM payments WHERE entryType = 'reversal' AND relatedPaymentId = ?")
          .get(paymentId);
        if (existingReversal) {
          throw new HttpError(400, 'تمت تسوية وعكس هذه العملية مسبقاً.');
        }

        const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(String(orig.taskId)) as
          | Record<string, unknown>
          | undefined;
        if (!task) throw new HttpError(404, 'المهمة المرتبطة غير موجودة.');

        const origAmount = Number(orig.amount || 0);
        const currentPaid = Number(task.paidAmount || 0);
        if (origAmount > currentPaid) {
          throw new HttpError(400, 'قيمة العكس تتجاوز إجمالي المبالغ المصروفة حالياً على المهمة.');
        }

        const newPaid = Number((currentPaid - origAmount).toFixed(2));
        const newRemaining = Number((Number(task.agreedAmount || 0) - newPaid).toFixed(2));
        const newPaymentStatus = newRemaining <= 0 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

        const receipt = `REV-${riyadh.date.replace(/-/g, '')}-${crypto
          .randomBytes(2)
          .toString('hex')
          .toUpperCase()}`;

        db.prepare(
          `INSERT INTO payments (
            id, receiptNumber, entryType, relatedPaymentId, orderId, orderNumber, taskId, taskType,
            recipientId, recipientName, recipientRole, amount, paymentDate, paymentTime,
            paymentMethod, notes, approvedById, approvedByName, createdAt
          ) VALUES (?, ?, 'reversal', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
        );

        db.prepare(
          'UPDATE tasks SET paidAmount = ?, remainingAmount = ?, paymentStatus = ?, updatedAt = ? WHERE id = ?'
        ).run(newPaid, newRemaining, newPaymentStatus, riyadh.iso, String(orig.taskId));

        insertActivityLog({
          actor,
          actionType: 'payment_reversed',
          orderId: String(orig.orderId),
          orderNumber: String(orig.orderNumber),
          taskId: String(orig.taskId),
          taskTitle: String(orig.taskType),
          summary: `تسوية وعكس صرف ${String(orig.receiptNumber)} بمبلغ ${origAmount} ر.س (${reason})`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });

        return receipt;
      });

      res.status(201).json({ receiptNumber: revReceipt });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تنفيذ العكس المالي.' });
    }
  });

  // ------------------------------------------------------------------
  // Admin Purchases (Services & General)
  // ------------------------------------------------------------------
  router.post('/purchases', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const category = req.body?.category;
      if (category !== 'services' && category !== 'general') {
        throw new HttpError(400, 'يرجى تحديد تصنيف المشتريات (خدمات أو عامة).');
      }
      const title = sanitizeText(req.body?.title, 180);
      const vendorName = sanitizeText(req.body?.vendorName, 140) || null;
      const orderId = sanitizeText(req.body?.orderId, 128) || null;
      const amount = Number(Number(req.body?.amount).toFixed(2));
      const purchaseDate = sanitizeText(req.body?.purchaseDate, 20) || getRiyadhParts().date;
      const paymentMethod = sanitizeText(req.body?.paymentMethod, 60);
      const invoiceReference = sanitizeText(req.body?.invoiceReference, 100) || null;
      const notes = sanitizeText(req.body?.notes, 1500) || null;

      if (title.length < 2) throw new HttpError(400, 'يرجى كتابة اسم البند أو المشتريات (حرفان على الأقل).');
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new HttpError(400, 'يجب أن يكون مبلغ الشراء أكبر من صفر.');
      }
      if (paymentMethod.length < 2) throw new HttpError(400, 'يرجى تحديد طريقة الدفع.');

      const riyadh = getRiyadhParts();
      const created = runInTransaction(() => {
        let orderNumber: string | null = null;
        if (orderId) {
          const order = db
            .prepare('SELECT orderNumber FROM weddingOrders WHERE id = ?')
            .get(orderId) as { orderNumber: string } | undefined;
          if (!order) throw new HttpError(404, 'الطلب المرتبط غير موجود.');
          orderNumber = order.orderNumber;
        }

        const counterRow = db
          .prepare('SELECT nextNumber FROM counters WHERE id = ?')
          .get('purchases') as { nextNumber: number } | undefined;
        const nextNum = counterRow ? Number(counterRow.nextNumber) : 1;
        const purchaseNumber = `PUR-${String(nextNum).padStart(4, '0')}`;

        db.prepare(
          `INSERT INTO counters (id, nextNumber, updatedAt)
           VALUES ('purchases', ?, ?)
           ON CONFLICT(id) DO UPDATE SET nextNumber = excluded.nextNumber, updatedAt = excluded.updatedAt`
        ).run(nextNum + 1, riyadh.iso);

        const id = generateServerId('pur');
        db.prepare(
          `INSERT INTO purchases (
            id, purchaseNumber, category, title, vendorName, orderId, orderNumber,
            amount, purchaseDate, paymentMethod, invoiceReference, notes,
            createdBy, createdByName, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
        );

        insertActivityLog({
          actor,
          actionType: 'purchase_created',
          orderId,
          orderNumber,
          summary: `تسجيل عملية شراء ${purchaseNumber} (${category === 'services' ? 'خدمات' : 'عامة'}): ${title} بمبلغ ${amount} ر.س`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });

        return db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
      });

      res.status(201).json({ purchase: created });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تسجيل عملية الشراء.' });
    }
  });

  router.patch('/purchases/:purchaseId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const purchaseId = sanitizeText(req.params.purchaseId, 128);
      const riyadh = getRiyadhParts();

      const updated = runInTransaction(() => {
        const existing = db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId) as
          | Record<string, unknown>
          | undefined;
        if (!existing) throw new HttpError(404, 'سجل الشراء غير موجود.');

        const category = req.body?.category ?? existing.category;
        if (category !== 'services' && category !== 'general') {
          throw new HttpError(400, 'تصنيف المشتريات غير صالح.');
        }
        const title = sanitizeText(req.body?.title ?? existing.title, 180);
        const vendorName = sanitizeText(req.body?.vendorName ?? existing.vendorName, 140) || null;
        const orderId =
          req.body?.orderId !== undefined
            ? sanitizeText(req.body.orderId, 128) || null
            : (existing.orderId as string | null);
        const amount = Number(Number(req.body?.amount ?? existing.amount).toFixed(2));
        const purchaseDate = sanitizeText(req.body?.purchaseDate ?? existing.purchaseDate, 20);
        const paymentMethod = sanitizeText(req.body?.paymentMethod ?? existing.paymentMethod, 60);
        const invoiceReference =
          sanitizeText(req.body?.invoiceReference ?? existing.invoiceReference, 100) || null;
        const notes = sanitizeText(req.body?.notes ?? existing.notes, 1500) || null;

        if (title.length < 2) throw new HttpError(400, 'يرجى كتابة اسم البند أو المشتريات.');
        if (!Number.isFinite(amount) || amount <= 0) {
          throw new HttpError(400, 'يجب أن يكون مبلغ الشراء أكبر من صفر.');
        }

        let orderNumber: string | null = null;
        if (orderId) {
          const order = db
            .prepare('SELECT orderNumber FROM weddingOrders WHERE id = ?')
            .get(orderId) as { orderNumber: string } | undefined;
          if (!order) throw new HttpError(404, 'الطلب المرتبط غير موجود.');
          orderNumber = order.orderNumber;
        }

        db.prepare(
          `UPDATE purchases SET
            category = ?, title = ?, vendorName = ?, orderId = ?, orderNumber = ?,
            amount = ?, purchaseDate = ?, paymentMethod = ?, invoiceReference = ?, notes = ?, updatedAt = ?
           WHERE id = ?`
        ).run(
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
        );

        insertActivityLog({
          actor,
          actionType: 'purchase_updated',
          orderId,
          orderNumber,
          summary: `تعديل سجل شراء ${String(existing.purchaseNumber)}: ${title} (${amount} ر.س)`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });

        return db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId);
      });

      res.json({ purchase: updated });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر تعديل سجل الشراء.' });
    }
  });

  router.delete('/purchases/:purchaseId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const actor = req.user!;
      const purchaseId = sanitizeText(req.params.purchaseId, 128);
      const riyadh = getRiyadhParts();

      runInTransaction(() => {
        const existing = db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId) as
          | Record<string, unknown>
          | undefined;
        if (!existing) throw new HttpError(404, 'سجل الشراء غير موجود.');

        db.prepare('DELETE FROM purchases WHERE id = ?').run(purchaseId);
        insertActivityLog({
          actor,
          actionType: 'purchase_deleted',
          orderId: (existing.orderId as string | null) ?? null,
          orderNumber: (existing.orderNumber as string | null) ?? null,
          summary: `حذف سجل شراء ${String(existing.purchaseNumber)}: ${String(existing.title)}`,
          riyadhTimestamp: riyadh.display,
          nowIso: riyadh.iso,
        });
      });

      res.json({ deleted: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'تعذر حذف سجل الشراء.' });
    }
  });

  // Audit Export Authorization
  router.post('/reports/audit-export', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const reportType = sanitizeText(req.body?.reportType, 80);
    const format = sanitizeText(req.body?.format, 20);
    if (!reportType || (format !== 'pdf' && format !== 'excel')) {
      res.status(400).json({ error: 'بيانات التصدير غير صالحة' });
      return;
    }
    res.json({
      authorized: true,
      reportType,
      format,
      exportedAt: getRiyadhParts(),
      exportedByUid: req.user!.uid,
    });
  });

  return router;
}
