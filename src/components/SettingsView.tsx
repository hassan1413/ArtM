import React, { useState } from 'react';
import { Plus, Trash2, Save, KeyRound } from 'lucide-react';
import { DEFAULT_TASK_SEGMENTS, SystemSettings } from '../types/models';
import { updateSystemSettings } from '../services/artMomentService';
import { useAuth } from '../context/AuthContext';

export function SettingsView({ settings }: { settings: Omit<SystemSettings, 'updatedAt'> }) {
  const { profile, changeMyPassword } = useAuth();

  const [studioName, setStudioName] = useState(settings.studioName);
  const [specialties, setSpecialties] = useState<string[]>(settings.specialties);
  const [taskTypes, setTaskTypes] = useState<string[]>(settings.taskTypes);
  const [packageTypes, setPackageTypes] = useState<string[]>(settings.packageTypes);
  const [paymentMethods, setPaymentMethods] = useState<string[]>(settings.paymentMethods);
  const [taskSegments, setTaskSegments] = useState<string[]>(
    settings.taskSegments && settings.taskSegments.length > 0
      ? settings.taskSegments
      : DEFAULT_TASK_SEGMENTS
  );

  const [newSpecialty, setNewSpecialty] = useState('');
  const [newTaskType, setNewTaskType] = useState('');
  const [newPackageType, setNewPackageType] = useState('');
  const [newPaymentMethod, setNewPaymentMethod] = useState('');
  const [newTaskSegment, setNewTaskSegment] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await updateSystemSettings({
        studioName,
        specialties,
        taskTypes,
        packageTypes,
        paymentMethods,
        taskSegments,
      });
      setSavedMsg('تم حفظ إعدادات النظام والتخصصات والباقات بنجاح.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateMyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);
    if (!currentPassword) {
      setPwdFeedback({ type: 'err', text: 'يرجى إدخال كلمة المرور الحالية.' });
      return;
    }
    if (newPassword.length < 6) {
      setPwdFeedback({ type: 'err', text: 'يجب أن تتكون كلمة المرور من 6 أحرف أو أرقام على الأقل.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdFeedback({ type: 'err', text: 'كلمتا المرور غير متطابقتين.' });
      return;
    }
    setSavingPwd(true);
    try {
      await changeMyPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdFeedback({ type: 'ok', text: 'تم تعيين وتحديث كلمة المرور لحسابك بنجاح.' });
    } catch (err) {
      setPwdFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تحديث كلمة المرور.',
      });
    } finally {
      setSavingPwd(false);
    }
  };

  const renderEditableList = (
    title: string,
    items: string[],
    setItems: React.Dispatch<React.SetStateAction<string[]>>,
    inputValue: string,
    setInputValue: React.Dispatch<React.SetStateAction<string>>,
    placeholder: string
  ) => (
    <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-3">
      <h3 className="text-sm font-bold text-[#0B132B]">{title}</h3>
      <div className="flex gap-2">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder={placeholder}
          className="flex-1 px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg"
        />
        <button
          type="button"
          onClick={() => {
            const val = inputValue.trim();
            if (val && !items.includes(val)) {
              setItems([...items, val]);
              setInputValue('');
            }
          }}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" />
          إضافة
        </button>
      </div>
      <div className="divide-y divide-[#E4E7EC] border border-[#E4E7EC] rounded-lg">
        {items.map((item) => (
          <div key={item} className="px-3 py-2 flex items-center justify-between text-xs">
            <span className="font-medium text-[#0B132B]">{item}</span>
            {items.length > 1 && (
              <button
                type="button"
                onClick={() => setItems(items.filter((i) => i !== item))}
                className="text-slate-400 hover:text-red-700"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-8 max-w-5xl">
      <form onSubmit={handleSaveAll} className="space-y-6">
        {savedMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
            {savedMsg}
          </div>
        )}

        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">اسم الاستوديو</label>
          <input
            type="text"
            required
            value={studioName}
            onChange={(e) => setStudioName(e.target.value)}
            className="max-w-md w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {renderEditableList(
            'التخصصات المعتمدة لفريق العمل',
            specialties,
            setSpecialties,
            newSpecialty,
            setNewSpecialty,
            'إضافة تخصص جديد...'
          )}
          {renderEditableList(
            'أنواع المهام الإنتاجية',
            taskTypes,
            setTaskTypes,
            newTaskType,
            setNewTaskType,
            'إضافة نوع مهمة جديد...'
          )}
          {renderEditableList(
            'أنواع باقات الزواج',
            packageTypes,
            setPackageTypes,
            newPackageType,
            setNewPackageType,
            'إضافة باقة جديدة...'
          )}
          {renderEditableList(
            'طرق الصرف والدفع المعتمدة',
            paymentMethods,
            setPaymentMethods,
            newPaymentMethod,
            setNewPaymentMethod,
            'إضافة وسيلة دفع...'
          )}
          {renderEditableList(
            'فقرات تنفيذ المهام (اختيار متعدد عند إسناد المهمة)',
            taskSegments,
            setTaskSegments,
            newTaskSegment,
            setNewTaskSegment,
            'إضافة فقرة جديدة (مثل: حلاق، العصر...)'
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#0B132B] text-white text-sm font-semibold hover:bg-[#162246]"
        >
          <Save className="w-4 h-4 text-[#DFC388]" />
          {saving ? 'جاري الحفظ...' : 'حفظ جميع الإعدادات'}
        </button>
      </form>

      {/* Admin Own Password Card */}
      <form
        onSubmit={handleUpdateMyPassword}
        className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4 max-w-2xl"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#9B7732]" />
          <h3 className="text-sm font-bold text-[#0B132B]">
            تعيين أو تغيير كلمة مرور حسابي الحالي ({profile?.username ? `@${profile.username}` : ''})
          </h3>
        </div>
        <p className="text-xs text-slate-500">
          يمكنك تعيين كلمة مرور لحسابك الحالي أو إنشاء حسابات إداريين وموظفين جدد باسم المستخدم وكلمة
          المرور من قسم «فريق العمل».
        </p>
        {pwdFeedback && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              pwdFeedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {pwdFeedback.text}
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            كلمة المرور الحالية
          </label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="أدخل كلمة المرور الحالية"
            className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            dir="ltr"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              كلمة المرور الجديدة
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="6 أحرف فأكثر"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              dir="ltr"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              تأكيد كلمة المرور
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="أعد كتابة كلمة المرور"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              dir="ltr"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingPwd}
          className="px-5 py-2 rounded-lg border border-[#0B132B] text-[#0B132B] text-xs font-semibold hover:bg-[#F6F7F9] disabled:opacity-50"
        >
          {savingPwd ? 'جاري التحديث...' : 'حفظ كلمة المرور لحسابي'}
        </button>
      </form>
    </div>
  );
}
