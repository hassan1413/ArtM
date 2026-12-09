import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  PlayCircle,
  Inbox,
  RotateCcw,
} from 'lucide-react';
import {
  CLIENT_DELIVERY_LABELS,
  ClientDeliveryStatus,
  ORDER_STATUS_LABELS,
  OrderStatus,
  PAYMENT_STATUS_LABELS,
  PaymentStatus,
  TASK_STATUS_LABELS,
  TaskStatus,
} from '../types/models';

export function TaskStatusLabel({
  status,
  overdue,
}: {
  status: TaskStatus;
  overdue?: boolean;
}) {
  if (overdue && status !== 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>متأخر · {TASK_STATUS_LABELS[status]}</span>
      </span>
    );
  }

  switch (status) {
    case 'approved':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{TASK_STATUS_LABELS[status]}</span>
        </span>
      );
    case 'awaiting_review':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{TASK_STATUS_LABELS[status]}</span>
        </span>
      );
    case 'needs_revision':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>{TASK_STATUS_LABELS[status]}</span>
        </span>
      );
    case 'in_progress':
    case 'received':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap">
          <PlayCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{TASK_STATUS_LABELS[status]}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap">
          <Inbox className="w-3.5 h-3.5 shrink-0" />
          <span>{TASK_STATUS_LABELS[status]}</span>
        </span>
      );
  }
}

export function OrderStatusLabel({
  status,
  overdue,
}: {
  status: OrderStatus;
  overdue?: boolean;
}) {
  if (overdue && status !== 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>متأخر · {ORDER_STATUS_LABELS[status]}</span>
      </span>
    );
  }
  const colorMap: Record<OrderStatus, string> = {
    new: 'text-slate-600',
    in_progress: 'text-blue-700',
    ready_for_client: 'text-amber-700',
    completed: 'text-emerald-700',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${colorMap[status]}`}>
      {status === 'completed' ? (
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <Clock className="w-3.5 h-3.5 shrink-0" />
      )}
      <span>{ORDER_STATUS_LABELS[status]}</span>
    </span>
  );
}

export function PaymentStatusLabel({ status }: { status: PaymentStatus }) {
  const map: Record<PaymentStatus, string> = {
    unpaid: 'text-slate-600',
    partial: 'text-amber-700',
    paid: 'text-emerald-700',
  };
  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${map[status]}`}>
      {PAYMENT_STATUS_LABELS[status]}
    </span>
  );
}

export function ClientDeliveryLabel({ status }: { status: ClientDeliveryStatus }) {
  const map: Record<ClientDeliveryStatus, string> = {
    not_delivered: 'text-slate-600',
    ready_for_delivery: 'text-amber-700',
    delivered: 'text-emerald-700',
  };
  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${map[status]}`}>
      {CLIENT_DELIVERY_LABELS[status]}
    </span>
  );
}
