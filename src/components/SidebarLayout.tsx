import React, { useState } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  PlusCircle,
  CheckSquare,
  CalendarDays,
  Users,
  Wallet,
  ReceiptText,
  BarChart3,
  History,
  Settings,
  LogOut,
  Menu,
  X,
  UserCheck,
  Award,
  MailWarning,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../types/models';

export type AdminTab =
  | 'dashboard'
  | 'orders'
  | 'create_order'
  | 'tasks'
  | 'calendar'
  | 'team'
  | 'payroll'
  | 'payments_log'
  | 'reports'
  | 'activity'
  | 'settings';

export type StaffTab =
  | 'home'
  | 'my_tasks'
  | 'deadlines'
  | 'achievements'
  | 'my_earnings'
  | 'my_account';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
  { id: 'orders', label: 'الطلبات', icon: ClipboardList },
  { id: 'create_order', label: 'إنشاء طلب', icon: PlusCircle },
  { id: 'tasks', label: 'المهام', icon: CheckSquare },
  { id: 'calendar', label: 'التقويم', icon: CalendarDays },
  { id: 'team', label: 'فريق العمل', icon: Users },
  { id: 'payroll', label: 'المستحقات المالية', icon: Wallet },
  { id: 'payments_log', label: 'سجل الصرف', icon: ReceiptText },
  { id: 'reports', label: 'التقارير', icon: BarChart3 },
  { id: 'activity', label: 'سجل العمليات', icon: History },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

const STAFF_NAV: NavItem[] = [
  { id: 'home', label: 'الرئيسية', icon: LayoutDashboard },
  { id: 'my_tasks', label: 'مهامي', icon: CheckSquare },
  { id: 'deadlines', label: 'المواعيد', icon: CalendarDays },
  { id: 'achievements', label: 'سجل إنجازاتي', icon: Award },
  { id: 'my_earnings', label: 'مستحقاتي', icon: Wallet },
  { id: 'my_account', label: 'حسابي', icon: UserCheck },
];

interface SidebarLayoutProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  pageTitle: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}

export function SidebarLayout({
  activeTab,
  onSelectTab,
  pageTitle,
  primaryAction,
  children,
}: SidebarLayoutProps) {
  const { profile, firebaseUser, resendVerification, reloadVerificationStatus, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [verificationMsg, setVerificationMsg] = useState<string | null>(null);

  if (!profile) return null;

  const isAdmin = profile.role === 'admin';
  const navItems = isAdmin ? ADMIN_NAV : STAFF_NAV;
  const needsVerification = Boolean(firebaseUser && !firebaseUser.emailVerified);

  const handleNavClick = (id: string) => {
    onSelectTab(id);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col lg:flex-row" dir="rtl">
      {/* Mobile Header */}
      <div className="lg:hidden bg-[#0B132B] text-white px-4 py-3 flex items-center justify-between no-print">
        <div className="flex items-center gap-2.5">
          <img
            src="/src/assets/images/art_moment_brand_emblem_1796770819877.jpg"
            alt="ART MOMENT"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover border border-[#C5A059]/40"
          />
          <span className="font-display text-lg font-bold tracking-wide">ART MOMENT</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="القائمة"
          className="p-2 rounded-lg text-slate-200 hover:bg-white/10"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed lg:static inset-y-0 right-0 z-50 w-64 bg-[#0B132B] text-white flex flex-col shrink-0 transition-transform duration-200 no-print ${
          mobileOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg overflow-hidden border border-[#C5A059]/50 shrink-0 bg-[#121D3B]">
            <img
              src="/src/assets/images/art_moment_brand_emblem_1796770819877.jpg"
              alt="ART MOMENT"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="font-display text-lg font-bold tracking-wide text-[#DFC388] truncate">
              ART MOMENT
            </div>
            <div className="text-[11px] text-slate-300 truncate">إدارة باقات الزواج</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#C5A059] text-[#0B132B] font-semibold'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <div className="text-sm font-semibold text-white truncate">{profile.fullName}</div>
            <div className="text-xs text-[#DFC388] mt-0.5 truncate">
              {ROLE_LABELS[profile.role]} · {profile.specialty}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-white/15 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb/Title + Primary Action */}
        <header className="bg-white border-b border-[#E4E7EC] px-6 py-4 flex items-center justify-between gap-4 no-print">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#0B132B] truncate">{pageTitle}</h1>
            <div className="text-xs text-slate-500 mt-0.5">
              التوقيت المعتمد: الرياض (Asia/Riyadh) · العملة: الريال السعودي (ر.س)
            </div>
          </div>
          {primaryAction && <div className="shrink-0">{primaryAction}</div>}
        </header>

        {/* Email verification prompt for password-created users if unverified */}
        {needsVerification && (
          <div className="mx-6 mt-5 p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-start gap-2.5 text-sm text-amber-950">
              <MailWarning className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">يرجى تأكيد البريد الإلكتروني</div>
                <div className="text-xs text-amber-800 mt-0.5">
                  لتسجيل استلام المهام وتسليم المواد بأمان، يرجى تفعيل الرابط المرسل إلى بريدك الإلكتروني.
                </div>
                {verificationMsg && (
                  <div className="text-xs font-medium text-emerald-800 mt-1">{verificationMsg}</div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await resendVerification();
                  setVerificationMsg('تمت إعادة إرسال رابط التفعيل إلى بريدك.');
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-medium hover:bg-amber-800"
              >
                إرسال رابط التفعيل
              </button>
              <button
                type="button"
                onClick={() => void reloadVerificationStatus()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 text-xs font-medium hover:bg-amber-100"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                تحديث الحالة
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-5 sm:p-7 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
