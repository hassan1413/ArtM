import React, { useState } from 'react';
import {
  Lock,
  User as UserIcon,
  ShieldAlert,
  LogOut,
  Camera,
  Eye,
  EyeOff,
  Phone,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginView() {
  const {
    needsSetup,
    setupError,
    authError,
    suspendedAccount,
    bootstrapAdmin,
    signInWithCredentials,
    logout,
    retrySetupCheck,
  } = useAuth();

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run admin setup state
  const [adminFullName, setAdminFullName] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleCredentialsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInWithCredentials(username, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (adminPassword.length < 6) {
      setLocalError('يجب أن تتكون كلمة المرور من 6 أحرف أو أرقام على الأقل.');
      return;
    }
    if (adminPassword !== adminConfirmPassword) {
      setLocalError('كلمتا المرور غير متطابقتين.');
      return;
    }
    setSubmitting(true);
    try {
      await bootstrapAdmin({
        fullName: adminFullName,
        username: adminUsername,
        phone: adminPhone,
        password: adminPassword,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'تعذر إنشاء حساب المدير.');
    } finally {
      setSubmitting(false);
    }
  };

  if (suspendedAccount) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6" dir="rtl">
        <div className="max-w-md w-full bg-white border border-[#E4E7EC] rounded-xl p-8 text-center">
          <div className="w-14 h-14 mx-auto mb-5 rounded-full bg-red-50 flex items-center justify-center text-red-700">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-[#0B132B] mb-2">تم إيقاف الحساب مؤقتاً</h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            تم إيقاف هذا الحساب من قبل مدير النظام. جميع سجلاتك السابقة محفوظة، يرجى مراجعة الإدارة
            لإعادة التفعيل.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#0B132B] text-white text-sm font-medium hover:bg-[#162246] transition-colors"
          >
            <LogOut className="w-4 h-4" />
            العودة لتسجيل الدخول بحساب آخر
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B132B] grid grid-cols-1 lg:grid-cols-12" dir="rtl">
      {/* Form Column */}
      <div className="lg:col-span-5 bg-white flex flex-col justify-center px-6 sm:px-12 lg:px-14 py-12">
        <div className="max-w-md w-full mx-auto">
          <div className="flex items-center gap-3.5 mb-8">
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#0B132B] border border-[#C5A059]/40 shrink-0 flex items-center justify-center">
              <img
                src="/src/assets/images/art_moment_brand_emblem_1796770819877.jpg"
                alt="شعار ART MOMENT"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-wide text-[#0B132B]">
                ART MOMENT
              </h1>
              <p className="text-xs text-slate-500">نظام إدارة باقات الزواج وفريق الإنتاج</p>
            </div>
          </div>

          {setupError && (
            <div className="mb-5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed space-y-2">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{setupError}</span>
              </div>
              <button
                type="button"
                onClick={() => void retrySetupCheck()}
                className="px-3 py-1 rounded bg-amber-900 text-white text-[11px] font-semibold hover:bg-amber-950"
              >
                إعادة فحص الاتصال بالخادم
              </button>
            </div>
          )}

          {needsSetup ? (
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9B7732] mb-2">
                <ShieldCheck className="w-4 h-4" />
                <span>التشغيل الأول للنظام — إعداد المدير الرئيسي</span>
              </div>
              <h2 className="text-xl font-bold text-[#0B132B] mb-1.5">
                إنشاء حساب المدير العام
              </h2>
              <p className="text-sm text-slate-500 mb-6 leading-relaxed">
                أنشئ حساب المدير الرئيسي الآن للدخول مباشرة باسم المستخدم وكلمة المرور، وبعدها
                يمكنك إضافة وتعديل وحذف حسابات الإداريين والموظفين من لوحة التحكم.
              </p>

              <form onSubmit={handleBootstrapAdmin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الاسم الكامل للمدير *
                  </label>
                  <div className="relative">
                    <UserCog className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      value={adminFullName}
                      onChange={(e) => setAdminFullName(e.target.value)}
                      placeholder="مثال: حسن السالم"
                      className="w-full pr-10 pl-3.5 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    رقم الجوال *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      minLength={5}
                      maxLength={30}
                      value={adminPhone}
                      onChange={(e) => setAdminPhone(e.target.value)}
                      placeholder="05XXXXXXXX"
                      className="w-full pr-10 pl-3.5 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
                      dir="ltr"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    اسم المستخدم للدخول *
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={40}
                      autoComplete="username"
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      placeholder="admin"
                      className="w-full pr-10 pl-3.5 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
                      dir="ltr"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 أحرف فأكثر بدون مسافات).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      كلمة المرور *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showAdminPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="6 أحرف فأكثر"
                        className="w-full pr-9 pl-9 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
                        dir="ltr"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPassword(!showAdminPassword)}
                        aria-label={showAdminPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showAdminPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      تأكيد كلمة المرور *
                    </label>
                    <input
                      type={showAdminPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={adminConfirmPassword}
                      onChange={(e) => setAdminConfirmPassword(e.target.value)}
                      placeholder="أعد كلمة المرور"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
                      dir="ltr"
                    />
                  </div>
                </div>

                {(localError || authError) && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                    {localError || authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#0B132B] text-white text-sm font-semibold hover:bg-[#162246] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'جاري التأسيس والدخول...' : 'تأسيس حساب المدير والدخول للنظام'}
                </button>
              </form>
            </div>
          ) : (
            <div>
              <h2 className="text-xl font-bold text-[#0B132B] mb-1.5">تسجيل الدخول إلى النظام</h2>
              <p className="text-sm text-slate-500 mb-6">
                أدخل اسم المستخدم وكلمة المرور المعتمدة من الإدارة للوصول إلى لوحة الإدارة أو بوابة
                الموظفين.
              </p>

              <form onSubmit={handleCredentialsLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    اسم المستخدم
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="ahmed_01"
                      className="w-full pr-10 pl-3.5 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
                      dir="ltr"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pr-10 pl-10 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {(localError || authError) && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                    {localError || authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#0B132B] text-white text-sm font-semibold hover:bg-[#162246] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'جاري التحقق...' : 'تسجيل الدخول'}
                </button>
              </form>

              <p className="mt-6 text-xs text-slate-500 text-center leading-relaxed">
                الدخول يتم مباشرة عبر اسم المستخدم وكلمة المرور دون الحاجة لحساب Google. في حال
                نسيان كلمة المرور، يرجى التواصل مع مدير النظام لإعادة تعيينها من لوحة الإدارة.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Editorial Studio Showcase Column */}
      <div className="hidden lg:flex lg:col-span-7 relative overflow-hidden bg-[#0B132B] items-end">
        <img
          src="/src/assets/images/art_moment_login_backdrop_1796770819417.jpg"
          alt="استوديو ART MOMENT للإنتاج وتوثيق حفلات الزفاف"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B132B] via-[#0B132B]/55 to-[#0B132B]/25" />
        <div className="relative z-10 p-14 max-w-2xl text-white">
          <div className="inline-flex items-center gap-2 text-xs text-[#DFC388] mb-3">
            <Camera className="w-4 h-4" />
            <span>الرياض · التوقيت المعتمد Asia/Riyadh · الريال السعودي SAR</span>
          </div>
          <h2 className="font-display text-4xl font-bold leading-snug mb-3 text-balance">
            إدارة متكاملة لباقات الزواج من الحجز وحتى التسليم النهائي
          </h2>
          <p className="text-sm text-slate-200 leading-relaxed max-w-xl">
            توزيع مهام التصوير الفوتوغرافي والفيديو وتصميم الدعوات والمونتاج، متابعة المواعيد
            واعتماد التسليمات، وإدارة المستحقات المالية بدقة محاسبية كاملة.
          </p>
        </div>
      </div>
    </div>
  );
}
