import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  PaymentTransaction,
  ProductionTask,
  TASK_STATUS_LABELS,
  UserAccount,
  WeddingOrder,
} from '../types/models';
import { formatNumberAr, formatSAR, getDeadlineState, toArabicDigits } from '../utils/riyadhTime';
import {
  exportReportToExcel,
  ReportTableData,
  triggerReportPdfPrint,
} from '../utils/exportReports';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';

type ReportKey =
  | 'all_orders'
  | 'orders_by_month'
  | 'employee_productivity'
  | 'freelancer_productivity'
  | 'tasks_by_specialty'
  | 'overdue_tasks'
  | 'staff_dues'
  | 'disbursements'
  | 'unpaid_dues'
  | 'client_revenue'
  | 'client_receivables'
  | 'operating_profit';

const REPORT_MENU: { id: ReportKey; label: string }[] = [
  { id: 'all_orders', label: '1. جميع طلبات الزواج' },
  { id: 'orders_by_month', label: '2. الطلبات حسب الشهر والسنة' },
  { id: 'employee_productivity', label: '3. إنتاجية كل موظف' },
  { id: 'freelancer_productivity', label: '4. إنتاجية كل متعاون' },
  { id: 'tasks_by_specialty', label: '5. عدد المهام لكل تخصص' },
  { id: 'overdue_tasks', label: '6. المهام المتأخرة' },
  { id: 'staff_dues', label: '7. مستحقات كل شخص' },
  { id: 'disbursements', label: '8. عمليات الصرف' },
  { id: 'unpaid_dues', label: '9. المستحقات غير المصروفة' },
  { id: 'client_revenue', label: '10. الإيرادات من العملاء' },
  { id: 'client_receivables', label: '11. المبالغ المتبقية من العملاء' },
  { id: 'operating_profit', label: '12. صافي الربح التشغيلي' },
];

interface ReportsViewProps {
  orders: WeddingOrder[];
  tasks: ProductionTask[];
  staff: UserAccount[];
  payments: PaymentTransaction[];
}

export function ReportsView({ orders, tasks, staff, payments }: ReportsViewProps) {
  const { calendarMode, formatDate, formatMonth } = useCalendarPreference();
  const [selectedReport, setSelectedReport] = useState<ReportKey>('all_orders');
  const [monthFilter, setMonthFilter] = useState(''); // YYYY-MM

  const filteredOrders = useMemo(() => {
    if (!monthFilter) return orders;
    return orders.filter((o) => (o.weddingDate || '').startsWith(monthFilter));
  }, [orders, monthFilter]);

  const filteredOrderIds = useMemo(
    () => new Set(filteredOrders.map((o) => o.id)),
    [filteredOrders]
  );

  const filteredTasks = useMemo(() => {
    if (!monthFilter) return tasks;
    return tasks.filter((t) => filteredOrderIds.has(t.orderId));
  }, [tasks, monthFilter, filteredOrderIds]);

  const filteredPayments = useMemo(() => {
    if (!monthFilter) return payments;
    return payments.filter((p) => (p.paymentDate || '').startsWith(monthFilter));
  }, [payments, monthFilter]);

  const reportData: ReportTableData = useMemo(() => {
    const periodLabel = monthFilter ? `الفترة: ${formatMonth(monthFilter)}` : 'جميع الفترات';

    switch (selectedReport) {
      case 'all_orders': {
        const totalPackages = filteredOrders.reduce((s, o) => s + o.packageTotal, 0);
        const totalCollected = filteredOrders.reduce((s, o) => s + o.clientPaidAmount, 0);
        return {
          title: 'تقرير جميع طلبات الزواج',
          subtitle: periodLabel,
          columns: ['رقم الطلب', 'العريس', 'العميل', 'تاريخ الزواج', 'الباقة', 'قيمة الباقة', 'المحصل', 'المتبقي', 'الحالة'],
          rows: filteredOrders.map((o) => [
            toArabicDigits(o.orderNumber),
            o.groomName,
            o.customerName,
            formatDate(o.weddingDate),
            o.packageType,
            o.packageTotal,
            o.clientPaidAmount,
            o.clientRemainingAmount,
            ORDER_STATUS_LABELS[o.orderStatus],
          ]),
          summaryCards: [
            { label: 'عدد الطلبات', value: formatNumberAr(filteredOrders.length) },
            { label: 'قيمة الباقات المستحقة', value: formatSAR(totalPackages) },
            { label: 'الإيرادات النقدية المستلمة', value: formatSAR(totalCollected) },
          ],
        };
      }

      case 'orders_by_month': {
        const groups = new Map<string, { count: number; total: number; paid: number; rem: number }>();
        for (const o of filteredOrders) {
          const ym = (o.weddingDate || 'غير محدد').slice(0, 7);
          const cur = groups.get(ym) || { count: 0, total: 0, paid: 0, rem: 0 };
          cur.count += 1;
          cur.total += o.packageTotal;
          cur.paid += o.clientPaidAmount;
          cur.rem += o.clientRemainingAmount;
          groups.set(ym, cur);
        }
        const entries = Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
        return {
          title: 'تقرير الطلبات حسب الشهر والسنة',
          subtitle: periodLabel,
          columns: ['الشهر / السنة', 'عدد الطلبات', 'إجمالي الباقات (ر.س)', 'المحصل نقدياً (ر.س)', 'المتبقي من العملاء (ر.س)'],
          rows: entries.map(([ym, g]) => [
            ym === 'غير محدد' ? ym : formatMonth(ym),
            g.count,
            g.total,
            g.paid,
            g.rem,
          ]),
        };
      }

      case 'employee_productivity':
      case 'freelancer_productivity': {
        const targetRole = selectedReport === 'employee_productivity' ? 'employee' : 'freelancer';
        const members = staff.filter((s) => s.role === targetRole);
        return {
          title:
            targetRole === 'employee' ? 'تقرير إنتاجية كل موظف' : 'تقرير إنتاجية كل متعاون',
          subtitle: periodLabel,
          columns: ['الاسم', 'التخصص', 'إجمالي المهام', 'المعتمدة', 'المتأخرة', 'إجمالي المستحقات (ر.س)'],
          rows: members.map((m) => {
            const mt = filteredTasks.filter((t) => t.assigneeId === m.uid);
            const approved = mt.filter((t) => t.status === 'approved').length;
            const overdue = mt.filter(
              (t) => getDeadlineState(t.dueDate, t.dueTime, t.status === 'approved') === 'overdue'
            ).length;
            const agreed = mt.reduce((s, t) => s + t.agreedAmount, 0);
            return [m.fullName, m.specialty, mt.length, approved, overdue, agreed];
          }),
        };
      }

      case 'tasks_by_specialty': {
        const map = new Map<string, { total: number; approved: number; active: number; cost: number }>();
        for (const t of filteredTasks) {
          const cur = map.get(t.taskType) || { total: 0, approved: 0, active: 0, cost: 0 };
          cur.total += 1;
          if (t.status === 'approved') cur.approved += 1;
          else cur.active += 1;
          cur.cost += t.agreedAmount;
          map.set(t.taskType, cur);
        }
        return {
          title: 'تقرير عدد المهام لكل تخصص',
          subtitle: periodLabel,
          columns: ['نوع المهمة / التخصص', 'إجمالي المهام', 'المعتمدة', 'قيد العمل / المراجعة', 'إجمالي التكلفة (ر.س)'],
          rows: Array.from(map.entries()).map(([k, v]) => [k, v.total, v.approved, v.active, v.cost]),
        };
      }

      case 'overdue_tasks': {
        const overdue = filteredTasks.filter(
          (t) => getDeadlineState(t.dueDate, t.dueTime, t.status === 'approved') === 'overdue'
        );
        return {
          title: 'تقرير المهام المتأخرة',
          subtitle: periodLabel,
          columns: ['رقم الطلب', 'المهمة', 'المسؤول', 'الموعد النهائي', 'الوقت', 'الحالة'],
          rows: overdue.map((t) => [
            toArabicDigits(t.orderNumber),
            t.taskType,
            t.assigneeName,
            formatDate(t.dueDate),
            toArabicDigits(t.dueTime),
            TASK_STATUS_LABELS[t.status],
          ]),
        };
      }

      case 'staff_dues': {
        const map = new Map<string, { name: string; role: string; agreed: number; paid: number; rem: number }>();
        for (const t of filteredTasks) {
          const cur = map.get(t.assigneeId) || {
            name: t.assigneeName,
            role: t.assigneeRole === 'employee' ? 'موظف' : 'متعاون',
            agreed: 0,
            paid: 0,
            rem: 0,
          };
          cur.agreed += t.agreedAmount;
          cur.paid += t.paidAmount;
          cur.rem += t.remainingAmount;
          map.set(t.assigneeId, cur);
        }
        return {
          title: 'تقرير مستحقات كل شخص',
          subtitle: periodLabel,
          columns: ['الاسم', 'الصفة', 'إجمالي المستحقات (ر.س)', 'المصروف (ر.س)', 'المتبقي (ر.س)'],
          rows: Array.from(map.values()).map((v) => [v.name, v.role, v.agreed, v.paid, v.rem]),
        };
      }

      case 'disbursements': {
        const totalOut = filteredPayments.reduce((s, p) => s + p.amount, 0);
        return {
          title: 'تقرير عمليات الصرف والتسويات',
          subtitle: periodLabel,
          columns: ['رقم العملية', 'النوع', 'رقم الطلب', 'المستفيد', 'المبلغ (ر.س)', 'التاريخ', 'الطريقة', 'المعتمد'],
          rows: filteredPayments.map((p) => [
            toArabicDigits(p.receiptNumber),
            p.entryType === 'reversal' ? 'عكس مالي' : 'صرف',
            toArabicDigits(p.orderNumber),
            p.recipientName,
            p.amount,
            `${formatDate(p.paymentDate)} · ${toArabicDigits(p.paymentTime)}`,
            p.paymentMethod,
            p.approvedByName,
          ]),
          summaryCards: [{ label: 'صافي المبالغ المصروفة', value: formatSAR(totalOut) }],
        };
      }

      case 'unpaid_dues': {
        const unpaid = filteredTasks.filter((t) => t.remainingAmount > 0);
        const totalUnpaid = unpaid.reduce((s, t) => s + t.remainingAmount, 0);
        return {
          title: 'تقرير المستحقات غير المصروفة',
          subtitle: periodLabel,
          columns: ['رقم الطلب', 'المستفيد', 'المهمة', 'حالة الاعتماد', 'المستحق', 'المصروف', 'المتبقي', 'حالة الصرف'],
          rows: unpaid.map((t) => [
            t.orderNumber,
            t.assigneeName,
            t.taskType,
            TASK_STATUS_LABELS[t.status],
            t.agreedAmount,
            t.paidAmount,
            t.remainingAmount,
            PAYMENT_STATUS_LABELS[t.paymentStatus],
          ]),
          summaryCards: [{ label: 'إجمالي المستحقات المتبقية', value: formatSAR(totalUnpaid) }],
        };
      }

      case 'client_revenue': {
        const totalPackage = filteredOrders.reduce((s, o) => s + o.packageTotal, 0);
        const totalCashIn = filteredOrders.reduce((s, o) => s + o.clientPaidAmount, 0);
        return {
          title: 'تقرير الإيرادات من العملاء (النقد المحصل مقابل المستحق)',
          subtitle: periodLabel,
          columns: ['رقم الطلب', 'العميل', 'العريس', 'الباقة', 'القيمة المستحقة (ر.س)', 'الإيراد النقدي المستلم (ر.س)'],
          rows: filteredOrders.map((o) => [
            o.orderNumber,
            o.customerName,
            o.groomName,
            o.packageType,
            o.packageTotal,
            o.clientPaidAmount,
          ]),
          summaryCards: [
            { label: 'إجمالي الإيراد النقدي المستلم فعلياً', value: formatSAR(totalCashIn) },
            { label: 'إجمالي قيمة الباقات المستحقة', value: formatSAR(totalPackage) },
          ],
        };
      }

      case 'client_receivables': {
        const withBalance = filteredOrders.filter((o) => o.clientRemainingAmount > 0);
        const totalReceivable = withBalance.reduce((s, o) => s + o.clientRemainingAmount, 0);
        return {
          title: 'تقرير المبالغ المتبقية غير المحصلة من العملاء',
          subtitle: periodLabel,
          columns: ['رقم الطلب', 'العميل', 'الجوال', 'العريس', 'قيمة الباقة', 'المستلم', 'المتبقي غير المحصل (ر.س)'],
          rows: withBalance.map((o) => [
            o.orderNumber,
            o.customerName,
            o.customerPhone,
            o.groomName,
            o.packageTotal,
            o.clientPaidAmount,
            o.clientRemainingAmount,
          ]),
          summaryCards: [
            { label: 'إجمالي الذمم المتبقية لدى العملاء (غير محصلة)', value: formatSAR(totalReceivable) },
          ],
        };
      }

      case 'operating_profit': {
        const taskCostByOrder = new Map<string, number>();
        for (const t of filteredTasks) {
          taskCostByOrder.set(t.orderId, (taskCostByOrder.get(t.orderId) || 0) + t.agreedAmount);
        }
        const totalPackages = filteredOrders.reduce((s, o) => s + o.packageTotal, 0);
        const totalCashCollected = filteredOrders.reduce((s, o) => s + o.clientPaidAmount, 0);
        const totalReceivable = filteredOrders.reduce((s, o) => s + o.clientRemainingAmount, 0);
        const totalTeamDues = filteredTasks.reduce((s, t) => s + t.agreedAmount, 0);
        const netOperatingProfit = totalPackages - totalTeamDues;

        return {
          title: 'تقرير صافي الربح التشغيلي (قيمة الباقات المستحقة - مستحقات فريق العمل)',
          subtitle: periodLabel,
          columns: [
            'رقم الطلب',
            'العريس',
            'قيمة الباقة المستحقة',
            'المحصل نقدياً',
            'المتبقي غير المحصل',
            'مستحقات فريق العمل',
            'صافي الربح التشغيلي (ر.س)',
          ],
          rows: filteredOrders.map((o) => {
            const cost = taskCostByOrder.get(o.id) || 0;
            return [
              o.orderNumber,
              o.groomName,
              o.packageTotal,
              o.clientPaidAmount,
              o.clientRemainingAmount,
              cost,
              o.packageTotal - cost,
            ];
          }),
          summaryCards: [
            { label: 'إجمالي الباقات المستحقة من العملاء', value: formatSAR(totalPackages) },
            { label: 'النقد المستلم فعلياً (بدون غير المحصل)', value: formatSAR(totalCashCollected) },
            { label: 'المتبقي غير المحصل لدى العملاء', value: formatSAR(totalReceivable) },
            { label: 'إجمالي مستحقات فريق العمل', value: formatSAR(totalTeamDues) },
            { label: 'صافي الربح التشغيلي', value: formatSAR(netOperatingProfit) },
          ],
        };
      }
    }
  }, [
    selectedReport,
    filteredOrders,
    filteredTasks,
    filteredPayments,
    staff,
    monthFilter,
    calendarMode,
    formatDate,
    formatMonth,
  ]);

  return (
    <div className="space-y-6">
      {/* Report Selector & Export Toolbar */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedReport}
            onChange={(e) => setSelectedReport(e.target.value as ReportKey)}
            className="px-3.5 py-2 text-sm font-semibold border border-[#E4E7EC] rounded-lg bg-white text-[#0B132B]"
          >
            {REPORT_MENU.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>

          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
          />
          {monthFilter && (
            <button
              type="button"
              onClick={() => setMonthFilter('')}
              className="text-xs text-[#9B7732] font-semibold"
            >
              كل الأشهر
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void exportReportToExcel(reportData, selectedReport)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
          >
            <FileSpreadsheet className="w-4 h-4" />
            تصدير Excel
          </button>
          <button
            type="button"
            onClick={() => void triggerReportPdfPrint(selectedReport)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
          >
            <Printer className="w-4 h-4 text-[#DFC388]" />
            تصدير / طباعة PDF
          </button>
        </div>
      </div>

      {/* Report Document Preview (Print-ready) */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-display text-sm font-bold text-[#9B7732]">
              ART MOMENT – Wedding Management System
            </div>
            <h2 className="text-lg font-bold text-[#0B132B] mt-0.5">{reportData.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{reportData.subtitle}</p>
          </div>
        </div>

        {reportData.summaryCards && reportData.summaryCards.length > 0 && (
          <div className="px-6 py-4 bg-[#F6F7F9] border-b border-[#E4E7EC] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {reportData.summaryCards.map((c) => (
              <div key={c.label}>
                <div className="text-xs text-slate-500">{c.label}</div>
                <div className="text-base font-bold font-mono-tabular text-[#0B132B] mt-1">
                  {c.value}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto">
          {reportData.rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              لا توجد بيانات مطابقة لهذا التقرير في الفترة المحددة.
            </div>
          ) : (
            <table className="w-full text-right text-sm">
              <thead className="bg-[#F6F7F9] text-xs text-slate-600 border-b border-[#E4E7EC]">
                <tr>
                  {reportData.columns.map((col) => (
                    <th key={col} className="py-3 px-4 font-semibold whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {reportData.rows.map((row, idx) => (
                  <tr key={idx}>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-3 px-4 text-xs whitespace-nowrap ${
                          typeof cell === 'number' ? 'font-mono-tabular font-semibold' : ''
                        }`}
                      >
                        {typeof cell === 'number' ? formatNumberAr(cell) : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
