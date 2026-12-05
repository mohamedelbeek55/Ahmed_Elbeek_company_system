'use client';

import React from 'react';

interface EnteredPortCheckButtonProps {
  entered: boolean;
  loading?: boolean;
  onToggle: () => void;
  variant?: 'compact' | 'pill';
}

/**
 * Toggle control allowing the port representative (المندوب) to mark
 * that a convoy has entered the port/crossing, independently of unloading (تعتيق).
 */
export default function EnteredPortCheckButton({
  entered,
  loading = false,
  onToggle,
  variant = 'compact',
}: EnteredPortCheckButtonProps) {
  if (variant === 'pill') {
    return (
      <button
        type="button"
        onClick={onToggle}
        disabled={loading}
        aria-pressed={entered}
        title={entered ? 'تم دخول المنفذ — اضغط لإلغاء التحديد' : 'اضغط لتحديد أن البوصلة دخلت المنفذ'}
        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-DEFAULT font-label text-xs sm:text-label-sm font-bold transition min-h-[44px] cursor-pointer disabled:opacity-60 border ${
          entered
            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs hover:bg-emerald-700'
            : 'bg-white text-charcoal border-outline hover:border-emerald-600 hover:text-emerald-700 hover:bg-emerald-50/50'
        }`}
      >
        <span className="material-symbols-outlined text-lg">
          {loading ? 'progress_activity' : entered ? 'check_box' : 'check_box_outline_blank'}
        </span>
        <span>{entered ? 'دخلت المنفذ ✓' : 'دخلت المنفذ'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={loading}
      aria-pressed={entered}
      aria-label={entered ? 'تم دخول المنفذ — اضغط لإلغاء التحديد' : 'تحديد دخول المنفذ'}
      title={entered ? 'دخلت المنفذ (انتهى دور المندوب) — اضغط لإلغاء التحديد' : 'تحديد: دخلت المنفذ (انتهى دور المندوب)'}
      className={`group w-10 h-10 min-w-[40px] min-h-[40px] rounded-lg border-2 flex items-center justify-center transition cursor-pointer disabled:opacity-60 mx-auto ${
        entered
          ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs hover:bg-emerald-700'
          : 'bg-white border-outline text-outline/70 hover:border-emerald-500 hover:text-emerald-600 hover:bg-emerald-50/40'
      }`}
    >
      <span className={`material-symbols-outlined text-xl ${loading ? 'animate-spin' : ''}`}>
        {loading ? 'progress_activity' : 'check'}
      </span>
    </button>
  );
}
