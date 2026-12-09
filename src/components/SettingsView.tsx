import React, { useState } from 'react';
import { Plus, Trash2, Save } from 'lucide-react';
import { SystemSettings } from '../types/models';
import { updateSystemSettings } from '../services/artMomentService';

export function SettingsView({ settings }: { settings: Omit<SystemSettings, 'updatedAt'> }) {
  const [studioName, setStudioName] = useState(settings.studioName);
  const [specialties, setSpecialties] = useState<string[]>(settings.specialties);
  const [taskTypes, setTaskTypes] = useState<string[]>(settings.taskTypes);
  const [packageTypes, setPackageTypes] = useState<string[]>(settings.packageTypes);
  const [paymentMethods, setPaymentMethods] = useState<string[]>(settings.paymentMethods);

  const [newSpecialty, setNewSpecialty] = useState('');
  const [newTaskType, setNewTaskType] = useState('');
  const [newPackageType, setNewPackageType] = useState('');
  const [newPaymentMethod, setNewPaymentMethod] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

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
      });
      setSavedMsg('تم حفظ إعدادات النظام والتخصصات والباقات بنجاح.');
    } finally {
      setSaving(false);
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
    <form onSubmit={handleSaveAll} className="space-y-6 max-w-5xl">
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
  );
}
