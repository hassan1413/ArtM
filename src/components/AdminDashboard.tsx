import React from 'react';
import { AlertTriangle, Clock, ArrowUpLeft } from 'lucide-react';
import { ProductionTask, UserAccount, WeddingOrder } from '../types/models';
import { formatNumberAr, formatSAR, getDeadlineState } from '../utils/riyadhTime';
import { OrderStatusLabel, TaskStatusLabel } from './StatusText';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';

interface AdminDashboardProps {
  orders: WeddingOrder[];
  tasks: ProductionTask[];
  staff: UserAccount[];
  onOpenOrder: (orderId: string) => void;
  onNavigateTab: (tab: string) => void;
}

export function AdminDashboard({
  orders,
  tasks,
  staff,
  onOpenOrder,
  onNavigateTab,
}: AdminDashboardProps) {
  const { formatDate } = useCalendarPreference();
  const totalOrders = orders.length;
  const newOrders = orders.filter((o) => o.orderStatus === 'new').length;
  const inProgressOrders = orders.filter(
    (o) => o.orderStatus === 'in_progress' || o.orderStatus === 'ready_for_client'
  ).length;
  const completedOrders = orders.filter((o) => o.orderStatus === 'completed').length;

  const overdueOrders = orders.filter(
    (o) =>
      getDeadlineState(o.agreedDeliveryDate, o.agreedDeliveryTime, o.orderStatus === 'completed') ===
      'overdue'
  );
  const dueSoonOrders = orders.filter(
    (o) =>
      getDeadlineState(o.agreedDeliveryDate, o.agreedDeliveryTime, o.orderStatus === 'completed') ===
      'due_soon'
  );

  const awaitingDeliveryTasks = tasks.filter(
    (t) =>
      t.status === 'new' ||
      t.status === 'received' ||
      t.status === 'in_progress' ||
      t.status === 'needs_revision'
  );
  const awaitingApprovalTasks = tasks.filter((t) => t.status === 'awaiting_review');
  const overdueTasks = tasks.filter(
    (t) => getDeadlineState(t.dueDate, t.dueTime, t.status === 'approved') === 'overdue'
  );
  const upcomingTasks = tasks
    .filter((t) => t.status !== 'approved')
    .sort((a, b) => `${a.dueDate} ${a.dueTime}`.localeCompare(`${b.dueDate} ${b.dueTime}`))
    .slice(0, 8);

  const employeesCount = staff.filter((u) => u.role === 'employee').length;
  const freelancersCount = staff.filter((u) => u.role === 'freelancer').length;

  const totalAgreed = tasks.reduce((sum, t) => sum + (t.agreedAmount || 0), 0);
  const totalPaid = tasks.reduce((sum, t) => sum + (t.paidAmount || 0), 0);
  const totalRemaining = tasks.reduce((sum, t) => sum + (t.remainingAmount || 0), 0);

  const recentOrders = orders.slice(0, 6);

  const stats: { label: string; value: string; tone?: 'navy' | 'gold' | 'red' | 'green' }[] = [
    { label: 'إجمالي الطلبات', value: formatNumberAr(totalOrders), tone: 'navy' },
    { label: 'الطلبات الجديدة', value: formatNumberAr(newOrders) },
    { label: 'الطلبات قيد التنفيذ', value: formatNumberAr(inProgressOrders) },
    { label: 'الطلبات المكتملة', value: formatNumberAr(completedOrders), tone: 'green' },
    { label: 'الطلبات المتأخرة', value: formatNumberAr(overdueOrders.length), tone: 'red' },
    { label: 'مهام تنتظر التسليم', value: formatNumberAr(awaitingDeliveryTasks.length) },
    { label: 'مهام تنتظر اعتماد المدير', value: formatNumberAr(awaitingApprovalTasks.length), tone: 'gold' },
    { label: 'عدد الموظفين', value: formatNumberAr(employeesCount) },
    { label: 'عدد المتعاونين', value: formatNumberAr(freelancersCount) },
    { label: 'إجمالي المستحقات', value: formatSAR(totalAgreed), tone: 'navy' },
    { label: 'إجمالي المبالغ المصروفة', value: formatSAR(totalPaid), tone: 'green' },
    { label: 'إجمالي المبالغ المتبقية', value: formatSAR(totalRemaining), tone: 'gold' },
  ];

  return (
    <div className="space-y-7">
      {/* Visual Alerts Section */}
      {(overdueTasks.length > 0 || overdueOrders.length > 0 || dueSoonOrders.length > 0 || awaitingApprovalTasks.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(overdueTasks.length > 0 || overdueOrders.length > 0) && (
            <div className="bg-red-50/80 border border-red-200 rounded-xl p-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-red-900">تنبيه تأخر مواعيد التسليم</h3>
                  <p className="text-xs text-red-800 mt-1 leading-relaxed">
                    يوجد <span className="font-mono-tabular font-bold">{overdueTasks.length}</span> مهمة
                    متأخرة عن الموعد النهائي و{' '}
                    <span className="font-mono-tabular font-bold">{overdueOrders.length}</span> طلب تجاوز
                    موعد تسليم العميل.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('tasks')}
                className="text-xs font-semibold text-red-800 hover:text-red-950 whitespace-nowrap shrink-0 underline underline-offset-4"
              >
                مراجعة المهام
              </button>
            </div>
          )}

          {(dueSoonOrders.length > 0 || awaitingApprovalTasks.length > 0) && (
            <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-amber-950">طلبات ومراجعات عاجلة</h3>
                  <p className="text-xs text-amber-900 mt-1 leading-relaxed">
                    <span className="font-mono-tabular font-bold">{dueSoonOrders.length}</span> طلب اقترب
                    موعد تسليمه للعميل خلال 48 ساعة ·{' '}
                    <span className="font-mono-tabular font-bold">{awaitingApprovalTasks.length}</span>{' '}
                    تسليم بانتظار اعتمادك.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('tasks')}
                className="text-xs font-semibold text-amber-900 hover:text-amber-950 whitespace-nowrap shrink-0 underline underline-offset-4"
              >
                فتح المراجعات
              </button>
            </div>
          )}
        </div>
      )}

      {/* 12 KPI Cards Grid */}
      <section>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
          {stats.map((stat) => {
            const valueColor =
              stat.tone === 'red'
                ? 'text-red-700'
                : stat.tone === 'green'
                  ? 'text-emerald-700'
                  : stat.tone === 'gold'
                    ? 'text-[#9B7732]'
                    : 'text-[#0B132B]';
            return (
              <div
                key={stat.label}
                className="bg-white border border-[#E4E7EC] rounded-xl p-5 flex flex-col justify-between"
              >
                <span className="text-xs font-medium text-slate-500">{stat.label}</span>
                <span className={`text-xl sm:text-2xl font-bold mt-2 font-mono-tabular ${valueColor}`}>
                  {stat.value}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Two Tables: Recent Orders & Upcoming Deadlines */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Recent Orders Table */}
        <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E7EC] flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#0B132B]">الطلبات الأخيرة</h2>
              <p className="text-xs text-slate-500 mt-0.5">أحدث طلبات باقات الزواج المسجلة</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B132B] hover:text-[#9B7732] whitespace-nowrap"
            >
              <span>عرض الكل</span>
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            {recentOrders.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                لا توجد طلبات مسجلة حتى الآن. ابدأ بإنشاء أول طلب زواج.
              </div>
            ) : (
              <table className="w-full text-right text-sm">
                <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">رقم الطلب</th>
                    <th className="py-3 px-4 font-semibold">العريس / العميل</th>
                    <th className="py-3 px-4 font-semibold">التسليم النهائي</th>
                    <th className="py-3 px-4 font-semibold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {recentOrders.map((order) => {
                    const isOverdue =
                      getDeadlineState(
                        order.agreedDeliveryDate,
                        order.agreedDeliveryTime,
                        order.orderStatus === 'completed'
                      ) === 'overdue';
                    return (
                      <tr
                        key={order.id}
                        onClick={() => onOpenOrder(order.id)}
                        className="hover:bg-[#F6F7F9]/70 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0B132B]">
                          {order.orderNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#0B132B]">{order.groomName}</div>
                          <div className="text-xs text-slate-500">{order.customerName}</div>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                          {formatDate(order.agreedDeliveryDate)}
                        </td>
                        <td className="py-3 px-4">
                          <OrderStatusLabel status={order.orderStatus} overdue={isOverdue} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Upcoming Tasks Table */}
        <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E7EC] flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#0B132B]">المهام التي اقترب موعدها</h2>
              <p className="text-xs text-slate-500 mt-0.5">المهام النشطة مرتبة حسب أقرب موعد تسليم</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('tasks')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B132B] hover:text-[#9B7732] whitespace-nowrap"
            >
              <span>كل المهام</span>
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            {upcomingTasks.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                لا توجد مهام قيد التنفيذ حالياً.
              </div>
            ) : (
              <table className="w-full text-right text-sm">
                <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">المهمة / الطلب</th>
                    <th className="py-3 px-4 font-semibold">المسؤول</th>
                    <th className="py-3 px-4 font-semibold">الموعد النهائي</th>
                    <th className="py-3 px-4 font-semibold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {upcomingTasks.map((task) => {
                    const isOverdue =
                      getDeadlineState(task.dueDate, task.dueTime, task.status === 'approved') ===
                      'overdue';
                    return (
                      <tr
                        key={task.id}
                        onClick={() => onOpenOrder(task.orderId)}
                        className="hover:bg-[#F6F7F9]/70 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#0B132B]">{task.taskType}</div>
                          <div className="text-xs text-slate-500 font-mono-tabular">
                            {task.orderNumber} · {task.groomName}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">{task.assigneeName}</td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                          {formatDate(task.dueDate)} · {task.dueTime}
                        </td>
                        <td className="py-3 px-4">
                          <TaskStatusLabel status={task.status} overdue={isOverdue} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
