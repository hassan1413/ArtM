import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, CheckCircle2, ClipboardList, Phone, MapPin, Calendar, Clock } from 'lucide-react';
import { WeddingOrder } from '../types/models';
import { formatSAR, toArabicDigits } from '../utils/riyadhTime';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';

interface ElectronicInvoiceViewProps {
  order: WeddingOrder;
  studioName?: string;
  justCreated?: boolean;
  onGoToAssignTasks?: () => void;
}

export function ElectronicInvoiceView({
  order,
  studioName = 'ART MOMENT',
  justCreated = false,
  onGoToAssignTasks,
}: ElectronicInvoiceViewProps) {
  const { formatDate, calendarMode } = useCalendarPreference();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

  const invoiceNumber = `INV-${order.orderNumber}`;
  const coordinatorName = order.coordinatorName || order.brideName || 'غير مسجل';
  const coordinatorPhone = order.coordinatorPhone || '—';
  const issuedDate =
    typeof order.createdAt === 'string' && order.createdAt.length >= 10
      ? order.createdAt.slice(0, 10)
      : order.weddingDate;

  useEffect(() => {
    let active = true;
    const qrPayload = [
      `${studioName} - فاتورة إلكترونية`,
      `رقم الفاتورة: ${invoiceNumber}`,
      `رقم الطلب: ${order.orderNumber}`,
      `العميل: ${order.customerName} (${order.customerPhone})`,
      `العريس: ${order.groomName}`,
      `المنسق: ${coordinatorName}${order.coordinatorPhone ? ` (${order.coordinatorPhone})` : ''}`,
      `الباقة: ${order.packageType}`,
      `الإجمالي: ${order.packageTotal} SAR`,
      `المدفوع: ${order.clientPaidAmount} SAR`,
      `المتبقي: ${order.clientRemainingAmount} SAR`,
      `تاريخ المناسبة: ${formatDate(order.weddingDate)}`,
    ].join('\n');

    QRCode.toDataURL(qrPayload, {
      width: 220,
      margin: 1,
      color: {
        dark: '#0B132B',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [
    studioName,
    invoiceNumber,
    order.orderNumber,
    order.customerName,
    order.customerPhone,
    order.groomName,
    coordinatorName,
    order.coordinatorPhone,
    order.packageType,
    order.packageTotal,
    order.clientPaidAmount,
    order.clientRemainingAmount,
    order.weddingDate,
    calendarMode,
    formatDate,
  ]);

  const handlePrintInvoice = () => {
    document.body.classList.add('printing-invoice');
    const cleanup = () => {
      document.body.classList.remove('printing-invoice');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1500);
  };

  const handleCopySummary = async () => {
    const text = `فاتورة إلكترونية ${toArabicDigits(invoiceNumber)}\n${studioName}\nالطلب: ${toArabicDigits(order.orderNumber)}\nالعميل: ${order.customerName} (${toArabicDigits(order.customerPhone)})\nالعريس: ${order.groomName}\nالمنسق: ${coordinatorName}${order.coordinatorPhone ? ` (${toArabicDigits(order.coordinatorPhone)})` : ''}\nالباقة: ${order.packageType}\nإجمالي الباقة: ${formatSAR(order.packageTotal)}\nالمستلم: ${formatSAR(order.clientPaidAmount)}\nالمتبقي: ${formatSAR(order.clientRemainingAmount)}\nتاريخ المناسبة: ${formatDate(order.weddingDate)} - ${toArabicDigits(order.weddingTime)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopyMessage('تم نسخ ملخص الفاتورة للحافظة.');
      window.setTimeout(() => setCopyMessage(null), 2500);
    } catch {
      setCopyMessage('تعذر النسخ التلقائي.');
    }
  };

  const isFullyPaid = Number(order.clientRemainingAmount) <= 0;

  return (
    <div className="space-y-4">
      {justCreated && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              تم اعتماد الطلب <strong className="font-mono-tabular">{order.orderNumber}</strong> وإصدار الفاتورة
              الإلكترونية تلقائياً.
            </span>
          </div>
          {onGoToAssignTasks && (
            <button
              type="button"
              onClick={onGoToAssignTasks}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#DFC388]" />
              <span>إسناد مهام الفريق الآن</span>
            </button>
          )}
        </div>
      )}

      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500">
          فاتورة إلكترونية معتمدة تتضمن رمز QR وتفاصيل الباقة والمنسق والمستحقات.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            نسخ ملخص الفاتورة
          </button>
          <button
            type="button"
            onClick={handlePrintInvoice}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
          >
            <Printer className="w-4 h-4 text-[#DFC388]" />
            <span>طباعة / حفظ الفاتورة PDF</span>
          </button>
        </div>
      </div>

      {copyMessage && (
        <div className="no-print text-xs px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
          {copyMessage}
        </div>
      )}

      <div
        id="electronic-invoice-sheet"
        className="bg-white rounded-xl border border-slate-200 p-6 md:p-8 shadow-sm text-[#0B132B] space-y-6"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b-2 border-[#C5A059]/40">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-xl overflow-hidden border border-[#C5A059]/60 shrink-0 bg-[#0B132B]">
              <img
                src="/src/assets/images/art_moment_brand_emblem_1796770819877.jpg"
                alt={studioName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h3 className="font-display text-2xl font-bold text-[#0B132B] tracking-wide">
                {studioName}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                إدارة باقات الزواج والتوثيق والإنتاج الفني
              </p>
              <div className="mt-1.5 inline-block px-2.5 py-0.5 rounded-md bg-[#0B132B] text-[#DFC388] text-[11px] font-bold">
                فاتورة إلكترونية — E-INVOICE
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-left space-y-1 text-xs">
              <div>
                <span className="text-slate-500">رقم الفاتورة: </span>
                <strong className="font-mono-tabular text-[#0B132B]">{invoiceNumber}</strong>
              </div>
              <div>
                <span className="text-slate-500">رقم الطلب: </span>
                <strong className="font-mono-tabular text-[#0B132B]">{order.orderNumber}</strong>
              </div>
              <div>
                <span className="text-slate-500">تاريخ الإصدار: </span>
                <strong className="font-mono-tabular text-[#0B132B]">{formatDate(issuedDate)}</strong>
              </div>
              <div>
                <span
                  className={`inline-block mt-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                    isFullyPaid
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                  }`}
                >
                  {isFullyPaid ? 'مدفوعة بالكامل' : 'دفعة جزئية / مستحق متبقي'}
                </span>
              </div>
            </div>

            {qrDataUrl && (
              <div className="p-1.5 rounded-lg border border-slate-200 bg-white shrink-0">
                <img
                  src={qrDataUrl}
                  alt={`QR ${invoiceNumber}`}
                  className="w-24 h-24 block"
                />
              </div>
            )}
          </div>
        </div>

        {/* Client & Coordinator & Event Info */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="text-[11px] font-bold text-[#9A742B] mb-1">بيانات العميل والعريس</div>
            <div>
              <span className="text-slate-500">اسم العميل: </span>
              <strong className="text-[#0B132B]">{order.customerName}</strong>
            </div>
            <div className="flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono-tabular">{order.customerPhone}</span>
            </div>
            <div>
              <span className="text-slate-500">اسم العريس: </span>
              <strong className="text-[#0B132B]">{order.groomName}</strong>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="text-[11px] font-bold text-[#9A742B] mb-1">بيانات المنسق</div>
            <div>
              <span className="text-slate-500">اسم المنسق: </span>
              <strong className="text-[#0B132B]">{coordinatorName}</strong>
            </div>
            <div className="flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500">جوال المنسق: </span>
              <strong className="font-mono-tabular text-[#0B132B]">{coordinatorPhone}</strong>
            </div>
            <div>
              <span className="text-slate-500">نوع المناسبة: </span>
              <strong>{order.eventType}</strong>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="text-[11px] font-bold text-[#9A742B] mb-1">تفاصيل الموعد والموقع</div>
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono-tabular">{formatDate(order.weddingDate)}</span>
              <Clock className="w-3.5 h-3.5 text-slate-400 mr-1" />
              <span className="font-mono-tabular">{order.weddingTime}</span>
            </div>
            <div className="flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>{order.eventLocation}</span>
            </div>
            <div>
              <span className="text-slate-500">التسليم المتفق عليه: </span>
              <strong className="font-mono-tabular">
                {formatDate(order.agreedDeliveryDate)} · {order.agreedDeliveryTime}
              </strong>
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#0B132B] text-white">
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                <th className="px-4 py-3 font-semibold">الباقة / وصف الخدمة</th>
                <th className="px-4 py-3 font-semibold">الكمية</th>
                <th className="px-4 py-3 font-semibold">القيمة الإجمالية</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr className="bg-white">
                <td className="px-4 py-3.5 font-mono-tabular text-slate-500">1</td>
                <td className="px-4 py-3.5">
                  <div className="font-bold text-[#0B132B] text-sm">{order.packageType}</div>
                  {order.packageDescription && (
                    <div className="text-slate-600 mt-1 leading-relaxed whitespace-pre-line">
                      {order.packageDescription}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3.5 font-mono-tabular">1</td>
                <td className="px-4 py-3.5 font-bold font-mono-tabular text-[#0B132B]">
                  {formatSAR(order.packageTotal)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Financial Totals */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex-1 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="font-bold text-[#0B132B] mb-1">ملاحظات الفاتورة</div>
            <p className="leading-relaxed">
              {order.adminNotes ||
                'تشمل هذه الفاتورة تنفيذ باقة التغطية والتوثيق المتفق عليها وتُعد مستنداً إلكترونياً معتمداً لدى الإدارة.'}
            </p>
          </div>

          <div className="w-full md:w-80 rounded-xl border border-slate-200 overflow-hidden text-xs">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200">
              <span className="text-slate-600">إجمالي قيمة الباقة</span>
              <span className="font-bold font-mono-tabular text-[#0B132B]">
                {formatSAR(order.packageTotal)}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 bg-white border-b border-slate-200">
              <span className="text-emerald-700 font-semibold">المبلغ المدفوع (المستلم)</span>
              <span className="font-bold font-mono-tabular text-emerald-700">
                {formatSAR(order.clientPaidAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 bg-[#0B132B] text-white">
              <span className="font-bold text-[#DFC388]">المتبقي المستحق على العميل</span>
              <span className="font-bold font-mono-tabular text-sm text-[#DFC388]">
                {formatSAR(order.clientRemainingAmount)}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>تم إصدار هذه الفاتورة إلكترونياً عبر نظام {studioName}</span>
          <span className="font-mono-tabular">{invoiceNumber}</span>
        </div>
      </div>
    </div>
  );
}
