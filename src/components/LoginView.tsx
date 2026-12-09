import React, { useState } from 'react';
import { Lock, Mail, ArrowRight, ShieldAlert, LogOut, CheckCircle2, Camera } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginView() {
  const {
    firebaseUser,
    authError,
    unauthorizedEmail,
    suspendedAccount,
    signInWithGoogle,
    signInWithEmail,
    resetPassword,
    logout,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await resetPassword(email);
      setResetSent(true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'تعذر إرسال رابط استعادة كلمة المرور.');
    } finally {
      setSubmitting(false);
    }
  };

  if (firebaseUser && (unauthorizedEmail || suspendedAccount)) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6" dir="rtl">
        <div className="max-w-md w-full bg-white border border-[#E4E7EC] rounded-xl p-8 text-center">
          <div className="w-14 h-14 mx-auto mb-5 rounded-full bg-red-50 flex items-center justify-center text-red-700">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-[#0B132B] mb-2">
            {suspendedAccount ? 'تم إيقاف الحساب مؤقتاً' : 'الحساب غير مصرح له بالدخول'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            {suspendedAccount
              ? 'تم إيقاف هذا الحساب من قبل مدير النظام. جميع سجلاتك السابقة محفوظة، يرجى مراجعة الإدارة لإعادة التفعيل.'
              : `البريد الإلكتروني (${unauthorizedEmail}) غير مسجل ضمن فريق عمل ART MOMENT. التسجيل العام مغلق ويتم إنشاء الحسابات من قبل المدير فقط.`}
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#0B132B] text-white text-sm font-medium hover:bg-[#162246] transition-colors"
          >
            <LogOut className="w-4 h-4" />
            تسجيل الخروج والمحاولة بحساب آخر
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

          {resetMode ? (
            <div>
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setResetSent(false);
                  setLocalError(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B132B] hover:text-[#C5A059] mb-5"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                العودة لتسجيل الدخول
              </button>
              <h2 className="text-xl font-bold text-[#0B132B] mb-1.5">استعادة كلمة المرور</h2>
              <p className="text-sm text-slate-500 mb-6">
                أدخل بريدك الإلكتروني المسجل لإرسال رابط تعيين كلمة مرور جديدة.
              </p>

              {resetSent ? (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <span>تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني بنجاح.</span>
                </div>
              ) : (
                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      البريد الإلكتروني
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@artmoment.sa"
                        className="w-full pr-10 pl-3.5 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
                        dir="ltr"
                      />
                    </div>
                  </div>

                  {(localError || authError) && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      {localError || authError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#0B132B] text-white text-sm font-semibold hover:bg-[#162246] disabled:opacity-50 transition-colors"
                  >
                    {submitting ? 'جاري الإرسال...' : 'إرسال رابط الاستعادة'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div>
              <h2 className="text-xl font-bold text-[#0B132B] mb-1.5">تسجيل الدخول إلى النظام</h2>
              <p className="text-sm text-slate-500 mb-6">
                بوابة داخلية مخصصة لإدارة الاستوديو والمصورين وفريق المونتاج والتصميم.
              </p>

              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    البريد الإلكتروني أو اسم المستخدم
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@domain.com"
                      className="w-full pr-10 pl-3.5 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
                      dir="ltr"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">كلمة المرور</label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetMode(true);
                        setLocalError(null);
                      }}
                      className="text-xs font-medium text-[#9B7732] hover:text-[#0B132B]"
                    >
                      استعادة كلمة المرور
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pr-10 pl-3.5 py-2.5 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#C5A059]"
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
                  {submitting ? 'جاري التحقق...' : 'تسجيل الدخول'}
                </button>
              </form>

              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#E4E7EC]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-slate-400">أو الدخول المعتمد عبر Google</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleLogin}
                className="w-full py-2.5 px-4 rounded-lg border border-[#E4E7EC] bg-white text-[#0B132B] text-sm font-semibold hover:bg-[#F6F7F9] disabled:opacity-50 transition-colors flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                تسجيل الدخول بحساب Google المعتمد
              </button>

              <p className="mt-6 text-xs text-slate-500 text-center leading-relaxed">
                التسجيل العام مغلق لحماية بيانات العملاء والمستحقات. يتم إنشاء حسابات الفريق من قبل
                مدير النظام فقط.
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
