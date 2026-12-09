import React, { useMemo, useState } from 'react';
import { Search, Filter, FolderOpen } from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  ProductionTask,
  SystemSettings,
  UserAccount,
  WeddingOrder,
} from '../types/models';
import { formatSAR, getDeadlineState } from '../utils/riyadhTime';
import { OrderStatusLabel } from './StatusText';

interface OrdersListViewProps {
  orders: WeddingOrder[];
  tasks: ProductionTask[];
  staff: UserAccount[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  onOpenOrder: (orderId: string) => void;
  onCreateNew: () => void;
}

export function OrdersListView({
  orders,
  tasks,
  staff,
  settings,
  onOpenOrder,
  onCreateNew,
}: OrdersListViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [staffFilter, setStaffFilter] = useState('all');
  const [taskTypeFilter, setTaskTypeFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  const tasksByOrder = useMemo(() => {
    const map = new Map<string, ProductionTask[]>();
    for (const t of tasks) {
      const list = map.get(t.orderId) || [];
      list.push(t);
      map.set(t.orderId, list);
    }
    return map;
  }, [tasks]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (q) {
        const matchesText =
          order.orderNumber.toLowerCase().includes(q) ||
          order.customerName.toLowerCase().includes(q) ||
          order.groomName.toLowerCase().includes(q) ||
          order.customerPhone.toLowerCase().includes(q);
        if (!matchesText) return false;
      }

      if (statusFilter !== 'all') {
        if (statusFilter === 'overdue') {
          const isOverdue =
            getDeadlineState(
              order.agreedDeliveryDate,
              order.agreedDeliveryTime,
              order.orderStatus === 'completed'
            ) === 'overdue';
          if (!isOverdue) return false;
        } else if (order.orderStatus !== statusFilter) {
          return false;
        }
      }

      if (dateFilter && order.weddingDate !== dateFilter && order.agreedDeliveryDate !== dateFilter) {
        return false;
      }

      const orderTasks = tasksByOrder.get(order.id) || [];
      if (staffFilter !== 'all' && !orderTasks.some((t) => t.assigneeId === staffFilter)) {
        return false;
      }
      if (taskTypeFilter !== 'all' && !orderTasks.some((t) => t.taskType === taskTypeFilter)) {
        return false;
      }

      return true;
    });
  }, [orders, searchQuery, statusFilter, dateFilter, staffFilter, taskTypeFilter, tasksByOrder]);

  const assignableStaff = staff.filter((u) => u.role === 'employee' || u.role === 'freelancer');

  return (
    <div className="space-y-5">
      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث برقم الطلب، اسم العميل، اسم العريس، الجوال..."
              className="w-full pr-9 pl-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
          >
            <option value="all">جميع الحالات</option>
            <option value="new">{ORDER_STATUS_LABELS.new}</option>
            <option value="in_progress">{ORDER_STATUS_LABELS.in_progress}</option>
            <option value="ready_for_client">{ORDER_STATUS_LABELS.ready_for_client}</option>
            <option value="completed">{ORDER_STATUS_LABELS.completed}</option>
            <option value="overdue">المتأخرة</option>
          </select>

          <select
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
          >
            <option value="all">جميع الموظفين والمتعاونين</option>
            {assignableStaff.map((s) => (
              <option key={s.uid} value={s.uid}>
                {s.fullName} ({s.role === 'employee' ? 'موظف' : 'متعاون'})
              </option>
            ))}
          </select>

          <select
            value={taskTypeFilter}
            onChange={(e) => setTaskTypeFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
          >
            <option value="all">جميع أنواع المهام</option>
            {settings.taskTypes.map((tt) => (
              <option key={tt} value={tt}>
                {tt}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
            title="تصفية بالتاريخ"
          />

          {(searchQuery || statusFilter !== 'all' || staffFilter !== 'all' || taskTypeFilter !== 'all' || dateFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
                setStaffFilter('all');
                setTaskTypeFilter('all');
                setDateFilter('');
              }}
              className="text-xs font-semibold text-[#9B7732] hover:text-[#0B132B] px-2"
            >
              مسح التصفية
            </button>
          )}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Filter className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-[#0B132B]">لا توجد طلبات مطابقة</div>
            <p className="text-xs text-slate-500">
              جرب تعديل معايير البحث أو أنشئ بطاقة طلب زواج جديدة.
            </p>
            <button
              type="button"
              onClick={onCreateNew}
              className="px-4 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
            >
              إنشاء طلب جديد
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                <tr>
                  <th className="py-3 px-3 font-semibold">رقم الطلب</th>
                  <th className="py-3 px-3 font-semibold">العريس</th>
                  <th className="py-3 px-3 font-semibold">العميل</th>
                  <th className="py-3 px-3 font-semibold">تاريخ الزواج</th>
                  <th className="py-3 px-3 font-semibold">الباقة</th>
                  <th className="py-3 px-3 font-semibold">التسليم النهائي</th>
                  <th className="py-3 px-3 font-semibold">المهام</th>
                  <th className="py-3 px-3 font-semibold">الإنجاز</th>
                  <th className="py-3 px-3 font-semibold">الحالة العامة</th>
                  <th className="py-3 px-3 font-semibold">قيمة الباقة</th>
                  <th className="py-3 px-3 font-semibold">المستلم</th>
                  <th className="py-3 px-3 font-semibold">المتبقي</th>
                  <th className="py-3 px-3 font-semibold">فتح</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {filteredOrders.map((order) => {
                  const orderTasks = tasksByOrder.get(order.id) || [];
                  const totalCount = orderTasks.length;
                  const approvedCount = orderTasks.filter((t) => t.status === 'approved').length;
                  const pct = totalCount > 0 ? Math.round((approvedCount / totalCount) * 100) : 0;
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
                      <td className="py-3 px-3 font-mono-tabular font-bold text-[#0B132B] whitespace-nowrap">
                        {order.orderNumber}
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#0B132B] whitespace-nowrap">
                        {order.groomName}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {order.customerName}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                        {order.weddingDate}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {order.packageType}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                        {order.agreedDeliveryDate}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs whitespace-nowrap">
                        {approvedCount} / {totalCount}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs font-semibold text-[#0B132B] whitespace-nowrap">
                        {pct}%
                      </td>
                      <td className="py-3 px-3">
                        <OrderStatusLabel status={order.orderStatus} overdue={isOverdue} />
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs font-semibold whitespace-nowrap">
                        {formatSAR(order.packageTotal)}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs text-emerald-700 whitespace-nowrap">
                        {formatSAR(order.clientPaidAmount)}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs text-[#9B7732] whitespace-nowrap">
                        {formatSAR(order.clientRemainingAmount)}
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenOrder(order.id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E4E7EC] text-xs font-semibold text-[#0B132B] hover:bg-[#0B132B] hover:text-white transition-colors"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>فتح</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
