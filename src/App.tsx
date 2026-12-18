import React, { useState } from 'react';
import { PlusCircle } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CalendarPreferenceProvider } from './context/CalendarPreferenceContext';
import { ArabicDigitsSync } from './components/ArabicDigitsSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useStudioData } from './hooks/useStudioData';
import { LoginView } from './components/LoginView';
import { AdminTab, SidebarLayout, StaffTab } from './components/SidebarLayout';
import { AdminDashboard } from './components/AdminDashboard';
import { OrderModalInitialTab, OrdersListView } from './components/OrdersListView';
import { CreateOrderView } from './components/CreateOrderView';
import { OrderDetailModal } from './components/OrderDetailModal';
import { AdminTasksReviewView } from './components/AdminTasksReviewView';
import { TeamManagementView } from './components/TeamManagementView';
import { PayrollView } from './components/PayrollView';
import { PurchasesView } from './components/PurchasesView';
import { CalendarView } from './components/CalendarView';
import { ActivityLogView } from './components/ActivityLogView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { StaffPortal } from './components/StaffPortal';

const ADMIN_TITLES: Record<AdminTab, string> = {
  dashboard: 'لوحة تحكم المدير',
  orders: 'إدارة طلبات الزواج',
  create_order: 'إنشاء طلب زواج جديد',
  tasks: 'المهام ومراجعة التسليمات',
  calendar: 'التقويم والمواعيد',
  team: 'إدارة فريق العمل',
  payroll: 'المستحقات المالية',
  payments_log: 'سجل عمليات الصرف',
  purchases: 'مشتريات الخدمات والمشتريات العامة',
  reports: 'التقارير المالية والإدارية',
  activity: 'سجل العمليات',
  settings: 'إعدادات النظام',
};

const STAFF_TITLES: Record<StaffTab, string> = {
  home: 'الرئيسية',
  my_tasks: 'مهامي المسندة',
  deadlines: 'جدول المواعيد',
  achievements: 'سجل إنجازاتي',
  my_earnings: 'مستحقاتي المالية',
  my_account: 'حسابي',
};

interface SelectedOrderState {
  orderId: string;
  initialTab: OrderModalInitialTab;
  justCreated?: boolean;
}

function MainShell() {
  const { authReady, profile } = useAuth();
  const data = useStudioData(profile, authReady);

  const [adminTab, setAdminTab] = useState<AdminTab>('dashboard');
  const [staffTab, setStaffTab] = useState<StaffTab>('home');
  const [selectedOrderState, setSelectedOrderState] = useState<SelectedOrderState | null>(null);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B132B] flex flex-col items-center justify-center gap-4 text-white">
        <div className="w-12 h-12 rounded-xl overflow-hidden border border-[#C5A059]/60">
          <img
            src="/src/assets/images/art_moment_brand_emblem_1796770819877.jpg"
            alt="ART MOMENT"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="font-display text-2xl text-[#DFC388]">ART MOMENT</div>
        <div className="text-xs text-slate-300">جاري التحقق من الجلسة والصلاحيات...</div>
      </div>
    );
  }

  if (!profile) {
    return <LoginView />;
  }

  const activeOrder = selectedOrderState
    ? data.orders.find((o) => o.id === selectedOrderState.orderId) || null
    : null;

  const openOrder = (orderId: string, initialTab: OrderModalInitialTab = 'team', justCreated = false) => {
    setSelectedOrderState({ orderId, initialTab, justCreated });
  };

  if (profile.role !== 'admin') {
    return (
      <SidebarLayout
        activeTab={staffTab}
        onSelectTab={(tab) => setStaffTab(tab as StaffTab)}
        pageTitle={STAFF_TITLES[staffTab]}
      >
        {data.loading ? (
          <div className="p-10 text-center text-sm text-slate-500">جاري تحميل بياناتك...</div>
        ) : (
          <StaffPortal
            activeTab={staffTab}
            profile={profile}
            tasks={data.tasks}
            payments={data.payments}
            deliveries={data.deliveries}
            onSelectTab={setStaffTab}
          />
        )}
      </SidebarLayout>
    );
  }

  return (
    <>
      <SidebarLayout
        activeTab={adminTab}
        onSelectTab={(tab) => setAdminTab(tab as AdminTab)}
        pageTitle={ADMIN_TITLES[adminTab]}
        primaryAction={
          adminTab !== 'create_order' ? (
            <button
              type="button"
              onClick={() => setAdminTab('create_order')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246] whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4 text-[#DFC388]" />
              <span>إنشاء طلب جديد</span>
            </button>
          ) : undefined
        }
      >
        {data.loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            جاري تحميل بيانات النظام...
          </div>
        ) : (
          <>
            {adminTab === 'dashboard' && (
              <AdminDashboard
                orders={data.orders}
                tasks={data.tasks}
                staff={data.staff}
                onOpenOrder={(id) => openOrder(id, 'team')}
                onNavigateTab={(t) => setAdminTab(t as AdminTab)}
              />
            )}

            {adminTab === 'orders' && (
              <OrdersListView
                orders={data.orders}
                tasks={data.tasks}
                staff={data.staff}
                settings={data.settings}
                onOpenOrder={(id, tab) => openOrder(id, tab || 'team')}
                onCreateNew={() => setAdminTab('create_order')}
              />
            )}

            {adminTab === 'create_order' && (
              <CreateOrderView
                actor={profile}
                settings={data.settings}
                onOrderCreated={(orderId) => {
                  setAdminTab('orders');
                  openOrder(orderId, 'invoice', true);
                }}
              />
            )}

            {adminTab === 'tasks' && (
              <AdminTasksReviewView
                orders={data.orders}
                tasks={data.tasks}
                staff={data.staff}
                settings={data.settings}
                actor={profile}
                onOpenOrder={(id) => openOrder(id, 'team')}
              />
            )}

            {adminTab === 'calendar' && (
              <CalendarView
                orders={data.orders}
                tasks={data.tasks}
                onOpenOrder={(id) => openOrder(id, 'team')}
              />
            )}

            {adminTab === 'team' && (
              <TeamManagementView
                staff={data.staff}
                tasks={data.tasks}
                settings={data.settings}
                actor={profile}
              />
            )}

            {(adminTab === 'payroll' || adminTab === 'payments_log') && (
              <PayrollView
                mode={adminTab}
                tasks={data.tasks}
                payments={data.payments}
                settings={data.settings}
                actor={profile}
              />
            )}

            {adminTab === 'purchases' && (
              <PurchasesView
                purchases={data.purchases}
                orders={data.orders}
                settings={data.settings}
                onOpenOrder={(id) => openOrder(id, 'team')}
              />
            )}

            {adminTab === 'reports' && (
              <ReportsView
                orders={data.orders}
                tasks={data.tasks}
                staff={data.staff}
                payments={data.payments}
              />
            )}

            {adminTab === 'activity' && <ActivityLogView logs={data.activityLogs} />}

            {adminTab === 'settings' && <SettingsView settings={data.settings} />}
          </>
        )}
      </SidebarLayout>

      {activeOrder && (
        <OrderDetailModal
          order={activeOrder}
          tasks={data.tasks}
          staff={data.staff}
          settings={data.settings}
          actor={profile}
          initialTab={selectedOrderState?.initialTab || 'team'}
          justCreated={Boolean(selectedOrderState?.justCreated)}
          onClose={() => setSelectedOrderState(null)}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CalendarPreferenceProvider>
        <ArabicDigitsSync />
        <AuthProvider>
          <MainShell />
        </AuthProvider>
      </CalendarPreferenceProvider>
    </ErrorBoundary>
  );
}
