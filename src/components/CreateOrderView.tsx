import React, { useState } from 'react';
import { PlusCircle, CheckCircle2 } from 'lucide-react';
import { SystemSettings, UserAccount } from '../types/models';
import { createWeddingOrder } from '../services/artMomentService';
import { formatSAR, getLocalRiyadhNow } from '../utils/riyadhTime';
import { DateConversionHint } from '../context/CalendarPreferenceContext';

interface CreateOrderViewProps {
  actor: UserAccount;
  settings: Omit<SystemSettings, 'updatedAt'>;
  onOrderCreated: (orderId: string) => void;
}

export function CreateOrderView({ actor, settings, onOrderCreated }: CreateOrderViewProps) {
  const today = getLocalRiyadhNow().date;

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [groomName, setGroomName] = useState('');
  const [coordinatorName, setCoordinatorName] = useState('');
  const [coordinatorPhone, setCoordinatorPhone] = useState('');
  const [eventType, setEventType] = useState('حفل زفاف');
  const [weddingDate, setWeddingDate] = useState(today);
  const [weddingTime, setWeddingTime] = useState('20:00');
  const [eventLocation, setEventLocation] = useState('');
  const [packageType, setPackageType] = useState(settings.packageTypes[0] || 'باقة الملكية الشاملة');
  const [packageDescription, setPackageDescription] = useState('');
  const [packageTotal, setPackageTotal] = useState('8000');
  const [clientPaidAmount, setClientPaidAmount] = useState('3000');
  const [agreedDeliveryDate, setAgreedDeliveryDate] = useState(today);
  const [agreedDeliveryTime, setAgreedDeliveryTime] = useState('18:00');
  const [adminNotes, setAdminNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalNum = Math.max(0, Number(packageTotal) || 0);
  const paidNum = Math.min(totalNum, Math.max(0, Number(clientPaidAmount) || 0));
  const remainingNum = Math.max(0, totalNum - paidNum);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await createWeddingOrder(
        {
          customerName,
          customerPhone,
          groomName,
          coordinatorName,
          coordinatorPhone,
          eventType,
          weddingDate,
          weddingTime,
          eventLocation,
          packageType,
          packageDescription,
          packageTotal: totalNum,
          clientPaidAmount: paidNum,
          agreedDeliveryDate,
          agreedDeliveryTime,
          adminNotes,
        },
        actor
      );
      onOrderCreated(result.orderId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الطلب.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl space-y-6">
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
        <div className="border-b border-[#E4E7EC] pb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[#0B132B]">بيانات العميل والمناسبة</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يُنشأ رقم الطلب تلقائياً وبشكل متسلسل فريد (AM-XXXX) عند الحفظ
            </p>
          </div>
          <span className="text-xs font-mono-tabular font-semibold text-[#9B7732]">
            ترقيم تلقائي متسلسل
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">اسم العميل *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="الاسم الكامل للعميل"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              رقم جوال العميل *
            </label>
            <input
              type="text"
              required
              minLength={5}
              maxLength={30}
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="05XXXXXXXX"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              dir="ltr"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">نوع المناسبة *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              placeholder="حفل زفاف / ملكة / خطوبة"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">اسم العريس *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={groomName}
              onChange={(e) => setGroomName(e.target.value)}
              placeholder="اسم العريس"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              اسم المنسق (اختياري)
            </label>
            <input
              type="text"
              maxLength={120}
              value={coordinatorName}
              onChange={(e) => setCoordinatorName(e.target.value)}
              placeholder="اسم منسق الحفل"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              رقم جوال المنسق (اختياري)
            </label>
            <input
              type="text"
              maxLength={30}
              value={coordinatorPhone}
              onChange={(e) => setCoordinatorPhone(e.target.value)}
              placeholder="05XXXXXXXX"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              dir="ltr"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              موقع المناسبة *
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={eventLocation}
              onChange={(e) => setEventLocation(e.target.value)}
              placeholder="الرياض - قاعة ..."
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">تاريخ الزواج *</label>
            <input
              type="date"
              required
              value={weddingDate}
              onChange={(e) => setWeddingDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
            />
            <DateConversionHint date={weddingDate} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">وقت الزواج *</label>
            <input
              type="time"
              required
              value={weddingTime}
              onChange={(e) => setWeddingTime(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
        <div className="border-b border-[#E4E7EC] pb-3">
          <h2 className="text-base font-bold text-[#0B132B]">تفاصيل الباقة والمالية والتسليم النهائي</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">نوع الباقة *</label>
            <select
              value={packageType}
              onChange={(e) => setPackageType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
            >
              {settings.packageTypes.map((pkg) => (
                <option key={pkg} value={pkg}>
                  {pkg}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              قيمة الباقة الإجمالية (ر.س) *
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={packageTotal}
              onChange={(e) => setPackageTotal(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              المبلغ المستلم من العميل (ر.س) *
            </label>
            <input
              type="number"
              min="0"
              max={totalNum}
              step="0.01"
              required
              value={clientPaidAmount}
              onChange={(e) => setClientPaidAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">
              المبلغ المتبقي من العميل
            </label>
            <div className="px-3 py-2 text-sm font-bold font-mono-tabular text-[#9B7732] bg-[#F6F7F9] border border-[#E4E7EC] rounded-lg">
              {formatSAR(remainingNum)}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              تاريخ التسليم النهائي للعميل *
            </label>
            <input
              type="date"
              required
              value={agreedDeliveryDate}
              onChange={(e) => setAgreedDeliveryDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
            />
            <DateConversionHint date={agreedDeliveryDate} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              وقت التسليم النهائي *
            </label>
            <input
              type="time"
              required
              value={agreedDeliveryTime}
              onChange={(e) => setAgreedDeliveryTime(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg font-mono-tabular"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">وصف الباقة</label>
            <textarea
              rows={3}
              value={packageDescription}
              onChange={(e) => setPackageDescription(e.target.value)}
              placeholder="تفاصيل التغطية، عدد الكاميرات، الألبومات، الدعوة..."
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">ملاحظات المدير</label>
            <textarea
              rows={3}
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder="توجيهات خاصة لفريق الإنتاج..."
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#0B132B] text-white text-sm font-semibold hover:bg-[#162246] disabled:opacity-50 transition-colors"
        >
          {submitting ? (
            <span>جاري إنشاء البطاقة...</span>
          ) : (
            <>
              <PlusCircle className="w-4 h-4 text-[#DFC388]" />
              <span>إنشاء الطلب وإصدار الفاتورة الإلكترونية</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
