import React, { useMemo, useState } from 'react';
import { UserPlus, ShieldBan, ShieldCheck, X } from 'lucide-react';
import {
  ProductionTask,
  ROLE_LABELS,
  SystemSettings,
  UserAccount,
  UserInvite,
} from '../types/models';
import { formatSAR } from '../utils/riyadhTime';
import {
  createStaffMember,
  toggleStaffStatus,
  updateSystemSettings,
} from '../services/artMomentService';

interface TeamManagementViewProps {
  staff: UserAccount[];
  invites: UserInvite[];
  tasks: ProductionTask[];
  settings: Omit<SystemSettings, 'updatedAt'>;
  actor: UserAccount;
}

export function TeamManagementView({
  staff,
  invites,
  tasks,
  settings,
  actor,
}: TeamManagementViewProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'employee' | 'freelancer'>('employee');
  const [specialty, setSpecialty] = useState(settings.specialties[0] || 'مصور فوتوغرافي');
  const [customSpecialty, setCustomSpecialty] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'password_and_invite' | 'google_invite'>('password_and_invite');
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

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      let chosenSpecialty = specialty;
      if (specialty === '__custom__') {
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
          email,
          phone,
          role,
          specialty: chosenSpecialty,
          password,
          mode,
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
      setCustomSpecialty('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر إضافة العضو.' });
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
  const pendingInvites = invites.filter((inv) => !inv.claimedByUid);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-1.5 flex items-center gap-1">
          {[
            { id: 'all', label: `الجميع (${staff.length})` },
            { id: 'employee', label: 'الموظفون' },
            { id: 'freelancer', label: 'المتعاونون' },
            { id: 'admin', label: 'المدراء' },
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
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-[#162246]"
        >
          <UserPlus className="w-4 h-4 text-[#DFC388]" />
          إضافة موظف أو متعاون
        </button>
      </div>

      {/* Team Members Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-[#F6F7F9] text-xs text-slate-500 border-b border-[#E4E7EC]">
              <tr>
                <th className="py-3 px-4 font-semibold">الاسم الكامل</th>
                <th className="py-3 px-4 font-semibold">التواصل</th>
                <th className="py-3 px-4 font-semibold">النوع والتخصص</th>
                <th className="py-3 px-4 font-semibold">تاريخ الانضمام</th>
                <th className="py-3 px-4 font-semibold">الحالة</th>
                <th className="py-3 px-4 font-semibold">الطلبات</th>
                <th className="py-3 px-4 font-semibold">المستحقات</th>
                <th className="py-3 px-4 font-semibold">المصروف</th>
                <th className="py-3 px-4 font-semibold">المتبقي</th>
                <th className="py-3 px-4 font-semibold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC]">
              {visibleStaff.map((member) => {
                const stat = staffStats.get(member.uid);
                return (
                  <tr key={member.uid} className="hover:bg-[#F6F7F9]/60">
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0B132B]">{member.fullName}</div>
                      <div className="text-xs text-slate-500 font-mono-tabular">@{member.username}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-mono-tabular text-slate-700" dir="ltr">
                        {member.phone}
                      </div>
                      <div className="text-slate-500" dir="ltr">
                        {member.email}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-semibold text-[#0B132B]">{ROLE_LABELS[member.role]}</div>
                      <div className="text-slate-500">{member.specialty}</div>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600">
                      {member.joinedDate}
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
                      {member.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(member)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                            member.status === 'active'
                              ? 'border-red-200 text-red-700 hover:bg-red-50'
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
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Invitations */}
      {pendingInvites.length > 0 && (
        <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E4E7EC]">
            <h3 className="text-sm font-bold text-[#0B132B]">
              دعوات الدخول المعتمدة بانتظار أول تسجيل دخول ({pendingInvites.length})
            </h3>
          </div>
          <div className="divide-y divide-[#E4E7EC]">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-bold text-[#0B132B]">{inv.fullName}</span> ·{' '}
                  <span dir="ltr">{inv.email}</span> · {ROLE_LABELS[inv.role]} ({inv.specialty})
                </div>
                <span className="text-amber-700 font-semibold">بانتظار دخول المستخدم عبر Google</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Staff Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateStaff}
            className="bg-white border border-[#E4E7EC] rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <h3 className="text-base font-bold text-[#0B132B]">إنشاء حساب موظف أو متعاون</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم الكامل *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">اسم المستخدم *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">رقم الجوال *</label>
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
                  البريد الإلكتروني *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">نوع الحساب *</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'employee' | 'freelancer')}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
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
                  placeholder="مثال: مهندس إضاءة / مصور درون"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                />
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-[#F6F7F9] border border-[#E4E7EC] space-y-3">
              <div className="text-xs font-bold text-[#0B132B]">طريقة التفعيل والدخول</div>
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={mode === 'password_and_invite'}
                    onChange={() => setMode('password_and_invite')}
                  />
                  <span>إنشاء بكلمة مرور + بريد إلكتروني</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={mode === 'google_invite'}
                    onChange={() => setMode('google_invite')}
                  />
                  <span>دعوة دخول معتمدة بحساب Google</span>
                </label>
              </div>

              {mode === 'password_and_invite' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    كلمة المرور الأولية (6 أحرف فأكثر) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                    dir="ltr"
                  />
                </div>
              )}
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
    </div>
  );
}
