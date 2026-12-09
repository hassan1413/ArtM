import { useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActivityLog,
  DeliveryRecord,
  PaymentTransaction,
  ProductionTask,
  SystemSettings,
  UserAccount,
  UserInvite,
  WeddingOrder,
} from '../types/models';
import { DEFAULT_SETTINGS, ensureSystemSettings } from '../services/artMomentService';

export interface StudioDataState {
  orders: WeddingOrder[];
  tasks: ProductionTask[];
  staff: UserAccount[];
  invites: UserInvite[];
  payments: PaymentTransaction[];
  deliveries: DeliveryRecord[];
  activityLogs: ActivityLog[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  loading: boolean;
}

export function useStudioData(profile: UserAccount | null, authReady: boolean): StudioDataState {
  const [orders, setOrders] = useState<WeddingOrder[]>([]);
  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [staff, setStaff] = useState<UserAccount[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [settings, setSettings] = useState<Omit<SystemSettings, 'updatedAt'>>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const uid = profile?.uid;
  const role = profile?.role;

  useEffect(() => {
    if (!authReady || !uid || !role) {
      setOrders([]);
      setTasks([]);
      setStaff([]);
      setInvites([]);
      setPayments([]);
      setDeliveries([]);
      setActivityLogs([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubs: (() => void)[] = [];

    if (role === 'admin') {
      void ensureSystemSettings().then((s) => setSettings(s)).catch(() => undefined);

      unsubs.push(
        onSnapshot(
          query(collection(db, 'weddingOrders'), limit(200)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as WeddingOrder);
            list.sort((a, b) => b.orderNumber.localeCompare(a.orderNumber));
            setOrders(list);
            setLoading(false);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'weddingOrders')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'tasks'), limit(300)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ProductionTask);
            list.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
            setTasks(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(150)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as UserAccount);
            list.sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
            setStaff(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'invites'), limit(150)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as UserInvite);
            setInvites(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'invites')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'payments'), limit(300)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PaymentTransaction);
            list.sort((a, b) =>
              `${b.paymentDate} ${b.paymentTime}`.localeCompare(`${a.paymentDate} ${a.paymentTime}`)
            );
            setPayments(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'deliveries'), limit(300)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DeliveryRecord);
            list.sort((a, b) => (b.riyadhTimestamp || '').localeCompare(a.riyadhTimestamp || ''));
            setDeliveries(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'deliveries')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'activityLogs'), limit(300)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ActivityLog);
            list.sort((a, b) => (b.riyadhTimestamp || '').localeCompare(a.riyadhTimestamp || ''));
            setActivityLogs(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs')
        )
      );
    } else {
      // Employee or Freelancer: strictly scoped queries only
      unsubs.push(
        onSnapshot(
          query(collection(db, 'tasks'), where('assigneeId', '==', uid), limit(200)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ProductionTask);
            list.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
            setTasks(list);
            setLoading(false);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'payments'), where('recipientId', '==', uid), limit(200)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PaymentTransaction);
            list.sort((a, b) =>
              `${b.paymentDate} ${b.paymentTime}`.localeCompare(`${a.paymentDate} ${a.paymentTime}`)
            );
            setPayments(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'deliveries'), where('assigneeId', '==', uid), limit(200)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DeliveryRecord);
            list.sort((a, b) => (b.riyadhTimestamp || '').localeCompare(a.riyadhTimestamp || ''));
            setDeliveries(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'deliveries')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'activityLogs'), where('actorId', '==', uid), limit(200)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ActivityLog);
            list.sort((a, b) => (b.riyadhTimestamp || '').localeCompare(a.riyadhTimestamp || ''));
            setActivityLogs(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs')
        )
      );
    }

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'global'),
        (snap) => {
          if (snap.exists()) {
            setSettings(snap.data() as SystemSettings);
          }
        },
        () => undefined
      )
    );

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [authReady, uid, role]);

  return {
    orders,
    tasks,
    staff,
    invites,
    payments,
    deliveries,
    activityLogs,
    settings,
    loading,
  };
}
