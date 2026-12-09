import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth';
import {
  auth,
  db,
  getSecondaryAuth,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  AccountStatus,
  ActivityLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  ClientDeliveryStatus,
  DEFAULT_PACKAGE_TYPES,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_SPECIALTIES,
  DEFAULT_TASK_TYPES,
  DeliveryRecord,
  PaymentTransaction,
  ProductionTask,
  SystemSettings,
  UserAccount,
  UserInvite,
  WeddingOrder,
} from '../types/models';
import { fetchAuthoritativeRiyadhTime, getLocalRiyadhNow } from '../utils/riyadhTime';
import { generateDocId, sanitizeStr, sha256Hex } from '../utils/cryptoHelpers';

export const DEFAULT_SETTINGS: Omit<SystemSettings, 'updatedAt'> = {
  studioName: 'ART MOMENT',
  specialties: DEFAULT_SPECIALTIES,
  taskTypes: DEFAULT_TASK_TYPES,
  packageTypes: DEFAULT_PACKAGE_TYPES,
  paymentMethods: DEFAULT_PAYMENT_METHODS,
};

function getSafeActorName(actor: UserAccount): string {
  const cleaned = sanitizeStr(actor.fullName, 120);
  return cleaned.length >= 2 ? cleaned : 'مستخدم ART MOMENT';
}

export async function ensureSystemSettings(): Promise<SystemSettings> {
  const path = 'settings/global';
  try {
    const ref = doc(db, 'settings', 'global');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as SystemSettings;
    }
    const payload = {
      ...DEFAULT_SETTINGS,
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return { ...DEFAULT_SETTINGS };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateSystemSettings(settings: Omit<SystemSettings, 'updatedAt'>): Promise<void> {
  const path = 'settings/global';
  try {
    const ref = doc(db, 'settings', 'global');
    const cleanStudio = sanitizeStr(settings.studioName, 120);
    const specialties = settings.specialties.slice(0, 30).map((s) => sanitizeStr(s, 80)).filter(Boolean);
    const taskTypes = settings.taskTypes.slice(0, 30).map((s) => sanitizeStr(s, 100)).filter(Boolean);
    const packageTypes = settings.packageTypes.slice(0, 30).map((s) => sanitizeStr(s, 120)).filter(Boolean);
    const paymentMethods = settings.paymentMethods.slice(0, 20).map((s) => sanitizeStr(s, 60)).filter(Boolean);
    await setDoc(ref, {
      studioName: cleanStudio.length >= 2 ? cleanStudio : 'ART MOMENT',
      specialties: specialties.length > 0 ? specialties : DEFAULT_SPECIALTIES,
      taskTypes: taskTypes.length > 0 ? taskTypes : DEFAULT_TASK_TYPES,
      packageTypes: packageTypes.length > 0 ? packageTypes : DEFAULT_PACKAGE_TYPES,
      paymentMethods: paymentMethods.length > 0 ? paymentMethods : DEFAULT_PAYMENT_METHODS,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Resolves the signed-in Firebase user's profile:
 * 1) Checks users/{uid}.
 * 2) If missing and email == BOOTSTRAPPED_ADMIN_EMAIL (verified), creates the first Admin account safely.
 * 3) If missing and verified email matches an active Admin-issued invite in invites/{sha256(email)}, claims it atomically.
 * 4) Otherwise returns null (closed registration enforced).
 */
export async function resolveOrClaimUserProfile(): Promise<UserAccount | null> {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) return null;

  const userPath = `users/${firebaseUser.uid}`;
  try {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserAccount;
    }

    const email = (firebaseUser.email || '').trim().toLowerCase();
    if (!email || !firebaseUser.emailVerified) {
      return null;
    }

    const riyadhNow = getLocalRiyadhNow();

    // Bootstrapped first Admin
    if (email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      const rawName = sanitizeStr(firebaseUser.displayName || 'المدير العام – ART MOMENT', 120);
      const rawUsername = sanitizeStr(email.split('@')[0], 60);
      const adminProfile: UserAccount = {
        uid: firebaseUser.uid,
        fullName: rawName.length >= 2 ? rawName : 'المدير العام – ART MOMENT',
        username: rawUsername.length >= 2 ? rawUsername : 'admin',
        email,
        phone: '0500000000',
        role: 'admin',
        specialty: 'إدارة الإنتاج',
        status: 'active',
        joinedDate: riyadhNow.date,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(userRef, adminProfile);
      batch.set(doc(db, 'staffDirectory', firebaseUser.uid), {
        uid: firebaseUser.uid,
        fullName: adminProfile.fullName,
        role: 'admin',
        specialty: adminProfile.specialty,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return adminProfile;
    }

    // Check pre-authorized invite by deterministic email hash
    const inviteId = await sha256Hex(email);
    const inviteRef = doc(db, 'invites', inviteId);
    const inviteSnap = await getDoc(inviteRef);
    if (!inviteSnap.exists()) {
      return null;
    }
    const invite = inviteSnap.data() as UserInvite;
    if (invite.status !== 'active') {
      return null;
    }

    const staffProfile: UserAccount = {
      uid: firebaseUser.uid,
      fullName: sanitizeStr(invite.fullName, 120),
      username: sanitizeStr(invite.username, 60),
      email,
      phone: sanitizeStr(invite.phone, 30),
      role: invite.role,
      specialty: sanitizeStr(invite.specialty, 80),
      status: 'active',
      joinedDate: invite.joinedDate || riyadhNow.date,
      inviteId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(userRef, staffProfile);
    batch.set(doc(db, 'staffDirectory', firebaseUser.uid), {
      uid: firebaseUser.uid,
      fullName: staffProfile.fullName,
      role: staffProfile.role,
      specialty: staffProfile.specialty,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
    batch.update(inviteRef, {
      claimedByUid: firebaseUser.uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return staffProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }
}

export interface CreateStaffInput {
  fullName: string;
  username: string;
  email: string;
  phone: string;
  role: 'employee' | 'freelancer';
  specialty: string;
  password?: string;
  mode: 'password_and_invite' | 'google_invite';
}

export async function createStaffMember(
  input: CreateStaffInput,
  actor: UserAccount
): Promise<{ status: 'created_with_password' | 'invited_only'; message: string }> {
  const email = input.email.trim().toLowerCase();
  const fullName = sanitizeStr(input.fullName, 120);
  const username = sanitizeStr(input.username, 60);
  const phone = sanitizeStr(input.phone, 30);
  const specialty = sanitizeStr(input.specialty, 80);
  const safeActorName = getSafeActorName(actor);

  if (fullName.length < 2) {
    throw new Error('يجب أن يتكون الاسم الكامل من حرفين على الأقل.');
  }
  if (username.length < 2) {
    throw new Error('يجب أن يتكون اسم المستخدم من حرفين على الأقل.');
  }
  if (phone.length < 5) {
    throw new Error('يجب أن يتكون رقم الجوال من 5 أرقام أو أحرف على الأقل.');
  }
  if (!email.includes('@') || email.length < 3) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
  }
  if (specialty.length < 2) {
    throw new Error('يرجى تحديد التخصص.');
  }

  const serverTime = await fetchAuthoritativeRiyadhTime();
  const inviteId = await sha256Hex(email);

  if (input.mode === 'password_and_invite' && input.password && input.password.length >= 6) {
    try {
      const secondaryAuth = getSecondaryAuth();
      const cred = await createUserWithEmailAndPassword(secondaryAuth, email, input.password);
      await sendEmailVerification(cred.user).catch(() => undefined);
      const newUid = cred.user.uid;
      await signOut(secondaryAuth);

      const batch = writeBatch(db);
      const userPayload: UserAccount = {
        uid: newUid,
        fullName,
        username,
        email,
        phone,
        role: input.role,
        specialty,
        status: 'active',
        joinedDate: serverTime.date,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'users', newUid), userPayload);
      batch.set(doc(db, 'staffDirectory', newUid), {
        uid: newUid,
        fullName: userPayload.fullName,
        role: userPayload.role,
        specialty: userPayload.specialty,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'activityLogs', generateDocId('log')), {
        actorId: actor.uid,
        actorName: safeActorName,
        actorRole: actor.role,
        actionType: 'staff_created',
        summary: sanitizeStr(
          `إنشاء حساب ${input.role === 'employee' ? 'موظف' : 'متعاون'}: ${userPayload.fullName} (${userPayload.specialty})`,
          500
        ),
        riyadhTimestamp: serverTime.display,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      return {
        status: 'created_with_password',
        message: 'تم إنشاء الحساب بنجاح وإرسال رسالة تأكيد البريد الإلكتروني للمستخدم.',
      };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        throw new Error('البريد الإلكتروني مسجل مسبقاً في نظام المصادقة.');
      }
      if (code !== 'auth/operation-not-allowed') {
        throw new Error(err instanceof Error ? err.message : 'تعذر إنشاء الحساب.');
      }
      // Fall through to invite creation if Email/Password provider is not yet enabled in Firebase Console
    }
  }

  try {
    const inviteRef = doc(db, 'invites', inviteId);
    const existingInviteSnap = await getDoc(inviteRef);

    if (existingInviteSnap.exists()) {
      const existingData = existingInviteSnap.data() as UserInvite;
      if (existingData.claimedByUid) {
        throw new Error('هذا البريد الإلكتروني مفعل ومربوط بحساب مستخدم حالي.');
      }
    }

    const batch = writeBatch(db);
    if (existingInviteSnap.exists()) {
      batch.update(inviteRef, {
        fullName,
        username,
        phone,
        role: input.role,
        specialty,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(inviteRef, {
        email,
        fullName,
        username,
        phone,
        role: input.role,
        specialty,
        status: 'active',
        joinedDate: serverTime.date,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'activityLogs', generateDocId('log')), {
      actorId: actor.uid,
      actorName: safeActorName,
      actorRole: actor.role,
      actionType: 'staff_invited',
      summary: sanitizeStr(`إضافة دعوة دخول معتمدة لـ ${fullName} (${email})`, 500),
      riyadhTimestamp: serverTime.display,
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      status: 'invited_only',
      message:
        input.mode === 'password_and_invite'
          ? 'مزود البريد وكلمة المرور غير مفعل حالياً في Firebase Console، لذا تم إنشاء دعوة دخول معتمدة عبر Google بنجاح.'
          : 'تمت إضافة دعوة الدخول المعتمدة بنجاح. يمكن للمستخدم تسجيل الدخول بحساب Google المرتبط بهذا البريد.',
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('مفعل ومربوط')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `invites/${inviteId}`);
  }
}

export async function toggleStaffStatus(
  targetUser: UserAccount,
  newStatus: AccountStatus,
  actor: UserAccount
): Promise<void> {
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const batch = writeBatch(db);
  try {
    batch.update(doc(db, 'users', targetUser.uid), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'staffDirectory', targetUser.uid), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'activityLogs', generateDocId('log')), {
      actorId: actor.uid,
      actorName: getSafeActorName(actor),
      actorRole: actor.role,
      actionType: 'staff_status_changed',
      summary: sanitizeStr(
        `${newStatus === 'suspended' ? 'إيقاف' : 'إعادة تفعيل'} حساب ${targetUser.fullName}`,
        500
      ),
      previousValues: targetUser.status,
      newValues: newStatus,
      riyadhTimestamp: serverTime.display,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export interface CreateOrderInput {
  customerName: string;
  customerPhone: string;
  groomName: string;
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
  actor: UserAccount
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

  const serverTime = await fetchAuthoritativeRiyadhTime();
  const orderId = generateDocId('ord');
  const customerId = generateDocId('cust');
  const logId = generateDocId('log');

  try {
    const orderNumber = await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'counters', 'weddingOrders');
      const counterSnap = await tx.get(counterRef);
      const nextNum = counterSnap.exists() ? Number(counterSnap.data().nextNumber || 1) : 1;
      const formattedNum = `AM-${String(nextNum).padStart(4, '0')}`;

      tx.set(counterRef, {
        nextNumber: nextNum + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'customers', customerId), {
        fullName: sanitizeStr(input.customerName, 120),
        phone: sanitizeStr(input.customerPhone, 30),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const total = Math.max(0, Number(input.packageTotal) || 0);
      const paid = Math.min(total, Math.max(0, Number(input.clientPaidAmount) || 0));
      const remaining = Number((total - paid).toFixed(2));

      const orderDoc: Record<string, unknown> = {
        orderNumber: formattedNum,
        customerId,
        customerName: sanitizeStr(input.customerName, 120),
        customerPhone: sanitizeStr(input.customerPhone, 30),
        groomName: sanitizeStr(input.groomName, 120),
        eventType: sanitizeStr(input.eventType, 80) || 'حفل زفاف',
        weddingDate: sanitizeStr(input.weddingDate, 20),
        weddingTime: sanitizeStr(input.weddingTime, 20),
        eventLocation: sanitizeStr(input.eventLocation, 200),
        packageType: sanitizeStr(input.packageType, 120),
        packageTotal: total,
        clientPaidAmount: paid,
        clientRemainingAmount: remaining,
        agreedDeliveryDate: sanitizeStr(input.agreedDeliveryDate, 20),
        agreedDeliveryTime: sanitizeStr(input.agreedDeliveryTime, 20),
        clientDeliveryStatus: 'not_delivered',
        orderStatus: 'new',
        totalTasksCount: 0,
        approvedTasksCount: 0,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (input.brideName?.trim()) orderDoc.brideName = sanitizeStr(input.brideName, 120);
      if (input.packageDescription?.trim())
        orderDoc.packageDescription = sanitizeStr(input.packageDescription, 2000);
      if (input.adminNotes?.trim()) orderDoc.adminNotes = sanitizeStr(input.adminNotes, 2000);

      tx.set(doc(db, 'weddingOrders', orderId), orderDoc);

      tx.set(doc(db, 'activityLogs', logId), {
        actorId: actor.uid,
        actorName: getSafeActorName(actor),
        actorRole: actor.role,
        actionType: 'order_created',
        orderId,
        orderNumber: formattedNum,
        summary: sanitizeStr(
          `إنشاء طلب زواج جديد ${formattedNum} للعريس ${sanitizeStr(input.groomName, 120)}`,
          500
        ),
        newValues: sanitizeStr(`قيمة الباقة: ${total} ر.س | المستلم: ${paid} ر.س`, 2000),
        riyadhTimestamp: serverTime.display,
        createdAt: serverTimestamp(),
      });

      return formattedNum;
    });

    return { orderId, orderNumber };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `weddingOrders/${orderId}`);
  }
}

export async function updateWeddingOrder(
  order: WeddingOrder,
  updates: Partial<CreateOrderInput>,
  actor: UserAccount
): Promise<void> {
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const total = Math.max(0, Number(updates.packageTotal ?? order.packageTotal));
  const paid = Math.min(total, Math.max(0, Number(updates.clientPaidAmount ?? order.clientPaidAmount)));
  const remaining = Number((total - paid).toFixed(2));

  try {
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      customerName: sanitizeStr(updates.customerName ?? order.customerName, 120),
      customerPhone: sanitizeStr(updates.customerPhone ?? order.customerPhone, 30),
      groomName: sanitizeStr(updates.groomName ?? order.groomName, 120),
      eventType: sanitizeStr(updates.eventType ?? order.eventType, 80),
      weddingDate: sanitizeStr(updates.weddingDate ?? order.weddingDate, 20),
      weddingTime: sanitizeStr(updates.weddingTime ?? order.weddingTime, 20),
      eventLocation: sanitizeStr(updates.eventLocation ?? order.eventLocation, 200),
      packageType: sanitizeStr(updates.packageType ?? order.packageType, 120),
      packageTotal: total,
      clientPaidAmount: paid,
      clientRemainingAmount: remaining,
      agreedDeliveryDate: sanitizeStr(updates.agreedDeliveryDate ?? order.agreedDeliveryDate, 20),
      agreedDeliveryTime: sanitizeStr(updates.agreedDeliveryTime ?? order.agreedDeliveryTime, 20),
      updatedAt: serverTimestamp(),
    };
    if ((updates.brideName ?? order.brideName)?.trim()) {
      payload.brideName = sanitizeStr(updates.brideName ?? order.brideName, 120);
    }
    if ((updates.packageDescription ?? order.packageDescription)?.trim()) {
      payload.packageDescription = sanitizeStr(
        updates.packageDescription ?? order.packageDescription,
        2000
      );
    }
    if ((updates.adminNotes ?? order.adminNotes)?.trim()) {
      payload.adminNotes = sanitizeStr(updates.adminNotes ?? order.adminNotes, 2000);
    }

    batch.update(doc(db, 'weddingOrders', order.id), payload);
    batch.set(doc(db, 'activityLogs', generateDocId('log')), {
      actorId: actor.uid,
      actorName: getSafeActorName(actor),
      actorRole: actor.role,
      actionType: 'order_updated',
      orderId: order.id,
      orderNumber: order.orderNumber,
      summary: sanitizeStr(`تعديل بيانات الطلب ${order.orderNumber}`, 500),
      previousValues: sanitizeStr(
        `الإجمالي: ${order.packageTotal} | المستلم: ${order.clientPaidAmount}`,
        2000
      ),
      newValues: sanitizeStr(`الإجمالي: ${total} | المستلم: ${paid}`, 2000),
      riyadhTimestamp: serverTime.display,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `weddingOrders/${order.id}`);
  }
}

export interface AssignTaskInput {
  order: WeddingOrder;
  taskType: string;
  assignee: UserAccount;
  description?: string;
  assignedDate: string;
  startDate: string;
  dueDate: string;
  dueTime: string;
  agreedAmount: number;
  adminNotes?: string;
}

export async function assignTaskToOrder(
  input: AssignTaskInput,
  actor: UserAccount
): Promise<string> {
  if (input.assignee.role === 'admin') {
    throw new Error('يجب إسناد المهمة إلى موظف أو متعاون.');
  }
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const taskId = generateDocId('task');
  const logId = generateDocId('log');
  const agreed = Math.max(0, Number(input.agreedAmount) || 0);

  try {
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'weddingOrders', input.order.id);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('الطلب غير موجود.');
      const currentOrder = orderSnap.data() as WeddingOrder;

      const taskDoc: Record<string, unknown> = {
        orderId: input.order.id,
        orderNumber: currentOrder.orderNumber,
        groomName: currentOrder.groomName,
        eventType: currentOrder.eventType,
        packageType: currentOrder.packageType,
        weddingDate: currentOrder.weddingDate,
        weddingTime: currentOrder.weddingTime,
        eventLocation: currentOrder.eventLocation,
        clientDeliveryDate: currentOrder.agreedDeliveryDate,
        clientDeliveryTime: currentOrder.agreedDeliveryTime,
        taskType: sanitizeStr(input.taskType, 100),
        assigneeId: input.assignee.uid,
        assigneeName: sanitizeStr(input.assignee.fullName, 120),
        assigneeRole: input.assignee.role,
        assignedDate: sanitizeStr(input.assignedDate, 20),
        startDate: sanitizeStr(input.startDate, 20),
        dueDate: sanitizeStr(input.dueDate, 20),
        dueTime: sanitizeStr(input.dueTime, 20),
        agreedAmount: agreed,
        paidAmount: 0,
        remainingAmount: agreed,
        paymentStatus: agreed === 0 ? 'paid' : 'unpaid',
        status: 'new',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (input.description?.trim()) taskDoc.description = sanitizeStr(input.description, 2000);
      if (input.adminNotes?.trim()) taskDoc.adminNotes = sanitizeStr(input.adminNotes, 2000);

      tx.set(doc(db, 'tasks', taskId), taskDoc);

      const newTotal = (currentOrder.totalTasksCount || 0) + 1;
      tx.update(orderRef, {
        totalTasksCount: newTotal,
        orderStatus: 'in_progress',
        clientDeliveryStatus:
          currentOrder.clientDeliveryStatus === 'ready_for_delivery'
            ? 'not_delivered'
            : currentOrder.clientDeliveryStatus,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'activityLogs', logId), {
        actorId: actor.uid,
        actorName: getSafeActorName(actor),
        actorRole: actor.role,
        actionType: 'task_assigned',
        orderId: input.order.id,
        orderNumber: currentOrder.orderNumber,
        taskId,
        taskTitle: sanitizeStr(input.taskType, 150),
        summary: sanitizeStr(
          `إسناد مهمة "${sanitizeStr(input.taskType, 100)}" إلى ${input.assignee.fullName} بمستحق ${agreed} ر.س`,
          500
        ),
        riyadhTimestamp: serverTime.display,
        createdAt: serverTimestamp(),
      });
    });

    return taskId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tasks/${taskId}`);
  }
}

export async function updateTaskCompensation(
  task: ProductionTask,
  newAgreedAmount: number,
  actor: UserAccount
): Promise<void> {
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const safeAgreed = Math.max(0, Number(newAgreedAmount) || 0);
  if (safeAgreed < task.paidAmount) {
    throw new Error('لا يمكن تقليص قيمة المستحق لأقل من المبلغ المصروف فعلياً.');
  }
  const newRemaining = Number((safeAgreed - task.paidAmount).toFixed(2));
  const paymentStatus =
    newRemaining <= 0 ? 'paid' : task.paidAmount > 0 ? 'partial' : 'unpaid';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tasks', task.id), {
      agreedAmount: safeAgreed,
      remainingAmount: newRemaining,
      paymentStatus,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'activityLogs', generateDocId('log')), {
      actorId: actor.uid,
      actorName: getSafeActorName(actor),
      actorRole: actor.role,
      actionType: 'compensation_updated',
      orderId: task.orderId,
      orderNumber: task.orderNumber,
      taskId: task.id,
      taskTitle: sanitizeStr(task.taskType, 150),
      summary: sanitizeStr(`تعديل المستحق المالي لمهمة ${task.taskType} (${task.assigneeName})`, 500),
      previousValues: `${task.agreedAmount} ر.س`,
      newValues: `${safeAgreed} ر.س`,
      riyadhTimestamp: serverTime.display,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

// ------------------------------------------------------------
// Staff Operational Actions
// ------------------------------------------------------------
function assertStaffCanMutateTask(task: ProductionTask, actor: UserAccount) {
  if (task.assigneeId !== actor.uid) {
    throw new Error('هذه المهمة غير مسندة لحسابك الحالي.');
  }
  if (task.status === 'approved') {
    throw new Error('تم اعتماد هذه المهمة مسبقاً ولا يمكن تعديلها.');
  }
}

async function logTaskUpdateContext(
  action: string,
  task: ProductionTask,
  actor: UserAccount,
  taskUpdate: Record<string, unknown>
) {
  const existingRecord = task as unknown as Record<string, unknown>;
  const existingKeys = Object.keys(existingRecord).filter((k) => k !== 'id').sort();
  const strLens: Record<string, number> = {};
  for (const k of existingKeys) {
    const v = existingRecord[k];
    if (typeof v === 'string') strLens[k] = v.length;
  }
  const updateStrLens: Record<string, number> = {};
  for (const [k, v] of Object.entries(taskUpdate)) {
    if (typeof v === 'string') updateStrLens[k] = v.length;
  }

  let serverTaskInfo: Record<string, unknown> | null = null;
  let serverUserInfo: Record<string, unknown> | null = null;
  try {
    const sTaskSnap = await getDocFromServer(doc(db, 'tasks', task.id));
    if (sTaskSnap.exists()) {
      const sd = sTaskSnap.data() as Record<string, unknown>;
      serverTaskInfo = {
        keys: Object.keys(sd).sort(),
        status: sd.status,
        assigneeIdMatch: sd.assigneeId === auth.currentUser?.uid,
        createdAtIsTs: sd.createdAt instanceof Timestamp,
        updatedAtIsTs: sd.updatedAt instanceof Timestamp,
        idChecks: {
          taskId: /^[a-zA-Z0-9_-]+$/.test(task.id),
          orderId: typeof sd.orderId === 'string' && /^[a-zA-Z0-9_-]+$/.test(sd.orderId),
          assigneeId: typeof sd.assigneeId === 'string' && /^[a-zA-Z0-9_-]+$/.test(sd.assigneeId),
          createdBy: typeof sd.createdBy === 'string' && /^[a-zA-Z0-9_-]+$/.test(sd.createdBy),
        },
      };
    } else {
      serverTaskInfo = { exists: false };
    }
  } catch (e) {
    serverTaskInfo = { readErr: e instanceof Error ? e.message : String(e) };
  }
  try {
    const sUserSnap = await getDocFromServer(doc(db, 'users', actor.uid));
    if (sUserSnap.exists()) {
      const ud = sUserSnap.data() as Record<string, unknown>;
      serverUserInfo = {
        role: ud.role,
        status: ud.status,
        uidMatch: ud.uid === auth.currentUser?.uid,
      };
    } else {
      serverUserInfo = { exists: false };
    }
  } catch (e) {
    serverUserInfo = { readErr: e instanceof Error ? e.message : String(e) };
  }

  console.error(
    'Task update diagnostic:',
    JSON.stringify({
      action,
      taskId: task.id,
      currentStatus: task.status,
      paymentStatus: task.paymentStatus,
      amounts: [task.agreedAmount, task.paidAmount, task.remainingAmount],
      actorUidMatch: task.assigneeId === actor.uid,
      actorRole: actor.role,
      actorStatus: actor.status,
      existingKeys,
      strLens,
      updateKeys: Object.keys(taskUpdate),
      updateStrLens,
      createdAtIsTs: task.createdAt instanceof Timestamp,
      updatedAtIsTs: task.updatedAt instanceof Timestamp,
      serverTaskInfo,
      serverUserInfo,
    })
  );
}

export async function staffReceiveTask(task: ProductionTask, actor: UserAccount): Promise<void> {
  assertStaffCanMutateTask(task, actor);
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const taskPath = `tasks/${task.id}`;
  const taskUpdate = {
    status: 'received',
    receivedAtServer: serverTime.display,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'tasks', task.id), taskUpdate);
  } catch (err) {
    await logTaskUpdateContext('staffReceiveTask', task, actor, taskUpdate);
    handleFirestoreError(err, OperationType.UPDATE, taskPath);
  }

  const logId = generateDocId('log');
  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      actorId: actor.uid,
      actorName: getSafeActorName(actor),
      actorRole: actor.role,
      actionType: 'task_received',
      orderId: task.orderId,
      orderNumber: sanitizeStr(task.orderNumber, 30),
      taskId: task.id,
      taskTitle: sanitizeStr(task.taskType, 150),
      summary: sanitizeStr(`استلام المهمة "${task.taskType}" للطلب ${task.orderNumber}`, 500),
      riyadhTimestamp: serverTime.display,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `activityLogs/${logId}`);
  }
}

export async function staffStartTask(task: ProductionTask, actor: UserAccount): Promise<void> {
  assertStaffCanMutateTask(task, actor);
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const taskPath = `tasks/${task.id}`;
  const taskUpdate = {
    status: 'in_progress',
    startedAtServer: serverTime.display,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'tasks', task.id), taskUpdate);
  } catch (err) {
    await logTaskUpdateContext('staffStartTask', task, actor, taskUpdate);
    handleFirestoreError(err, OperationType.UPDATE, taskPath);
  }

  const logId = generateDocId('log');
  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      actorId: actor.uid,
      actorName: getSafeActorName(actor),
      actorRole: actor.role,
      actionType: 'task_started',
      orderId: task.orderId,
      orderNumber: sanitizeStr(task.orderNumber, 30),
      taskId: task.id,
      taskTitle: sanitizeStr(task.taskType, 150),
      summary: sanitizeStr(`بدء تنفيذ المهمة "${task.taskType}" للطلب ${task.orderNumber}`, 500),
      riyadhTimestamp: serverTime.display,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `activityLogs/${logId}`);
  }
}

export async function staffAddTaskNote(
  task: ProductionTask,
  note: string,
  actor: UserAccount
): Promise<void> {
  assertStaffCanMutateTask(task, actor);
  const cleanNote = sanitizeStr(note, 2000);
  if (!cleanNote) {
    throw new Error('يرجى كتابة نص الملاحظة قبل الحفظ.');
  }
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const taskPath = `tasks/${task.id}`;
  const taskUpdate = {
    assigneeNotes: cleanNote,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'tasks', task.id), taskUpdate);
  } catch (err) {
    await logTaskUpdateContext('staffAddTaskNote', task, actor, taskUpdate);
    handleFirestoreError(err, OperationType.UPDATE, taskPath);
  }

  const logId = generateDocId('log');
  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      actorId: actor.uid,
      actorName: getSafeActorName(actor),
      actorRole: actor.role,
      actionType: 'task_note_added',
      orderId: task.orderId,
      orderNumber: sanitizeStr(task.orderNumber, 30),
      taskId: task.id,
      taskTitle: sanitizeStr(task.taskType, 150),
      summary: sanitizeStr(`إضافة ملاحظة على المهمة "${task.taskType}"`, 500),
      newValues: sanitizeStr(cleanNote, 500),
      riyadhTimestamp: serverTime.display,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `activityLogs/${logId}`);
  }
}

export async function staffSubmitTaskDelivery(
  task: ProductionTask,
  notes: string,
  actor: UserAccount
): Promise<{ date: string; time: string }> {
  assertStaffCanMutateTask(task, actor);
  // Always record authoritative Riyadh date & time from Node.js server
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const deliveryId = generateDocId('del');
  const cleanNotes = sanitizeStr(notes, 2000);

  const taskUpdate: Record<string, unknown> = {
    status: 'awaiting_review',
    actualDeliveryDate: serverTime.date,
    actualDeliveryTime: serverTime.time,
    deliveredAtServer: serverTime.display,
    updatedAt: serverTimestamp(),
  };
  if (cleanNotes) {
    taskUpdate.assigneeNotes = cleanNotes;
  }

  try {
    await updateDoc(doc(db, 'tasks', task.id), taskUpdate);
  } catch (err) {
    await logTaskUpdateContext('staffSubmitTaskDelivery', task, actor, taskUpdate);
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
  }

  const deliveryDoc: Record<string, unknown> = {
    orderId: task.orderId,
    orderNumber: sanitizeStr(task.orderNumber, 30),
    taskId: task.id,
    taskType: sanitizeStr(task.taskType, 100),
    assigneeId: task.assigneeId,
    assigneeName: sanitizeStr(task.assigneeName, 120) || getSafeActorName(actor),
    action: 'submitted',
    actualDeliveryDate: serverTime.date,
    actualDeliveryTime: serverTime.time,
    riyadhTimestamp: serverTime.display,
    actorId: actor.uid,
    actorName: getSafeActorName(actor),
    createdAt: serverTimestamp(),
  };
  if (cleanNotes) {
    deliveryDoc.notes = sanitizeStr(cleanNotes, 1500);
  }

  try {
    await setDoc(doc(db, 'deliveries', deliveryId), deliveryDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `deliveries/${deliveryId}`);
  }

  const logId = generateDocId('log');
  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      actorId: actor.uid,
      actorName: getSafeActorName(actor),
      actorRole: actor.role,
      actionType: 'delivery_submitted',
      orderId: task.orderId,
      orderNumber: sanitizeStr(task.orderNumber, 30),
      taskId: task.id,
      taskTitle: sanitizeStr(task.taskType, 150),
      summary: sanitizeStr(
        `تسجيل تسليم المواد لمهمة "${task.taskType}" بتوقيت الرياض (${serverTime.date} ${serverTime.time})`,
        500
      ),
      riyadhTimestamp: serverTime.display,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `activityLogs/${logId}`);
  }

  return { date: serverTime.date, time: serverTime.time };
}

// ------------------------------------------------------------
// Admin Review & Approval Actions
// ------------------------------------------------------------
export async function adminApproveTaskDelivery(
  task: ProductionTask,
  adminNotes: string,
  actor: UserAccount
): Promise<void> {
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const deliveryId = generateDocId('del');
  const logId = generateDocId('log');

  try {
    await runTransaction(db, async (tx) => {
      const taskRef = doc(db, 'tasks', task.id);
      const orderRef = doc(db, 'weddingOrders', task.orderId);
      const [taskSnap, orderSnap] = await Promise.all([tx.get(taskRef), tx.get(orderRef)]);

      if (!taskSnap.exists() || !orderSnap.exists()) {
        throw new Error('تعذر العثور على المهمة أو الطلب.');
      }

      const freshTask = taskSnap.data() as ProductionTask;
      const freshOrder = orderSnap.data() as WeddingOrder;

      const wasApproved = freshTask.status === 'approved';
      const newApprovedCount = wasApproved
        ? freshOrder.approvedTasksCount
        : (freshOrder.approvedTasksCount || 0) + 1;

      const taskUpdates: Record<string, unknown> = {
        status: 'approved',
        approvedAtServer: serverTime.display,
        updatedAt: serverTimestamp(),
      };
      if (adminNotes.trim()) taskUpdates.adminNotes = sanitizeStr(adminNotes, 2000);
      tx.update(taskRef, taskUpdates);

      const allTasksApproved =
        freshOrder.totalTasksCount > 0 && newApprovedCount >= freshOrder.totalTasksCount;
      const nextDeliveryStatus =
        freshOrder.clientDeliveryStatus === 'delivered'
          ? 'delivered'
          : allTasksApproved
            ? 'ready_for_delivery'
            : 'not_delivered';
      const nextOrderStatus =
        freshOrder.clientDeliveryStatus === 'delivered' && allTasksApproved
          ? 'completed'
          : allTasksApproved
            ? 'ready_for_client'
            : 'in_progress';

      tx.update(orderRef, {
        approvedTasksCount: newApprovedCount,
        clientDeliveryStatus: nextDeliveryStatus,
        orderStatus: nextOrderStatus,
        updatedAt: serverTimestamp(),
      });

      const delDoc: Record<string, unknown> = {
        orderId: task.orderId,
        orderNumber: task.orderNumber,
        taskId: task.id,
        taskType: task.taskType,
        assigneeId: task.assigneeId,
        assigneeName: task.assigneeName,
        action: 'approved',
        riyadhTimestamp: serverTime.display,
        actorId: actor.uid,
        actorName: getSafeActorName(actor),
        createdAt: serverTimestamp(),
      };
      if (adminNotes.trim()) delDoc.notes = sanitizeStr(adminNotes, 1500);
      tx.set(doc(db, 'deliveries', deliveryId), delDoc);

      tx.set(doc(db, 'activityLogs', logId), {
        actorId: actor.uid,
        actorName: getSafeActorName(actor),
        actorRole: actor.role,
        actionType: 'task_approved',
        orderId: task.orderId,
        orderNumber: task.orderNumber,
        taskId: task.id,
        taskTitle: sanitizeStr(task.taskType, 150),
        summary: sanitizeStr(`اعتماد المدير لتسليم مهمة "${task.taskType}" (${task.assigneeName})`, 500),
        riyadhTimestamp: serverTime.display,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

export async function adminRequestTaskRevision(
  task: ProductionTask,
  revisionNote: string,
  newDueDate: string,
  newDueTime: string,
  actor: UserAccount
): Promise<void> {
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const deliveryId = generateDocId('del');
  const logId = generateDocId('log');

  try {
    await runTransaction(db, async (tx) => {
      const taskRef = doc(db, 'tasks', task.id);
      const orderRef = doc(db, 'weddingOrders', task.orderId);
      const [taskSnap, orderSnap] = await Promise.all([tx.get(taskRef), tx.get(orderRef)]);

      if (!taskSnap.exists() || !orderSnap.exists()) {
        throw new Error('تعذر العثور على المهمة أو الطلب.');
      }
      const freshTask = taskSnap.data() as ProductionTask;
      const freshOrder = orderSnap.data() as WeddingOrder;

      const wasApproved = freshTask.status === 'approved';
      const newApprovedCount = wasApproved
        ? Math.max(0, (freshOrder.approvedTasksCount || 1) - 1)
        : freshOrder.approvedTasksCount;

      tx.update(taskRef, {
        status: 'needs_revision',
        revisionNote: sanitizeStr(revisionNote, 1500),
        revisionRequestedAtServer: serverTime.display,
        dueDate: sanitizeStr(newDueDate || freshTask.dueDate, 20),
        dueTime: sanitizeStr(newDueTime || freshTask.dueTime, 20),
        updatedAt: serverTimestamp(),
      });

      tx.update(orderRef, {
        approvedTasksCount: newApprovedCount,
        orderStatus: 'in_progress',
        clientDeliveryStatus:
          freshOrder.clientDeliveryStatus === 'ready_for_delivery'
            ? 'not_delivered'
            : freshOrder.clientDeliveryStatus,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'deliveries', deliveryId), {
        orderId: task.orderId,
        orderNumber: task.orderNumber,
        taskId: task.id,
        taskType: task.taskType,
        assigneeId: task.assigneeId,
        assigneeName: task.assigneeName,
        action: 'revision_requested',
        riyadhTimestamp: serverTime.display,
        notes: sanitizeStr(revisionNote, 1500),
        newDueDate: sanitizeStr(newDueDate || freshTask.dueDate, 20),
        newDueTime: sanitizeStr(newDueTime || freshTask.dueTime, 20),
        actorId: actor.uid,
        actorName: getSafeActorName(actor),
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'activityLogs', logId), {
        actorId: actor.uid,
        actorName: getSafeActorName(actor),
        actorRole: actor.role,
        actionType: 'revision_requested',
        orderId: task.orderId,
        orderNumber: task.orderNumber,
        taskId: task.id,
        taskTitle: sanitizeStr(task.taskType, 150),
        summary: sanitizeStr(
          `طلب تعديل على مهمة "${task.taskType}" (${task.assigneeName}): ${sanitizeStr(revisionNote, 200)}`,
          500
        ),
        riyadhTimestamp: serverTime.display,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

// ------------------------------------------------------------
// Financial Disbursements & Reversals (Atomic Firestore Transactions)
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
  actor: UserAccount
): Promise<string> {
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const paymentId = generateDocId('pay');
  const logId = generateDocId('log');
  const requestedAmount = Number(Number(input.amount).toFixed(2));

  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    throw new Error('يجب أن يكون مبلغ الصرف أكبر من صفر.');
  }

  try {
    const receiptNumber = await runTransaction(db, async (tx) => {
      const taskRef = doc(db, 'tasks', input.task.id);
      const taskSnap = await tx.get(taskRef);
      if (!taskSnap.exists()) throw new Error('المهمة غير موجودة.');
      const freshTask = taskSnap.data() as ProductionTask;

      if (freshTask.status !== 'approved') {
        throw new Error('لا يمكن صرف مستحقات مهمة قبل اعتماد المدير للتسليم.');
      }
      if (requestedAmount > freshTask.remainingAmount) {
        throw new Error(
          `المبلغ المطلوب (${requestedAmount} ر.س) يتجاوز الرصيد المتبقي (${freshTask.remainingAmount} ر.س).`
        );
      }

      const newPaid = Number((freshTask.paidAmount + requestedAmount).toFixed(2));
      const newRemaining = Number((freshTask.agreedAmount - newPaid).toFixed(2));
      const newPaymentStatus =
        newRemaining <= 0 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

      const receipt = `PAY-${serverTime.date.replace(/-/g, '')}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`;

      const payDoc: Record<string, unknown> = {
        receiptNumber: receipt,
        entryType: 'disbursement',
        orderId: freshTask.orderId,
        orderNumber: freshTask.orderNumber,
        taskId: input.task.id,
        taskType: freshTask.taskType,
        recipientId: freshTask.assigneeId,
        recipientName: freshTask.assigneeName,
        recipientRole: freshTask.assigneeRole,
        amount: requestedAmount,
        paymentDate: serverTime.date,
        paymentTime: serverTime.time,
        paymentMethod: sanitizeStr(input.paymentMethod, 60),
        approvedById: actor.uid,
        approvedByName: getSafeActorName(actor),
        createdAt: serverTimestamp(),
      };
      if (input.transferReference?.trim()) {
        payDoc.transferReference = sanitizeStr(input.transferReference, 100);
      }
      if (input.notes?.trim()) {
        payDoc.notes = sanitizeStr(input.notes, 1000);
      }

      tx.set(doc(db, 'payments', paymentId), payDoc);
      tx.update(taskRef, {
        paidAmount: newPaid,
        remainingAmount: newRemaining,
        paymentStatus: newPaymentStatus,
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'activityLogs', logId), {
        actorId: actor.uid,
        actorName: getSafeActorName(actor),
        actorRole: actor.role,
        actionType: 'payment_disbursed',
        orderId: freshTask.orderId,
        orderNumber: freshTask.orderNumber,
        taskId: input.task.id,
        taskTitle: sanitizeStr(freshTask.taskType, 150),
        summary: sanitizeStr(`صرف مبلغ ${requestedAmount} ر.س إلى ${freshTask.assigneeName} (${receipt})`, 500),
        previousValues: `المتبقي: ${freshTask.remainingAmount} ر.س`,
        newValues: `المصروف: ${newPaid} ر.س | المتبقي: ${newRemaining} ر.س`,
        riyadhTimestamp: serverTime.display,
        createdAt: serverTimestamp(),
      });

      return receipt;
    });

    return receiptNumber;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function reverseTaskPayment(
  originalPayment: PaymentTransaction,
  reason: string,
  actor: UserAccount
): Promise<string> {
  if (originalPayment.entryType !== 'disbursement') {
    throw new Error('يمكن عكس عمليات الصرف الأصلية فقط.');
  }
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const reversalId = generateDocId('rev');
  const logId = generateDocId('log');

  try {
    const receipt = await runTransaction(db, async (tx) => {
      const taskRef = doc(db, 'tasks', originalPayment.taskId);
      const taskSnap = await tx.get(taskRef);
      if (!taskSnap.exists()) throw new Error('المهمة المرتبطة غير موجودة.');
      const freshTask = taskSnap.data() as ProductionTask;

      if (originalPayment.amount > freshTask.paidAmount) {
        throw new Error('قيمة العكس تتجاوز إجمالي المبالغ المصروفة حالياً على المهمة.');
      }

      const newPaid = Number((freshTask.paidAmount - originalPayment.amount).toFixed(2));
      const newRemaining = Number((freshTask.agreedAmount - newPaid).toFixed(2));
      const newPaymentStatus =
        newRemaining <= 0 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

      const revReceipt = `REV-${serverTime.date.replace(/-/g, '')}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`;

      tx.set(doc(db, 'payments', reversalId), {
        receiptNumber: revReceipt,
        entryType: 'reversal',
        relatedPaymentId: originalPayment.id,
        orderId: originalPayment.orderId,
        orderNumber: originalPayment.orderNumber,
        taskId: originalPayment.taskId,
        taskType: originalPayment.taskType,
        recipientId: originalPayment.recipientId,
        recipientName: originalPayment.recipientName,
        recipientRole: originalPayment.recipientRole,
        amount: -Math.abs(originalPayment.amount),
        paymentDate: serverTime.date,
        paymentTime: serverTime.time,
        paymentMethod: originalPayment.paymentMethod,
        notes: sanitizeStr(`تسوية وعكس عملية ${originalPayment.receiptNumber}: ${reason}`, 1000),
        approvedById: actor.uid,
        approvedByName: getSafeActorName(actor),
        createdAt: serverTimestamp(),
      });

      tx.update(taskRef, {
        paidAmount: newPaid,
        remainingAmount: newRemaining,
        paymentStatus: newPaymentStatus,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'activityLogs', logId), {
        actorId: actor.uid,
        actorName: getSafeActorName(actor),
        actorRole: actor.role,
        actionType: 'payment_reversed',
        orderId: originalPayment.orderId,
        orderNumber: originalPayment.orderNumber,
        taskId: originalPayment.taskId,
        taskTitle: sanitizeStr(originalPayment.taskType, 150),
        summary: sanitizeStr(
          `تسوية وعكس صرف ${originalPayment.receiptNumber} بمبلغ ${originalPayment.amount} ر.س (${reason})`,
          500
        ),
        riyadhTimestamp: serverTime.display,
        createdAt: serverTimestamp(),
      });

      return revReceipt;
    });

    return receipt;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payments/${reversalId}`);
  }
}

// ------------------------------------------------------------
// Final Client Delivery
// ------------------------------------------------------------
export async function recordFinalClientDelivery(
  order: WeddingOrder,
  status: ClientDeliveryStatus,
  responsibleName: string,
  notes: string,
  actor: UserAccount
): Promise<void> {
  const serverTime = await fetchAuthoritativeRiyadhTime();
  const logId = generateDocId('log');

  try {
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'weddingOrders', order.id);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('الطلب غير موجود.');
      const freshOrder = orderSnap.data() as WeddingOrder;

      if (
        status === 'delivered' &&
        (freshOrder.totalTasksCount === 0 ||
          freshOrder.approvedTasksCount < freshOrder.totalTasksCount)
      ) {
        throw new Error(
          'لا يمكن تسجيل التسليم النهائي للعميل وإكمال الطلب قبل إضافة واعتماد جميع المهام المطلوبة.'
        );
      }

      const updates: Record<string, unknown> = {
        clientDeliveryStatus: status,
        clientDeliveryResponsible: sanitizeStr(responsibleName || getSafeActorName(actor), 120),
        orderStatus:
          status === 'delivered'
            ? 'completed'
            : freshOrder.approvedTasksCount >= freshOrder.totalTasksCount &&
                freshOrder.totalTasksCount > 0
              ? 'ready_for_client'
              : 'in_progress',
        updatedAt: serverTimestamp(),
      };

      if (status === 'delivered') {
        updates.actualClientDeliveryDate = serverTime.date;
        updates.actualClientDeliveryTime = serverTime.time;
      }
      if (notes.trim()) {
        updates.clientDeliveryNotes = sanitizeStr(notes, 1500);
      }

      tx.update(orderRef, updates);

      tx.set(doc(db, 'activityLogs', logId), {
        actorId: actor.uid,
        actorName: getSafeActorName(actor),
        actorRole: actor.role,
        actionType: 'client_delivery_updated',
        orderId: order.id,
        orderNumber: freshOrder.orderNumber,
        summary: sanitizeStr(
          `تحديث حالة التسليم النهائي للعميل للطلب ${freshOrder.orderNumber} إلى: ${status === 'delivered' ? 'تم التسليم للعميل' : status === 'ready_for_delivery' ? 'جاهز للتسليم' : 'لم يتم التسليم'}`,
          500
        ),
        riyadhTimestamp: serverTime.display,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `weddingOrders/${order.id}`);
  }
}

export async function fetchOrderDeliveries(orderId: string): Promise<DeliveryRecord[]> {
  try {
    const q = query(
      collection(db, 'deliveries'),
      where('orderId', '==', orderId),
      limit(100)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DeliveryRecord);
    return items.sort((a, b) => (b.riyadhTimestamp || '').localeCompare(a.riyadhTimestamp || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'deliveries');
  }
}
