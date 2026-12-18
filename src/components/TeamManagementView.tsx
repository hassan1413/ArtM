import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  ShieldBan,
  ShieldCheck,
  X,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import {
  AccountStatus,
  ProductionTask,
  ROLE_LABELS,
  SystemSettings,
  UserAccount,
  UserRole,
} from '../types/models';
import { formatSAR } from '../utils/riyadhTime';
import { isInternalAuthEmail } from '../utils/cryptoHelpers';
import {
  createStaffMember,
  deleteStaffMember,
  toggleStaffStatus,
  updateStaffMember,
  updateSystemSettings,
} from '../services/artMomentService';
import { useAuth } from '../context/AuthContext';
import { useCalendarPreference } from '../context/CalendarPreferenceContext';

interface TeamManagementViewProps {
  staff: UserAccount[];
  tasks: ProductionTask[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  actor: UserAccount;
}

export function TeamManagementView({
  staff,
  tasks,
  settings,
  actor,
}: TeamManagementViewProps) {
  const { refreshProfile } = useAuth();
  const { formatDate } = useCalendarPreference();

  // Add modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('employee');
  const [specialty, setSpecialty] = useState(settings.specialties[0] || 'مصور فوتوغرافي');
  const [customSpecialty, setCustomSpecialty] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Edit modal state
  const [editingMember, setEditingMember] = useState<UserAccount | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('employee');
  const [editSpecialty, setEditSpecialty] = useState('');
  const [editCustomSpecialty, setEditCustomSpecialty] = useState('');
  const [editStatus, setEditStatus] = useState<AccountStatus>('active');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);

  // Delete confirmation modal state
  const [deletingMember, setDeletingMember] = useState<UserAccount | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [roleFilter, setRoleFilter] = useState<string>('all');

  const staffStats = useMemo(() => {
    const map = new Map<
      string,
      { ordersSet: Set<string>; agreed: number; paid: number; remaining: number }
    >();
    for (const t of tasks) {
      const entry = map.get(t.assigneeId) || {
        ordersSet: new Set<string>(),
        agreed: 0,
        paid: 0,
        remaining: 0,
      };
      entry.ordersSet.add(t.orderId);
      entry.agreed += t.agreedAmount || 0;
      entry.paid += t.paidAmount || 0;
      entry.remaining += t.remainingAmount || 0;
      map.set(t.assigneeId, entry);
    }
    return map;
  }, [tasks]);

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    if (nextRole === 'admin') {
      setSpecialty('__admin_default__');
    } else if (specialty === '__admin_default__') {
      setSpecialty(settings.specialties[0] || 'مصور فوتوغرافي');
    }
  };

  const handleEditRoleChange = (nextRole: UserRole) => {
    setEditRole(nextRole);
    if (nextRole === 'admin' && !settings.specialties.includes(editSpecialty)) {
      setEditSpecialty('__admin_default__');
    } else if (nextRole !== 'admin' && editSpecialty === '__admin_default__') {
      setEditSpecialty(settings.specialties[0] || 'مصور فوتوغرافي');
    }
  };

  const openEditModal = (member: UserAccount) => {
    setFeedback(null);
    setEditingMember(member);
    setEditFullName(member.fullName);
    setEditUsername(member.username);
    setEditPhone(member.phone);
    setEditEmail(isInternalAuthEmail(member.email) ? '' : member.email);
    setEditRole(member.role);
    if (
      member.role === 'admin' &&
      (member.specialty === 'إدارة النظام' || member.specialty === 'الإدارة العامة')
    ) {
      setEditSpecialty('__admin_default__');
      setEditCustomSpecialty('');
    } else if (settings.specialties.includes(member.specialty)) {
      setEditSpecialty(member.specialty);
      setEditCustomSpecialty('');
    } else {
      setEditSpecialty('__custom__');
      setEditCustomSpecialty(member.specialty);
    }
    setEditStatus(member.status);
    setEditNewPassword('');
    setShowEditPassword(false);
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      let chosenSpecialty = specialty;
      if (specialty === '__admin_default__') {
        chosenSpecialty = 'إدارة النظام';
      } else if (specialty === '__custom__') {
        const trimmed = customSpecialty.trim();
        if (!trimmed) throw new Error('يرجى كتابة التخصص الجديد.');
        chosenSpecialty = trimmed;
        if (!settings.specialties.includes(trimmed)) {
          await updateSystemSettings({
            ...settings,
            specialties: [...settings.specialties, trimmed],
          });
        }
      }

      const res = await createStaffMember(
        {
          fullName,
          username,
          email: email.trim() || undefined,
          phone,
          role,
          specialty: chosenSpecialty,
          password,
        },
        actor
      );
      setFeedback({ type: 'ok', text: res.message });
      setShowAddModal(false);
      setFullName('');
      setUsername('');
      setPhone('');
      setEmail('');
      setPassword('');
      setRole('employee');
      setSpecialty(settings.specialties[0] || 'مصور فوتوغرافي');
      setCustomSpecialty('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر إنشاء الحساب.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setBusy(true);
    setFeedback(null);
    try {
      let chosenSpecialty = editSpecialty;
      if (editSpecialty === '__admin_default__') {
        chosenSpecialty = 'إدارة النظام';
      } else if (editSpecialty === '__custom__') {
        const trimmed = editCustomSpecialty.trim();
        if (!trimmed) throw new Error('يرجى كتابة التخصص.');
        chosenSpecialty = trimmed;
        if (!settings.specialties.includes(trimmed)) {
          await updateSystemSettings({
            ...settings,
            specialties: [...settings.specialties, trimmed],
          });
        }
      }

      const updated = await updateStaffMember({
        uid: editingMember.uid,
        fullName: editFullName,
        username: editUsername,
        email: editEmail.trim() || undefined,
        phone: editPhone,
        role: editRole,
        specialty: chosenSpecialty,
        status: editStatus,
        newPassword: editNewPassword || undefined,
      });

      if (editingMember.uid === actor.uid) {
        await refreshProfile();
      }

      setFeedback({
        type: 'ok',
        text: `تم تحديث بيانات حساب (${updated.fullName}) بنجاح.${
          editNewPassword ? ' كما تم تحديث كلمة المرور.' : ''
        }`,
      });
      setEditingMember(null);
      setEditNewPassword('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تعديل الحساب.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingMember) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deleteStaffMember(deletingMember.uid);
      setFeedback({
        type: 'ok',
        text: `تم حذف حساب (${deletingMember.fullName}) نهائياً من النظام.`,
      });
      setDeletingMember(null);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حذف الحساب.' });
      setDeletingMember(null);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (member: UserAccount) => {
    if (member.uid === actor.uid) return;
    setFeedback(null);
    try {
      const next = member.status === 'active' ? 'suspended' : 'active';
      await toggleStaffStatus(member, next, actor);
      setFeedback({
        type: 'ok',
        text: `تم ${next === 'suspended' ? 'إيقاف' : 'إعادة تفعيل'} حساب ${member.fullName}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تحديث الحالة.' });
    }
  };

  const visibleStaff = staff.filter((m) => (roleFilter === 'all' ? true : m.role === roleFilter));

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline shrink-0">
            إغلاق
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-1.5 flex flex-wrap items-center gap-1">
          {[
            { id: 'all', label: `الجميع (${staff.length})` },
            { id: 'admin', label: 'الإداريون والمدراء' },
            { id: 'employee', label: 'الموظفون' },
            { id: 'freelancer', label: 'المتعاونون' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                roleFilter === tab.id
                  ? 'bg-[#0B132B] text-white'
                  : 'text-slate-600 hover:bg-[#F6F7F9]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setShowAddModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
        >
          <UserPlus className="w-4 h-4 text-[#DFC388]" />
          إنشاء حساب إداري أو موظف
        </button>
      </div>

      {/* Team Members Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
              <tr>
                <th className="py-3 px-4 font-semibold">الاسم واسم المستخدم</th>
                <th className="py-3 px-4 font-semibold">التواصل</th>
                <th className="py-3 px-4 font-semibold">النوع والتخصص</th>
                <th className="py-3 px-4 font-semibold">تاريخ الانضمام</th>
                <th className="py-3 px-4 font-semibold">الحالة</th>
                <th className="py-3 px-4 font-semibold">الطلبات</th>
                <th className="py-3 px-4 font-semibold">المستحقات</th>
                <th className="py-3 px-4 font-semibold">المصروف</th>
                <th className="py-3 px-4 font-semibold">المتبقي</th>
                <th className="py-3 px-4 font-semibold">إجراءات الإدارة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC]">
              {visibleStaff.map((member) => {
                const stat = staffStats.get(member.uid);
                const isSelf = member.uid === actor.uid;
                return (
                  <tr key={member.uid} className="hover:bg-[#F6F7F9]/60">
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0B132B]">
                        {member.fullName}
                        {isSelf && (
                          <span className="mr-1.5 text-[11px] font-medium text-[#9B7732]">(أنت)</span>
                        )}
                      </div>
                      <div
                        className="text-xs text-slate-500 font-mono-tabular"
                        dir="ltr"
                        data-keep-latin-digits="true"
                      >
                        @{member.username}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-mono-tabular text-slate-700" dir="ltr">
                        {member.phone}
                      </div>
                      <div className="text-slate-500" dir="ltr" data-keep-latin-digits="true">
                        {isInternalAuthEmail(member.email) ? 'دخول باسم المستخدم' : member.email}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-semibold text-[#0B132B]">{ROLE_LABELS[member.role]}</div>
                      <div className="text-slate-500">{member.specialty}</div>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {formatDate(member.joinedDate)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          member.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {member.status === 'active' ? 'نشط' : 'موقوف'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs font-semibold">
                      {stat?.ordersSet.size || 0}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs">
                      {formatSAR(stat?.agreed || 0)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-emerald-700">
                      {formatSAR(stat?.paid || 0)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-[#9B7732]">
                      {formatSAR(stat?.remaining || 0)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4E7EC] text-[#0B132B] text-xs font-semibold hover:bg-[#F6F7F9]"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#9B7732]" />
                          تعديل
                        </button>

                        {!isSelf && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleToggleStatus(member)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                member.status === 'active'
                                  ? 'border-amber-200 text-amber-800 hover:bg-amber-50'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {member.status === 'active' ? (
                                <>
                                  <ShieldBan className="w-3.5 h-3.5" />
                                  إيقاف
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  تفعيل
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setFeedback(null);
                                setDeletingMember(member);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              حذف
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Account Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateStaff}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#0B132B]">
                  إنشاء حساب جديد (إداري أو موظف)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  يعمل الحساب مباشرة باسم المستخدم وكلمة المرور دون الحاجة لربطه بحساب Google.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الاسم الكامل *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="مثال: أحمد السالم"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رقم الجوال *
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  maxLength={30}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="05XXXXXXXX"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  نوع الحساب *
                </label>
                <select
                  value={role}
                  onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
                  <option value="admin">إداري / مدير (صلاحيات كاملة)</option>
                  <option value="employee">موظف</option>
                  <option value="freelancer">متعاون مستقل</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">التخصص *</label>
                <select
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
                  {role === 'admin' && <option value="__admin_default__">إدارة النظام</option>}
                  {settings.specialties.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                  <option value="__custom__">+ إضافة تخصص جديد</option>
                </select>
              </div>
            </div>

            {specialty === '__custom__' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم التخصص الجديد *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={customSpecialty}
                  onChange={(e) => setCustomSpecialty(e.target.value)}
                  placeholder="مثال: مدير مشاريع / مصور درون"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>
            )}

            <div className="p-4 rounded-xl bg-[#F6F7F9] border border-[#E4E7EC] space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B132B]">
                <KeyRound className="w-4 h-4 text-[#9B7732]" />
                <span>بيانات تسجيل الدخول المباشر</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    اسم المستخدم (للدخول) *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={40}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="ahmed_01"
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                    dir="ltr"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    أحرف إنجليزية وأرقام أو (_) أو (-) بدون مسافات.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    كلمة المرور (6 أحرف فأكثر) *
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full px-3 pl-9 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  البريد الإلكتروني للتواصل (اختياري)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="اختياري — للتواصل فقط"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                  dir="ltr"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246] disabled:opacity-50"
              >
                {busy ? 'جاري الإنشاء...' : 'حفظ وإنشاء الحساب'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Account Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#0B132B]">
                  تعديل بيانات الحساب ({editingMember.fullName})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  يمكنك تعديل البيانات، نوع الحساب، الحالة، أو تعيين كلمة مرور جديدة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الاسم الكامل *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رقم الجوال *
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  maxLength={30}
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم المستخدم *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={40}
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  نوع الحساب *
                </label>
                <select
                  value={editRole}
                  disabled={editingMember.uid === actor.uid}
                  onChange={(e) => handleEditRoleChange(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white disabled:bg-[#F6F7F9]"
                >
                  <option value="admin">إداري / مدير (صلاحيات كاملة)</option>
                  <option value="employee">موظف</option>
                  <option value="freelancer">متعاون مستقل</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">التخصص *</label>
                <select
                  value={editSpecialty}
                  onChange={(e) => setEditSpecialty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
                  {editRole === 'admin' && <option value="__admin_default__">إدارة النظام</option>}
                  {settings.specialties.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                  <option value="__custom__">+ تخصص مخصص</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  حالة الحساب *
                </label>
                <select
                  value={editStatus}
                  disabled={editingMember.uid === actor.uid}
                  onChange={(e) => setEditStatus(e.target.value as AccountStatus)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white disabled:bg-[#F6F7F9]"
                >
                  <option value="active">نشط</option>
                  <option value="suspended">موقوف</option>
                </select>
              </div>
            </div>

            {editSpecialty === '__custom__' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  التخصص المخصص *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={editCustomSpecialty}
                  onChange={(e) => setEditCustomSpecialty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>
            )}

            <div className="p-4 rounded-xl bg-[#F6F7F9] border border-[#E4E7EC] space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B132B]">
                <KeyRound className="w-4 h-4 text-[#9B7732]" />
                <span>تعيين كلمة مرور جديدة (اختياري)</span>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  كلمة المرور الجديدة (اتركه فارغاً للإبقاء على الحالية)
                </label>
                <div className="relative">
                  <input
                    type={showEditPassword ? 'text' : 'password'}
                    minLength={6}
                    value={editNewPassword}
                    onChange={(e) => setEditNewPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-3 pl-9 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword(!showEditPassword)}
                    aria-label={showEditPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showEditPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  البريد الإلكتروني للتواصل (اختياري)
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="اختياري — للتواصل فقط"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                  dir="ltr"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246] disabled:opacity-50"
              >
                {busy ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingMember && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E7EC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center shrink-0 text-red-700">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0B132B]">تأكيد حذف الحساب</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  هل أنت متأكد من حذف حساب{' '}
                  <strong className="text-[#0B132B]">{deletingMember.fullName}</strong> (
                  <span dir="ltr" data-keep-latin-digits="true">
                    @{deletingMember.username}
                  </span>
                  ) نهائياً؟
                </p>
                <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
                  ملاحظة: في حال كان الحساب مرتبطاً بمهام أو حركات مالية سابقة، سيمنع النظام الحذف
                  النهائي للحفاظ على دقة السجلات المحاسبية ويمكنك إيقافه بدلاً من ذلك.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingMember(null)}
                disabled={busy}
                className="px-4 py-2 rounded-lg border border-[#E4E7EC] text-xs font-semibold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800 disabled:opacity-50"
              >
                {busy ? 'جاري الحذف...' : 'تأكيد الحذف النهائي'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
