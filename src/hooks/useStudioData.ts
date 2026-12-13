import { useCallback, useEffect, useState } from 'react';
import {
  ActivityLog,
  DeliveryRecord,
  PaymentTransaction,
  ProductionTask,
  PurchaseRecord,
  SystemSettings,
  UserAccount,
  WeddingOrder,
} from '../types/models';
import { DEFAULT_SETTINGS } from '../services/artMomentService';
import { apiRequest, getAuthToken, subscribeStudioChanged } from '../utils/apiClient';

export interface StudioDataState {
  orders: WeddingOrder[];
  tasks: ProductionTask[];
  staff: UserAccount[];
  payments: PaymentTransaction[];
  deliveries: DeliveryRecord[];
  activityLogs: ActivityLog[];
  purchases: PurchaseRecord[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  loading: boolean;
}

interface StudioStateResponse {
  orders: WeddingOrder[];
  tasks: ProductionTask[];
  staff: UserAccount[];
  payments: PaymentTransaction[];
  deliveries: DeliveryRecord[];
  activityLogs: ActivityLog[];
  purchases?: PurchaseRecord[];
  settings: Omit<SystemSettings, 'updatedAt'>;
}

export function useStudioData(profile: UserAccount | null, authReady: boolean): StudioDataState {
  const [orders, setOrders] = useState<WeddingOrder[]>([]);
  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [staff, setStaff] = useState<UserAccount[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [settings, setSettings] = useState<Omit<SystemSettings, 'updatedAt'>>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const uid = profile?.uid;
  const role = profile?.role;

  const loadState = useCallback(async (isInitial: boolean) => {
    if (!getAuthToken()) return;
    if (isInitial) setLoading(true);
    try {
      const state = await apiRequest<StudioStateResponse>('/api/studio/state', { method: 'GET' });
      setOrders(state.orders || []);
      setTasks(state.tasks || []);
      setStaff(state.staff || []);
      setPayments(state.payments || []);
      setDeliveries(state.deliveries || []);
      setActivityLogs(state.activityLogs || []);
      setPurchases(state.purchases || []);
      setSettings(state.settings || DEFAULT_SETTINGS);
    } catch {
      // Unauthorized errors are handled centrally by apiClient
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !uid || !role || !getAuthToken()) {
      setOrders([]);
      setTasks([]);
      setStaff([]);
      setPayments([]);
      setDeliveries([]);
      setActivityLogs([]);
      setPurchases([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    void loadState(true);

    const unsubscribe = subscribeStudioChanged(() => {
      if (!cancelled) {
        void loadState(false);
      }
    });

    const intervalId = window.setInterval(() => {
      if (!cancelled) {
        void loadState(false);
      }
    }, 15000);

    return () => {
      cancelled = true;
      unsubscribe();
      window.clearInterval(intervalId);
    };
  }, [authReady, uid, role, loadState]);

  return {
    orders,
    tasks,
    staff,
    payments,
    deliveries,
    activityLogs,
    purchases,
    settings,
    loading,
  };
}
