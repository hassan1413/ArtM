import React, { useMemo, useState } from 'react';
import {
  ShoppingBag,
  PlusCircle,
  Search,
  Pencil,
  Trash2,
  X,
  Save,
  AlertTriangle,
  FileSpreadsheet,
  Printer,
} from 'lucide-react';
import {
  PURCHASE_CATEGORY_LABELS,
  PurchaseCategory,
  PurchaseRecord,
  SystemSettings,
  WeddingOrder,
} from '../types/models';
import { createPurchase, deletePurchase, updatePurchase } from '../services/artMomentService';
import { formatSAR, getLocalRiyadhNow, toArabicDigits } from '../utils/riyadhTime';
import { exportReportToExcel, triggerReportPdfPrint } from '../utils/exportReports';
import { DateConversionHint, useCalendarPreference } from '../context/CalendarPreferenceContext';

interface PurchasesViewProps {
  purchases: PurchaseRecord[];
  orders: WeddingOrder[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  onOpenOrder: (orderId: string) => void;
}

export function PurchasesView({
  purchases,
  orders,
  settings,
  onOpenOrder,
}: PurchasesViewProps) {
  const { formatDate, formatMonth } = useCalendarPreference();
  const today = getLocalRiyadhNow().date;

  const [categoryTab, setCategoryTab] = useState<'all' | PurchaseCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [monthFilter, setMonthFilter] = useState('');

  // Form Modal State (Add / Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseRecord | null>(null);
  const [category, setCategory] = useState<PurchaseCategory>('services');
  const [title, setTitle] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [orderId, setOrderId] = useState('');
  const [amount, setAmount] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState(
    settings.paymentMethods[0] || 'تحويل بنكي'
  );
  const [invoiceReference, setInvoiceReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<PurchaseRecord | null>(null);

  const filteredPurchases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return purchases.filter((p) => {
      if (categoryTab !== 'all' && p.category !== categoryTab) return false;
      if (monthFilter && !p.purchaseDate.startsWith(monthFilter)) return false;
      if (q) {
        const hay = [
          p.purchaseNumber,
          p.title,
          p.vendorName || '',
          p.orderNumber || '',
          p.invoiceReference || '',
          p.notes || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [purchases, categoryTab, monthFilter, searchQuery]);

  const totalServices = useMemo(
    () =>
      purchases
        .filter((p) => p.category === 'services')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0),
    [purchases]
  );
  const totalGeneral = useMemo(
    () =>
      purchases
        .filter((p) => p.category === 'general')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0),
    [purchases]
  );
  const totalAll = totalServices + totalGeneral;
  const filteredTotal = useMemo(
    () => filteredPurchases.reduce((s, p) => s + (Number(p.amount) || 0), 0),
    [filteredPurchases]
  );

  const openAddModal = (defaultCat: PurchaseCategory = 'services') => {
    setEditingPurchase(null);
    setCategory(defaultCat);
    setTitle('');
    setVendorName('');
    setOrderId('');
    setAmount('');
    setPurchaseDate(today);
    setPaymentMethod(settings.paymentMethods[0] || 'تحويل بنكي');
    setInvoiceReference('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (p: PurchaseRecord) => {
    setEditingPurchase(p);
    setCategory(p.category);
    setTitle(p.title);
    setVendorName(p.vendorName || '');
    setOrderId(p.orderId || '');
    setAmount(String(p.amount));
    setPurchaseDate(p.purchaseDate);
    setPaymentMethod(p.paymentMethod);
    setInvoiceReference(p.invoiceReference || '');
    setNotes(p.notes || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const payload = {
      category,
      title,
      vendorName,
      orderId: orderId || null,
      amount: Number(amount) || 0,
      purchaseDate,
      paymentMethod,
      invoiceReference,
      notes,
    };
    try {
      if (editingPurchase) {
        const saved = await updatePurchase(editingPurchase.id, payload);
        setFeedback({
          type: 'ok',
          text: `تم تعديل سجل المشتريات ${saved.purchaseNumber} بنجاح.`,
        });
      } else {
        const saved = await createPurchase(payload);
        setFeedback({
          type: 'ok',
          text: `تم تسجيل عملية الشراء ${saved.purchaseNumber} (${PURCHASE_CATEGORY_LABELS[saved.category]}) بنجاح.`,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر حفظ سجل الشراء.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deletePurchase(deleteTarget.id);
      setFeedback({
        type: 'ok',
        text: `تم حذف سجل المشتريات ${deleteTarget.purchaseNumber} بنجاح.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر حذف السجل.',
      });
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleExportExcel = async () => {
    await exportReportToExcel(
      {
        title: 'تقرير المشتريات (الخدمات والمشتريات العامة) - ART MOMENT',
        subtitle: `التصنيف: ${
          categoryTab === 'all' ? 'الكل' : PURCHASE_CATEGORY_LABELS[categoryTab]
        }${monthFilter ? ` · الشهر: ${formatMonth(monthFilter)}` : ''}`,
        columns: [
          'رقم السند',
          'التصنيف',
          'اسم البند / الخدمة',
          'المورد',
          'رقم الطلب المرتبط',
          'تاريخ الشراء',
          'طريقة الدفع',
          'مرجع الفاتورة',
          'المبلغ (ر.س)',
          'ملاحظات',
        ],
        rows: filteredPurchases.map((p) => [
          toArabicDigits(p.purchaseNumber),
          PURCHASE_CATEGORY_LABELS[p.category],
          p.title,
          p.vendorName || '—',
          p.orderNumber ? toArabicDigits(p.orderNumber) : '—',
          formatDate(p.purchaseDate),
          p.paymentMethod,
          p.invoiceReference ? toArabicDigits(p.invoiceReference) : '—',
          p.amount,
          p.notes || '—',
        ]),
        summaryCards: [
          { label: 'إجمالي مشتريات الخدمات', value: formatSAR(totalServices) },
          { label: 'إجمالي المشتريات العامة', value: formatSAR(totalGeneral) },
          { label: 'الإجمالي الكلي للمشتريات', value: formatSAR(totalAll) },
        ],
      },
      'purchases_admin_report'
    );
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`no-print p-4 rounded-xl border text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline">
            إغلاق
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="text-xs text-slate-500">إجمالي مشتريات الخدمات</div>
          <div className="text-2xl font-bold text-[#0B132B] font-mono-tabular mt-2">
            {formatSAR(totalServices)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            عدد السجلات: {purchases.filter((p) => p.category === 'services').length}
          </div>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="text-xs text-slate-500">إجمالي المشتريات العامة</div>
          <div className="text-2xl font-bold text-[#9B7732] font-mono-tabular mt-2">
            {formatSAR(totalGeneral)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            عدد السجلات: {purchases.filter((p) => p.category === 'general').length}
          </div>
        </div>
        <div className="bg-[#0B132B] text-white border border-[#0B132B] rounded-xl p-5">
          <div className="text-xs text-slate-300">إجمالي المشتريات الكلي</div>
          <div className="text-2xl font-bold text-[#DFC388] font-mono-tabular mt-2">
            {formatSAR(totalAll)}
          </div>
          <div className="text-[11px] text-slate-300 mt-1">
            حصرية للمدير · إجمالي السجلات: {purchases.length}
          </div>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="text-xs text-slate-500">إجمالي التصفية الحالية</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono-tabular mt-2">
            {formatSAR(filteredTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            عدد النتائج: {filteredPurchases.length}
          </div>
        </div>
      </div>

      {/* Category Switcher + Actions + Filters */}
      <div className="no-print bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Category Segmented Toggle (Services | General | All) */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F6F7F9] border border-[#E4E7EC]">
            {[
              { id: 'all', label: `الكل (${purchases.length})` },
              {
                id: 'services',
                label: `الخدمات (${purchases.filter((p) => p.category === 'services').length})`,
              },
              {
                id: 'general',
                label: `عامة (${purchases.filter((p) => p.category === 'general').length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryTab(tab.id as typeof categoryTab)}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  categoryTab === tab.id
                    ? 'bg-[#0B132B] text-[#DFC388]'
                    : 'text-slate-600 hover:text-[#0B132B]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold text-[#0B132B] hover:bg-[#F6F7F9]"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => void triggerReportPdfPrint('purchases_admin_report')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold text-[#0B132B] hover:bg-[#F6F7F9]"
            >
              <Printer className="w-4 h-4 text-[#0B132B]" />
              PDF / طباعة
            </button>
            <button
              type="button"
              onClick={() =>
                openAddModal(categoryTab === 'general' ? 'general' : 'services')
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
            >
              <PlusCircle className="w-4 h-4 text-[#DFC388]" />
              <span>تسجيل شراء جديد</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث برقم السند، اسم البند، المورد، رقم الطلب المرتبط، الفاتورة..."
              className="w-full pr-9 pl-3 py-2 text-xs border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg font-mono-tabular"
            title="تصفية بالشهر"
          />
          {(searchQuery || monthFilter || categoryTab !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setMonthFilter('');
                setCategoryTab('all');
              }}
              className="text-xs font-semibold text-[#9B7732] hover:text-[#0B132B]"
            >
              مسح التصفية
            </button>
          )}
        </div>
      </div>

      {/* Purchases Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        {filteredPurchases.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <ShoppingBag className="w-9 h-9 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-[#0B132B]">لا توجد مشتريات مسجلة</div>
            <p className="text-xs text-slate-500">
              يمكنك تسجيل مشتريات الخدمات المرتبطة بالتغطيات أو المشتريات العامة للاستوديو.
            </p>
            <button
              type="button"
              onClick={() => openAddModal('services')}
              className="px-4 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold"
            >
              إضافة عملية شراء
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
                <tr>
                  <th className="py-3 px-4 font-semibold">رقم السند</th>
                  <th className="py-3 px-4 font-semibold">التصنيف</th>
                  <th className="py-3 px-4 font-semibold">البند / الوصف</th>
                  <th className="py-3 px-4 font-semibold">المورد</th>
                  <th className="py-3 px-4 font-semibold">الطلب المرتبط</th>
                  <th className="py-3 px-4 font-semibold">التاريخ</th>
                  <th className="py-3 px-4 font-semibold">طريقة الدفع</th>
                  <th className="py-3 px-4 font-semibold">المبلغ</th>
                  <th className="py-3 px-4 font-semibold no-print">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {filteredPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F6F7F9]/60">
                    <td className="py-3 px-4 font-mono-tabular font-bold text-[#0B132B] whitespace-nowrap">
                      {p.purchaseNumber}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-md text-xs font-semibold ${
                          p.category === 'services'
                            ? 'bg-blue-50 text-blue-800 border border-blue-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {PURCHASE_CATEGORY_LABELS[p.category]}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#0B132B]">{p.title}</div>
                      {(p.invoiceReference || p.notes) && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {p.invoiceReference ? `فاتورة: ${p.invoiceReference}` : ''}
                          {p.invoiceReference && p.notes ? ' · ' : ''}
                          {p.notes || ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{p.vendorName || '—'}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs">
                      {p.orderId && p.orderNumber ? (
                        <button
                          type="button"
                          onClick={() => onOpenOrder(p.orderId!)}
                          className="font-bold text-[#9B7732] hover:underline"
                        >
                          {p.orderNumber}
                        </button>
                      ) : (
                        <span className="text-slate-400">غير مرتبط</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {formatDate(p.purchaseDate)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {p.paymentMethod}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-bold text-[#0B132B] whitespace-nowrap">
                      {formatSAR(p.amount)}
                    </td>
                    <td className="py-3 px-4 no-print">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          title="تعديل"
                          className="p-1.5 rounded-lg border border-[#E4E7EC] text-slate-700 hover:bg-[#F6F7F9]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          title="حذف"
                          className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Purchase Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <h3 className="text-base font-bold text-[#0B132B]">
                {editingPurchase
                  ? `تعديل سجل شراء (${editingPurchase.purchaseNumber})`
                  : 'تسجيل عملية شراء جديدة'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-[#F6F7F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  تصنيف المشتريات *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['services', 'general'] as PurchaseCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                        category === cat
                          ? 'bg-[#0B132B] text-[#DFC388] border-[#0B132B]'
                          : 'bg-white text-slate-700 border-[#E4E7EC]'
                      }`}
                    >
                      {PURCHASE_CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المبلغ (ر.س) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم البند / الخدمة المشتراة *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={180}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    category === 'services'
                      ? 'مثل: طباعة ألبوم فاخر، إيجار إضاءة، استئجار عدسة...'
                      : 'مثل: مستلزمات مكتبية، صيانة، ضيافة الاستوديو...'
                  }
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم المورد / الجهة (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="اسم المورد أو المتجر"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ربط بطلب زواج (اختياري)
                </label>
                <select
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                >
                  <option value="">بدون ربط بطلب محدد</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.groomName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  تاريخ الشراء *
                </label>
                <input
                  type="date"
                  required
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
                <DateConversionHint date={purchaseDate} />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  طريقة الدفع *
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
                  {Array.from(new Set([...settings.paymentMethods, paymentMethod])).map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رقم الفاتورة / المرجع (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={invoiceReference}
                  onChange={(e) => setInvoiceReference(e.target.value)}
                  placeholder="رقم فاتورة المورد أو مرجع التحويل"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ملاحظات (اختياري)
                </label>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
              >
                <Save className="w-3.5 h-3.5 text-[#DFC388]" />
                {busy ? 'جاري الحفظ...' : editingPurchase ? 'حفظ التعديلات' : 'حفظ عملية الشراء'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-red-50 text-red-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-[#0B132B]">
                  تأكيد حذف سجل الشراء {deleteTarget.purchaseNumber}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  هل تريد حذف بند <strong>{deleteTarget.title}</strong> بقيمة{' '}
                  <strong className="font-mono-tabular">{formatSAR(deleteTarget.amount)}</strong>؟
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
              >
                {busy ? 'جاري الحذف...' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
