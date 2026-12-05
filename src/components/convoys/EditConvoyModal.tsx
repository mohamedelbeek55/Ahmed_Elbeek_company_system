'use client';

import React, { useEffect, useState } from 'react';
import { ConvoyRepository } from '@/lib/store';
import type { ConvoyWithDetails, LoadingLocationId } from '@/types/database.types';

interface EditConvoyModalProps {
  convoy: ConvoyWithDetails | null;
  onClose: () => void;
  onSaved: (updated: ConvoyWithDetails) => void | Promise<void>;
}

/**
 * Reusable modal/bottom-sheet dialog to edit convoy metadata:
 * cargo name, bakasha number, loading location, truck count,
 * loading date, reference convoy date, and port-entry status.
 */
export default function EditConvoyModal({ convoy, onClose, onSaved }: EditConvoyModalProps) {
  const [cargoName, setCargoName] = useState('');
  const [bakashaNumber, setBakashaNumber] = useState('');
  const [locationId, setLocationId] = useState<LoadingLocationId>('rafah');
  const [truckCount, setTruckCount] = useState('1');
  const [loadingDate, setLoadingDate] = useState('');
  const [convoyDate, setConvoyDate] = useState('');
  const [completionDate, setCompletionDate] = useState('');
  const [enteredPort, setEnteredPort] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!convoy) return;
    setCargoName(convoy.cargo_name || '');
    setBakashaNumber(convoy.bakasha_number || '');
    setLocationId(convoy.location_id || 'rafah');
    setTruckCount(String(convoy.truck_count || 1));
    setLoadingDate(convoy.loading_date || '');
    setConvoyDate(convoy.convoy_date || '');
    setCompletionDate(convoy.completion_date || '');
    setEnteredPort(Boolean(convoy.entered_port));
    setError(null);
  }, [convoy]);

  if (!convoy) return null;

  const isCompleted = convoy.status === 'completed';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!cargoName.trim()) {
      setError('يرجى إدخال اسم البضاعة');
      return;
    }

    const parsedTrucks = parseInt(truckCount, 10);
    if (!parsedTrucks || parsedTrucks < 1 || parsedTrucks > 100) {
      setError('يرجى إدخال عدد شاحنات صحيح بين 1 و 100');
      return;
    }

    if (!loadingDate) {
      setError('يرجى تحديد تاريخ التحميل');
      return;
    }

    setIsSaving(true);
    try {
      const updated = await ConvoyRepository.updateConvoy(convoy.id, {
        cargo_name: cargoName.trim(),
        bakasha_number: bakashaNumber.trim() || null,
        location_id: locationId,
        truck_count: parsedTrucks,
        loading_date: loadingDate,
        convoy_date: convoyDate.trim() || null,
        completion_date: isCompleted ? (completionDate.trim() || null) : convoy.completion_date,
        entered_port: enteredPort,
      });

      if (!updated) {
        setError('تعذّر تحديث بيانات البوصلة، حاول مرة أخرى.');
        setIsSaving(false);
        return;
      }

      await onSaved(updated);
      onClose();
    } catch (err) {
      console.error('Update convoy error:', err);
      setError('حدث خطأ أثناء حفظ التعديلات.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-convoy-modal-title"
    >
      <div className="bg-light-surface border border-outline rounded-t-2xl sm:rounded-xl p-5 sm:p-6 max-w-xl w-full max-h-[92vh] overflow-y-auto shadow-2xl animate-in fade-in zoom-in-95 safe-area-bottom">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-light-gray pb-3.5 mb-5">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-pale-red text-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl">edit_note</span>
            </span>
            <div>
              <h3 id="edit-convoy-modal-title" className="font-headline text-headline-sm sm:text-headline-md font-bold text-charcoal">
                تعديل بيانات البوصلة
              </h3>
              <p className="text-xs sm:text-body-sm text-light-on-surface-variant tabular-nums">
                {convoy.convoy_number}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="إغلاق نافذة التعديل"
            className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-DEFAULT text-light-on-surface-variant hover:text-charcoal hover:bg-light-surface-variant transition cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-DEFAULT bg-pale-red border border-primary/30 text-primary text-body-sm flex items-center gap-2">
            <span className="material-symbols-outlined text-lg shrink-0">error</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Cargo Name */}
          <div>
            <label htmlFor="edit-cargo-name" className="block font-label text-label-md text-charcoal mb-1.5 font-bold">
              اسم البضاعة <span className="text-primary">*</span>
            </label>
            <input
              id="edit-cargo-name"
              type="text"
              required
              enterKeyHint="next"
              value={cargoName}
              onChange={(e) => setCargoName(e.target.value)}
              placeholder="أدخل اسم البضاعة"
              className="w-full border-2 border-outline rounded-DEFAULT px-3.5 py-2.5 font-body text-body-md text-charcoal focus:border-primary outline-none transition min-h-[46px]"
            />
          </div>

          {/* Bakasha Number */}
          <div>
            <label htmlFor="edit-bakasha-number" className="block font-label text-label-md text-charcoal mb-1.5 font-bold">
              رقم البكاشه
            </label>
            <input
              id="edit-bakasha-number"
              type="text"
              inputMode="text"
              enterKeyHint="next"
              value={bakashaNumber}
              onChange={(e) => setBakashaNumber(e.target.value)}
              placeholder="مثال: 2491414 (اختياري)"
              className="w-full border-2 border-outline rounded-DEFAULT px-3.5 py-2.5 font-body text-body-md font-semibold tabular-nums text-charcoal focus:border-primary outline-none transition min-h-[46px]"
            />
          </div>

          {/* Location & Truck Count */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="edit-location-id" className="block font-label text-label-md text-charcoal mb-1.5 font-bold">
                مكان التحميل <span className="text-primary">*</span>
              </label>
              <div className="relative flex items-center">
                <select
                  id="edit-location-id"
                  required
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value as LoadingLocationId)}
                  className="w-full border-2 border-outline rounded-DEFAULT px-3.5 py-2.5 pr-10 font-body text-body-md font-semibold text-charcoal focus:border-primary outline-none transition bg-light-surface appearance-none cursor-pointer min-h-[46px]"
                >
                  <option value="rafah">ميناء رفح</option>
                  <option value="al_awja">ميناء العوجة</option>
                </select>
                <span className="material-symbols-outlined absolute right-3 text-primary text-lg pointer-events-none">
                  anchor
                </span>
                <span className="material-symbols-outlined absolute left-3 text-light-on-surface-variant pointer-events-none">
                  expand_more
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="edit-truck-count" className="block font-label text-label-md text-charcoal mb-1.5 font-bold">
                عدد الشاحنات <span className="text-primary">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  id="edit-truck-count"
                  type="number"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  enterKeyHint="next"
                  required
                  min={1}
                  max={100}
                  value={truckCount}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTruckCount(val === '' ? '' : val.replace(/^0+/, ''));
                  }}
                  className="w-full border-2 border-outline rounded-DEFAULT px-3.5 py-2.5 pl-16 font-body text-body-md font-bold tabular-nums text-charcoal focus:border-primary outline-none transition min-h-[46px]"
                />
                <span className="absolute left-3 text-xs text-light-on-surface-variant font-semibold pointer-events-none">
                  شاحنة
                </span>
              </div>
            </div>
          </div>

          {/* Dates Row: Loading Date & Reference Convoy Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="edit-loading-date" className="block font-label text-label-md text-charcoal mb-1.5 font-bold">
                تاريخ التحميل <span className="text-primary">*</span>
              </label>
              <input
                id="edit-loading-date"
                type="date"
                required
                value={loadingDate}
                onChange={(e) => setLoadingDate(e.target.value)}
                className="w-full border-2 border-outline rounded-DEFAULT px-3.5 py-2.5 font-body text-body-md font-semibold tabular-nums text-charcoal focus:border-primary outline-none transition min-h-[46px]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="edit-convoy-date" className="font-label text-label-md text-charcoal font-bold">
                  تاريخ البوصلة (مرجعي)
                </label>
                {convoyDate && (
                  <button
                    type="button"
                    onClick={() => setConvoyDate('')}
                    className="text-xs text-primary font-semibold hover:underline cursor-pointer"
                  >
                    مسح التاريخ
                  </button>
                )}
              </div>
              <input
                id="edit-convoy-date"
                type="date"
                value={convoyDate}
                onChange={(e) => setConvoyDate(e.target.value)}
                className="w-full border-2 border-outline rounded-DEFAULT px-3.5 py-2.5 font-body text-body-md font-semibold tabular-nums text-charcoal focus:border-primary outline-none transition min-h-[46px]"
              />
            </div>
          </div>

          {isCompleted && (
            <div>
              <label htmlFor="edit-completion-date" className="block font-label text-label-md text-charcoal mb-1.5 font-bold">
                تاريخ التعتيق
              </label>
              <input
                id="edit-completion-date"
                type="date"
                value={completionDate}
                onChange={(e) => setCompletionDate(e.target.value)}
                className="w-full border-2 border-outline rounded-DEFAULT px-3.5 py-2.5 font-body text-body-md font-semibold tabular-nums text-charcoal focus:border-primary outline-none transition min-h-[46px]"
              />
            </div>
          )}

          {/* Port Entry Toggle */}
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border-2 border-outline/80 hover:border-emerald-500/60 bg-light-surface-variant/40 cursor-pointer min-h-[52px] transition">
            <div className="flex items-center gap-2.5">
              <span className={`material-symbols-outlined text-2xl ${enteredPort ? 'text-emerald-600' : 'text-light-on-surface-variant'}`}>
                {enteredPort ? 'verified' : 'local_shipping'}
              </span>
              <div>
                <span className="block font-label text-label-md font-bold text-charcoal">
                  دخلت المنفذ (انتهى دور المندوب)
                </span>
                <span className="block text-xs text-light-on-surface-variant">
                  علامة توثّق دخول القافلة للمنفذ قبل إجراء التعتيق والحسابات
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={enteredPort}
              onChange={(e) => setEnteredPort(e.target.checked)}
              className="w-5 h-5 rounded border-outline text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
            />
          </label>

          {/* Footer Buttons */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-4 border-t border-light-gray">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="w-full sm:w-auto px-5 py-2.5 border border-outline rounded-DEFAULT text-charcoal hover:bg-light-surface-variant font-label text-label-md transition cursor-pointer min-h-[46px] flex items-center justify-center"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="w-full sm:w-auto px-6 py-2.5 bg-primary hover:bg-opacity-95 text-on-primary rounded-DEFAULT font-label text-label-md font-bold shadow-xs transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 min-h-[46px]"
            >
              <span className="material-symbols-outlined text-lg">save</span>
              <span>{isSaving ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
