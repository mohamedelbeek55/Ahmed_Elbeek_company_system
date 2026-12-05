'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { ConvoyRepository, sortConvoysByBakasha } from '@/lib/store';
import type { ConvoyWithDetails } from '@/types/database.types';
import EditConvoyModal from '@/components/convoys/EditConvoyModal';
import EnteredPortCheckButton from '@/components/convoys/EnteredPortCheckButton';

export default function DashboardPage() {
  const [convoys, setConvoys] = useState<ConvoyWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [editTarget, setEditTarget] = useState<ConvoyWithDetails | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConvoyWithDetails | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [togglingPortId, setTogglingPortId] = useState<string | null>(null);
  const [showEnteredConvoys, setShowEnteredConvoys] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    const data = await ConvoyRepository.getConvoys();
    setConvoys(sortConvoysByBakasha(data, { activeFirst: true }));
    setLoading(false);
  };

  const handleToggleEnteredPort = async (convoy: ConvoyWithDetails) => {
    const nextValue = !convoy.entered_port;
    setTogglingPortId(convoy.id);
    setConvoys((prev) =>
      prev.map((c) => (c.id === convoy.id ? { ...c, entered_port: nextValue } : c))
    );
    try {
      const updated = await ConvoyRepository.toggleEnteredPort(convoy.id, nextValue);
      if (updated) {
        setConvoys((prev) =>
          sortConvoysByBakasha(
            prev.map((c) => (c.id === convoy.id ? updated : c)),
            { activeFirst: true }
          )
        );
      }
    } catch (err) {
      console.error('Toggle entered_port error:', err);
      await loadData();
    } finally {
      setTogglingPortId(null);
    }
  };

  const handleConvoySaved = (updated: ConvoyWithDetails) => {
    setConvoys((prev) =>
      sortConvoysByBakasha(
        prev.map((c) => (c.id === updated.id ? updated : c)),
        { activeFirst: true }
      )
    );
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await ConvoyRepository.deleteConvoy(deleteTarget.id);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      console.error('Delete error:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  // Metrics calculation based on real convoys
  const activeConvoys = convoys.filter((c) => c.status === 'active');
  const completedConvoys = convoys.filter((c) => c.status === 'completed');
  
  const activeTrucksCount = activeConvoys.reduce((sum, c) => sum + (c.truck_count || 0), 0);

  // Rafah Stats
  const rafahConvoys = convoys.filter((c) => c.location_id === 'rafah');
  const rafahActive = rafahConvoys.filter((c) => c.status === 'active');
  const rafahCompleted = rafahConvoys.filter((c) => c.status === 'completed');
  const rafahActiveTrucks = rafahActive.reduce((sum, c) => sum + (c.truck_count || 0), 0);

  // Al-Awja Stats
  const awjaConvoys = convoys.filter((c) => c.location_id === 'al_awja');
  const awjaActive = awjaConvoys.filter((c) => c.status === 'active');
  const awjaCompleted = awjaConvoys.filter((c) => c.status === 'completed');
  const awjaActiveTrucks = awjaActive.reduce((sum, c) => sum + (c.truck_count || 0), 0);

  // Statements count
  const totalDocuments = convoys.reduce((sum, c) => sum + (c.documents?.length || 0), 0);
  const quickPendingActiveConvoys = convoys.filter((c) => c.status === 'active' && !c.entered_port);
  const pendingPortConvoys = convoys.filter((c) => !c.entered_port);
  const enteredPortConvoys = convoys.filter((c) => Boolean(c.entered_port));
  const enteredPendingUnloadingCount = enteredPortConvoys.filter((c) => c.status !== 'completed').length;

  const renderMobileConvoyCard = (convoy: ConvoyWithDetails) => {
    const isCompleted = convoy.status === 'completed';
    const enteredPort = Boolean(convoy.entered_port);

    return (
      <div
        key={convoy.id}
        className={`border rounded-xl p-4 shadow-xs space-y-3 transition ${
          enteredPort && !isCompleted
            ? 'bg-emerald-50/40 border-emerald-300'
            : 'bg-white border-outline'
        }`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-light-gray pb-2.5">
          <div>
            <Link
              href={`/convoys/${convoy.id}`}
              className="font-headline text-headline-sm font-bold text-charcoal hover:text-primary transition block"
            >
              {convoy.cargo_name}
            </Link>
            <span className="text-xs text-light-on-surface-variant tabular-nums">
              {convoy.convoy_number}
            </span>
          </div>

          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-label font-bold shrink-0 ${
            convoy.location_id === 'rafah'
              ? 'bg-red-50 text-primary border border-red-200'
              : 'bg-amber-50 text-warning border border-amber-300'
          }`}>
            <span className="material-symbols-outlined text-xs">anchor</span>
            <span>{convoy.location_id === 'rafah' ? 'ميناء رفح' : 'ميناء العوجة'}</span>
          </span>
        </div>

        {/* Port Entry Toggle (دخلت المنفذ) for quick tap on mobile */}
        <div className="flex items-center justify-between gap-2">
          <EnteredPortCheckButton
            entered={enteredPort}
            loading={togglingPortId === convoy.id}
            onToggle={() => handleToggleEnteredPort(convoy)}
            variant="pill"
          />
          {isCompleted ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-success border border-emerald-200 text-xs font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-success"></span>
              <span>معتّقة ومحسوبة</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-warning border border-amber-200 text-xs font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-warning animate-pulse"></span>
              <span>قيد التشغيل</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-center bg-light-surface-variant/60 p-2.5 rounded-lg text-xs">
          <div>
            <span className="text-light-on-surface-variant block mb-0.5">رقم البكاشه</span>
            <span className="font-bold text-charcoal tabular-nums text-xs">
              {convoy.bakasha_number || '—'}
            </span>
          </div>
          <div>
            <span className="text-light-on-surface-variant block mb-0.5">عدد الشاحنات</span>
            <span className="font-bold text-charcoal tabular-nums text-sm">
              {convoy.truck_count} شاحنة
            </span>
          </div>
          <div className="pt-1 border-t border-outline/30">
            <span className="text-light-on-surface-variant block mb-0.5">تاريخ التحميل</span>
            <span className="font-bold text-charcoal tabular-nums text-xs">
              {convoy.loading_date}
            </span>
          </div>
          <div className="pt-1 border-t border-outline/30">
            <span className="text-light-on-surface-variant block mb-0.5">تاريخ البوصلة</span>
            <span className="font-bold text-charcoal tabular-nums text-xs">
              {convoy.convoy_date || '—'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-light-gray">
          {isCompleted ? (
            <Link
              href={`/convoys/${convoy.id}/statement`}
              className="flex-1 py-2.5 bg-primary hover:bg-opacity-95 text-on-primary rounded-DEFAULT font-label text-label-sm font-bold flex items-center justify-center gap-1.5 shadow-xs transition min-h-[44px]"
            >
              <span className="material-symbols-outlined text-lg">picture_as_pdf</span>
              <span>البيان المعتمد</span>
            </Link>
          ) : (
            <Link
              href={`/convoys/${convoy.id}`}
              className="flex-1 py-2.5 bg-primary hover:bg-opacity-95 text-on-primary rounded-DEFAULT font-label text-label-sm font-bold flex items-center justify-center gap-1.5 shadow-xs transition min-h-[44px]"
            >
              <span className="material-symbols-outlined text-lg">local_shipping</span>
              <span>تعتيق</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setEditTarget(convoy)}
            className="p-2.5 text-light-on-surface-variant hover:text-charcoal hover:bg-light-surface-variant rounded-DEFAULT border border-outline/70 transition min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
            title="تعديل بيانات البوصلة"
            aria-label={`تعديل ${convoy.cargo_name}`}
          >
            <span className="material-symbols-outlined text-lg">edit</span>
          </button>

          <button
            type="button"
            onClick={() => setDeleteTarget(convoy)}
            className="p-2.5 text-light-on-surface-variant hover:text-primary hover:bg-pale-red rounded-DEFAULT border border-outline/70 transition min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
            title="حذف البوصلة"
            aria-label={`حذف ${convoy.cargo_name}`}
          >
            <span className="material-symbols-outlined text-lg">delete</span>
          </button>
        </div>
      </div>
    );
  };

  const renderDesktopConvoyRow = (convoy: ConvoyWithDetails, idx: number) => {
    const isCompleted = convoy.status === 'completed';
    const enteredPort = Boolean(convoy.entered_port);

    return (
      <tr
        key={convoy.id}
        className={
          enteredPort && !isCompleted
            ? 'bg-emerald-50/50 hover:bg-emerald-50/80'
            : idx % 2 === 1
            ? 'bg-light-surface-variant/40 hover:bg-light-surface-variant'
            : 'hover:bg-light-surface-variant/70'
        }
      >
        <td className="py-4 px-3 text-center">
          <EnteredPortCheckButton
            entered={enteredPort}
            loading={togglingPortId === convoy.id}
            onToggle={() => handleToggleEnteredPort(convoy)}
            variant="compact"
          />
        </td>
        <td className="py-4 px-4 font-semibold text-charcoal">
          <Link href={`/convoys/${convoy.id}`} className="hover:text-primary transition flex flex-col">
            <span className="font-bold text-body-lg text-charcoal flex items-center gap-2 flex-wrap">
              <span>{convoy.cargo_name}</span>
              {enteredPort && !isCompleted && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
                  دخلت المنفذ
                </span>
              )}
              {isCompleted && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-success border border-emerald-200">
                  معتّقة
                </span>
              )}
            </span>
            <span className="text-xs text-light-on-surface-variant tabular-nums">{convoy.convoy_number}</span>
          </Link>
        </td>
        <td className="py-4 px-4 tabular-nums">
          {convoy.bakasha_number ? (
            <span className="font-bold text-charcoal bg-light-surface-variant px-2.5 py-1 rounded border border-outline/60 text-xs">
              {convoy.bakasha_number}
            </span>
          ) : (
            <span className="text-light-on-surface-variant text-xs">—</span>
          )}
        </td>
        <td className="py-4 px-4">
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-label-sm font-label font-semibold whitespace-nowrap ${
            convoy.location_id === 'rafah'
              ? 'bg-red-50 text-primary border border-red-200'
              : 'bg-amber-50 text-warning border border-amber-200'
          }`}>
            <span className="material-symbols-outlined text-xs">anchor</span>
            <span>{convoy.location_id === 'rafah' ? 'ميناء رفح' : 'ميناء العوجة'}</span>
          </span>
        </td>
        <td className="py-4 px-4 tabular-nums font-bold text-charcoal whitespace-nowrap">
          {convoy.truck_count} شاحنة
        </td>
        <td className="py-4 px-4 tabular-nums text-light-on-surface-variant whitespace-nowrap">
          {convoy.loading_date}
        </td>
        <td className="py-4 px-4 tabular-nums whitespace-nowrap">
          {convoy.convoy_date ? (
            <span className="font-semibold text-charcoal">{convoy.convoy_date}</span>
          ) : (
            <span className="text-light-on-surface-variant text-xs">—</span>
          )}
        </td>
        <td className="py-4 px-4 text-center">
          <div className="flex items-center justify-center gap-1.5">
            {isCompleted ? (
              <Link
                href={`/convoys/${convoy.id}/statement`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-variant hover:bg-pale-red text-charcoal hover:text-primary font-label text-label-sm transition border border-outline whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-base">picture_as_pdf</span>
                <span>البيان</span>
              </Link>
            ) : (
              <Link
                href={`/convoys/${convoy.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-primary hover:bg-opacity-95 text-on-primary font-label text-label-sm font-bold shadow-xs transition whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-base">local_shipping</span>
                <span>تعتيق</span>
              </Link>
            )}

            {/* Edit Convoy Action */}
            <button
              type="button"
              onClick={() => setEditTarget(convoy)}
              className="p-2 rounded-DEFAULT text-light-on-surface-variant hover:text-charcoal hover:bg-light-surface-variant transition cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
              title="تعديل بيانات البوصلة"
              aria-label={`تعديل ${convoy.cargo_name}`}
            >
              <span className="material-symbols-outlined text-lg">edit</span>
            </button>

            {/* Admin Delete Action */}
            <button
              type="button"
              onClick={() => setDeleteTarget(convoy)}
              className="p-2 rounded-DEFAULT text-light-on-surface-variant hover:text-primary hover:bg-pale-red transition cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
              title="حذف البوصلة من النظام"
              aria-label={`حذف ${convoy.cargo_name}`}
            >
              <span className="material-symbols-outlined text-lg">delete</span>
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const tableHeaderRow = (
    <tr className="bg-charcoal text-on-primary border-b border-outline font-label text-label-md">
      <th scope="col" className="py-3.5 px-3 text-center w-24 whitespace-nowrap">دخلت المنفذ</th>
      <th scope="col" className="py-3.5 px-4">اسم البضاعة</th>
      <th scope="col" className="py-3.5 px-4 whitespace-nowrap">رقم البكاشه</th>
      <th scope="col" className="py-3.5 px-4 whitespace-nowrap">مكان التحميل</th>
      <th scope="col" className="py-3.5 px-4 whitespace-nowrap">عدد الشاحنات</th>
      <th scope="col" className="py-3.5 px-4 whitespace-nowrap">تاريخ التحميل</th>
      <th scope="col" className="py-3.5 px-4 whitespace-nowrap">تاريخ البوصلة</th>
      <th scope="col" className="py-3.5 px-4 text-center">الإجراءات</th>
    </tr>
  );

  return (
    <>
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-6 sm:py-8">
        
        {/* Welcome & Fast Action Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 sm:mb-8 bg-light-surface p-4 sm:p-6 rounded-xl border border-outline shadow-xs">
          <div>
            <div className="flex items-center gap-2 text-primary font-label text-label-sm mb-1">
              <span className="material-symbols-outlined text-base">verified</span>
              <span>النظام الإداري والمالي المعتمد — بوابة المالك</span>
            </div>
            <h2 className="font-headline text-headline-md sm:text-headline-lg font-bold text-charcoal">
              مرحباً بك، أ. أحمد البيك
            </h2>
            <p className="font-body text-body-sm sm:text-body-md text-light-on-surface-variant mt-0.5">
              متابعة فورية لتحميل البوصلات، تسجيل التعتيق بنقرة واحدة، وتنسيق بيانات السائقين واحتساب النولون والمبيت.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <Link
              href="/convoys/new"
              className="w-full sm:w-auto px-6 py-3.5 bg-primary hover:bg-opacity-95 text-on-primary rounded-DEFAULT font-label text-label-lg font-bold shadow-sm transition flex items-center justify-center gap-2 min-h-[48px]"
            >
              <span className="material-symbols-outlined text-xl">add_circle</span>
              <span>إنشاء بوصلة جديدة</span>
            </Link>
          </div>
        </div>

        {/* Quick-Glance Convoys Outside Port Card (All Screens, Charcoal & Crimson Balanced Layout) */}
        {!loading && (
          <section
            aria-label="عربيات خارج المعبر"
            className="bg-light-surface border border-outline border-t-[3px] border-t-primary rounded-xl overflow-hidden sm:p-6 mb-6 sm:mb-8 shadow-xs"
          >
            {/* Card Header */}
            <div className="flex items-center justify-between gap-3 px-3.5 py-3 sm:px-0 sm:pt-0 sm:pb-3 sm:mb-4 border-b border-outline/80">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-charcoal text-on-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg sm:text-2xl">local_shipping</span>
                </span>
                <h3 className="font-headline text-headline-sm sm:text-headline-md font-bold text-charcoal leading-tight truncate">
                  عربيات خارج المعبر
                </h3>
              </div>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-light-gray text-charcoal font-label text-xs sm:text-label-sm font-bold rounded-full border border-outline tabular-nums shrink-0">
                <span className="w-2 h-2 rounded-full bg-primary inline-block" />
                <span>
                  {quickPendingActiveConvoys.length} {quickPendingActiveConvoys.length >= 3 && quickPendingActiveConvoys.length <= 10 ? 'بوصلات' : 'بوصلة'}
                </span>
              </span>
            </div>

            {quickPendingActiveConvoys.length === 0 ? (
              <div className="m-3.5 sm:m-0 py-5 px-4 text-center rounded-lg border border-emerald-200 bg-emerald-50/50 text-emerald-800 text-xs sm:text-body-sm font-bold flex items-center justify-center gap-2">
                <span className="material-symbols-outlined text-lg text-success">check_circle</span>
                <span>جميع البوصلات الجارية دخلت المنفذ ✓</span>
              </div>
            ) : (
              <div className="sm:border sm:border-outline sm:rounded-lg overflow-hidden">
                <table className="w-full table-fixed sm:table-auto text-center sm:text-right border-collapse">
                  <thead>
                    <tr className="bg-charcoal text-on-primary border-b-2 border-primary font-label text-[11px] sm:text-label-md">
                      <th
                        scope="col"
                        className="py-2.5 sm:py-3 px-1 sm:px-3 text-center w-8 sm:w-12 text-white/75 border-l border-white/15 font-medium"
                      >
                        #
                      </th>
                      <th scope="col" className="py-2.5 sm:py-3 px-2 sm:px-4 text-center sm:text-right">البوصلة</th>
                      <th scope="col" className="py-2.5 sm:py-3 px-1.5 sm:px-4 text-center w-[82px] sm:w-44 whitespace-nowrap">رقم البكاشه</th>
                      <th scope="col" className="py-2.5 sm:py-3 px-1.5 sm:px-4 text-center w-[86px] sm:w-44 whitespace-nowrap">تاريخ البوصلة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline/70 text-xs sm:text-body-md">
                    {quickPendingActiveConvoys.map((convoy, idx) => (
                      <tr
                        key={convoy.id}
                        className={`transition ${
                          idx % 2 === 1
                            ? 'bg-light-gray/55 hover:bg-pale-red/20'
                            : 'bg-white hover:bg-pale-red/15'
                        }`}
                      >
                        <td className="py-2.5 sm:py-3 px-1 sm:px-3 text-center align-middle bg-light-gray/85 border-l border-outline text-light-on-surface-variant font-semibold text-[11px] sm:text-xs tabular-nums select-none">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 sm:py-3 px-2 sm:px-4 text-center sm:text-right align-middle min-w-0">
                          <Link
                            href={`/convoys/${convoy.id}`}
                            className="font-bold text-charcoal hover:text-primary transition block break-words leading-snug text-xs sm:text-body-md"
                          >
                            {convoy.cargo_name}
                          </Link>
                        </td>
                        <td className="py-2.5 sm:py-3 px-1.5 sm:px-4 text-center align-middle">
                          {convoy.bakasha_number ? (
                            <span className="inline-block bg-pale-red/60 text-primary border border-red-200/80 px-1.5 sm:px-2.5 py-0.5 rounded font-bold text-[11px] sm:text-xs tabular-nums break-all">
                              {convoy.bakasha_number}
                            </span>
                          ) : (
                            <span className="text-light-on-surface-variant text-xs">—</span>
                          )}
                        </td>
                        <td className="py-2.5 sm:py-3 px-1.5 sm:px-4 text-center align-middle tabular-nums whitespace-nowrap">
                          {convoy.convoy_date ? (
                            <span className="text-[11px] sm:text-body-sm font-semibold text-charcoal">
                              {convoy.convoy_date}
                            </span>
                          ) : (
                            <span className="text-light-on-surface-variant text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Quick Glanceable Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
          
          {/* Metric 1: Active Convoys */}
          <div className="bg-light-surface border border-outline hover:border-primary/50 transition p-5 rounded-lg shadow-xs flex items-center justify-between">
            <div>
              <p className="text-light-on-surface-variant font-body text-body-sm mb-1 font-medium">
                البوصلات النشطة حالياً
              </p>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-display-lg text-primary font-bold tabular-nums">
                  {activeConvoys.length}
                </span>
                <span className="text-body-sm text-light-on-surface-variant">بوصلات</span>
              </div>
              <span className="text-body-sm text-warning font-semibold flex items-center gap-1 mt-1">
                <span className="w-2 h-2 rounded-full bg-warning animate-pulse"></span>
                قيد السير والانتظار
              </span>
            </div>
            <div className="w-13 h-13 rounded-xl bg-pale-red text-primary flex items-center justify-center p-3">
              <span className="material-symbols-outlined text-3xl">rv_hookup</span>
            </div>
          </div>

          {/* Metric 2: Total Active Trucks */}
          <div className="bg-light-surface border border-outline hover:border-charcoal/40 transition p-5 rounded-lg shadow-xs flex items-center justify-between">
            <div>
              <p className="text-light-on-surface-variant font-body text-body-sm mb-1 font-medium">
                إجمالي الشاحنات على الطريق
              </p>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-display-lg text-charcoal font-bold tabular-nums">
                  {activeTrucksCount}
                </span>
                <span className="text-body-sm text-light-on-surface-variant">شاحنة تريلا</span>
              </div>
              <span className="text-body-sm text-charcoal font-medium mt-1 inline-block">
                موزعة على {activeConvoys.length} بوصلات
              </span>
            </div>
            <div className="w-13 h-13 rounded-xl bg-light-surface-variant text-charcoal flex items-center justify-center p-3">
              <span className="material-symbols-outlined text-3xl">local_shipping</span>
            </div>
          </div>

          {/* Metric 3: Completed Convoys */}
          <div className="bg-light-surface border border-outline hover:border-success/50 transition p-5 rounded-lg shadow-xs flex items-center justify-between">
            <div>
              <p className="text-light-on-surface-variant font-body text-body-sm mb-1 font-medium">
                البوصلات المكتملة والمعتّقة
              </p>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-display-lg text-success font-bold tabular-nums">
                  {completedConvoys.length}
                </span>
                <span className="text-body-sm text-light-on-surface-variant">بوصلة</span>
              </div>
              <span className="text-body-sm text-success font-semibold flex items-center gap-1 mt-1">
                <span className="material-symbols-outlined text-sm">check_circle</span>
                تم استخراج بياناتها
              </span>
            </div>
            <div className="w-13 h-13 rounded-xl bg-emerald-50 text-success flex items-center justify-center p-3">
              <span className="material-symbols-outlined text-3xl">task_alt</span>
            </div>
          </div>

          {/* Metric 4: Exported PDFs */}
          <div className="bg-light-surface border border-outline hover:border-primary/50 transition p-5 rounded-lg shadow-xs flex items-center justify-between">
            <div>
              <p className="text-light-on-surface-variant font-body text-body-sm mb-1 font-medium">
                البيانات المعتمدة الصادرة
              </p>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-display-lg text-charcoal font-bold tabular-nums">
                  {totalDocuments}
                </span>
                <span className="text-body-sm text-light-on-surface-variant">بيان رسمي</span>
              </div>
              <Link
                href="/archive"
                className="text-body-sm text-primary font-semibold flex items-center gap-1 mt-1 hover:underline"
              >
                <span>فتح الأرشيف</span>
                <span className="material-symbols-outlined text-xs">arrow_back</span>
              </Link>
            </div>
            <div className="w-13 h-13 rounded-xl bg-light-gray text-charcoal flex items-center justify-center p-3">
              <span className="material-symbols-outlined text-3xl">picture_as_pdf</span>
            </div>
          </div>

        </div>

        {/* Location-based Operational Split (رفح & العوجة) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-8">
          
          {/* Rafah Port Operational Summary */}
          <div className="bg-light-surface border-2 border-red-200 rounded-xl p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-light-gray pb-3 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-9 h-9 rounded-lg bg-pale-red text-primary flex items-center justify-center font-bold">
                  <span className="material-symbols-outlined text-xl">anchor</span>
                </span>
                <div>
                  <h3 className="font-headline text-headline-sm font-bold text-charcoal">
                    عمليات ميناء رفح
                  </h3>
                  <p className="text-body-sm text-light-on-surface-variant">المنفذ التجاري الرئيسي</p>
                </div>
              </div>
              <span className="px-2.5 py-1 bg-red-50 text-primary font-label text-label-sm font-bold rounded-full border border-red-200">
                {rafahConvoys.length} قافلة إجمالية
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-light-surface-variant/80 p-2.5 rounded-lg">
                <span className="text-body-sm text-light-on-surface-variant block text-xs">قوافل جارية</span>
                <span className="font-headline text-headline-md text-primary font-bold tabular-nums">
                  {rafahActive.length}
                </span>
                <span className="text-[11px] text-warning block font-semibold">تحت الانتظار</span>
              </div>
              <div className="bg-light-surface-variant/80 p-2.5 rounded-lg">
                <span className="text-body-sm text-light-on-surface-variant block text-xs">شاحنات على الطريق</span>
                <span className="font-headline text-headline-md text-charcoal font-bold tabular-nums">
                  {rafahActiveTrucks}
                </span>
                <span className="text-[11px] text-light-on-surface-variant block">تريلا محملة</span>
              </div>
              <div className="bg-light-surface-variant/80 p-2.5 rounded-lg">
                <span className="text-body-sm text-light-on-surface-variant block text-xs">قوافل مكتملة</span>
                <span className="font-headline text-headline-md text-success font-bold tabular-nums">
                  {rafahCompleted.length}
                </span>
                <span className="text-[11px] text-success block font-semibold">معتّقة ومحسوبة</span>
              </div>
            </div>
          </div>

          {/* Al-Awja Port Operational Summary */}
          <div className="bg-light-surface border-2 border-amber-200 rounded-xl p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-light-gray pb-3 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-9 h-9 rounded-lg bg-amber-50 text-warning flex items-center justify-center font-bold">
                  <span className="material-symbols-outlined text-xl">anchor</span>
                </span>
                <div>
                  <h3 className="font-headline text-headline-sm font-bold text-charcoal">
                    عمليات ميناء العوجة
                  </h3>
                  <p className="text-body-sm text-light-on-surface-variant">المنفذ التجاري الثانوي</p>
                </div>
              </div>
              <span className="px-2.5 py-1 bg-amber-50 text-charcoal font-label text-label-sm font-bold rounded-full border border-amber-300">
                {awjaConvoys.length} قافلة إجمالية
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-light-surface-variant/80 p-2.5 rounded-lg">
                <span className="text-body-sm text-light-on-surface-variant block text-xs">قوافل جارية</span>
                <span className="font-headline text-headline-md text-primary font-bold tabular-nums">
                  {awjaActive.length}
                </span>
                <span className="text-[11px] text-warning block font-semibold">تحت الانتظار</span>
              </div>
              <div className="bg-light-surface-variant/80 p-2.5 rounded-lg">
                <span className="text-body-sm text-light-on-surface-variant block text-xs">شاحنات على الطريق</span>
                <span className="font-headline text-headline-md text-charcoal font-bold tabular-nums">
                  {awjaActiveTrucks}
                </span>
                <span className="text-[11px] text-light-on-surface-variant block">تريلا محملة</span>
              </div>
              <div className="bg-light-surface-variant/80 p-2.5 rounded-lg">
                <span className="text-body-sm text-light-on-surface-variant block text-xs">قوافل مكتملة</span>
                <span className="font-headline text-headline-md text-success font-bold tabular-nums">
                  {awjaCompleted.length}
                </span>
                <span className="text-[11px] text-success block font-semibold">معتّقة ومحسوبة</span>
              </div>
            </div>
          </div>

        </div>

        {/* Live Operational Convoys Table */}
        <div className="bg-light-surface border border-outline rounded-xl p-4 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 sm:mb-6">
            <div>
              <h3 className="font-headline text-headline-sm sm:text-headline-md font-bold text-charcoal flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">view_list</span>
                <span>سجل البوصلات والعمليات</span>
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                مرتبة تلقائياً من أصغر رقم بكاشه للأكبر، مع تجميع البوصلات التي دخلت المنفذ أسفل القائمة.
              </p>
            </div>
            <Link
              href="/convoys"
              className="text-primary font-label text-label-md font-bold hover:underline flex items-center gap-1 self-start sm:self-auto"
            >
              <span>عرض جميع البوصلات</span>
              <span className="material-symbols-outlined text-base">arrow_back</span>
            </Link>
          </div>

          {/* Mobile Pending Port Convoys Cards (md:hidden) */}
          <div className="md:hidden space-y-3.5 mb-4">
            {loading ? (
              <div className="py-8 text-center text-light-on-surface-variant">
                <span className="material-symbols-outlined text-3xl animate-spin text-primary block mb-2">
                  progress_activity
                </span>
                <p className="text-body-sm font-medium">جارٍ تحميل البوصلات...</p>
              </div>
            ) : convoys.length === 0 ? (
              <div className="py-8 text-center text-light-on-surface-variant">
                <span className="material-symbols-outlined text-4xl block mb-2 text-outline">
                  inventory_2
                </span>
                <p className="font-headline text-headline-sm font-bold text-charcoal mb-1">
                  لا توجد بوصلات شحن مسجلة حالياً
                </p>
                <Link
                  href="/convoys/new"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-on-primary rounded-DEFAULT font-label text-label-md font-bold hover:bg-opacity-95 shadow-xs transition mt-3"
                >
                  <span className="material-symbols-outlined text-lg">add_circle</span>
                  <span>إنشاء أول بوصلة</span>
                </Link>
              </div>
            ) : pendingPortConvoys.length === 0 ? (
              <div className="py-6 px-4 text-center bg-emerald-50/50 border border-emerald-200 rounded-xl text-charcoal">
                <span className="material-symbols-outlined text-3xl text-emerald-600 block mb-1.5">
                  task_alt
                </span>
                <p className="font-headline text-body-md font-bold">
                  جميع البوصلات الحالية دخلت المنفذ ✓
                </p>
                <p className="text-xs text-light-on-surface-variant mt-1">
                  اضغط على زر العرض أدناه لمتابعة البوصلات التي دخلت المنفذ.
                </p>
              </div>
            ) : (
              pendingPortConvoys.map((convoy) => renderMobileConvoyCard(convoy))
            )}
          </div>

          {/* Desktop Pending Port Convoys Table (hidden md:block) */}
          <div className="hidden md:block overflow-x-auto border border-outline rounded-lg">
            <table className="w-full text-right border-collapse">
              <thead>{tableHeaderRow}</thead>
              <tbody className="divide-y divide-outline font-body text-body-md">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-light-on-surface-variant">
                      <span className="material-symbols-outlined text-4xl animate-spin text-primary block mb-2">
                        progress_activity
                      </span>
                      <span>جارٍ تحميل البوصلات...</span>
                    </td>
                  </tr>
                ) : convoys.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-light-on-surface-variant">
                      <span className="material-symbols-outlined text-5xl block mb-2 text-outline">
                        inventory_2
                      </span>
                      <p className="font-headline text-headline-sm font-bold text-charcoal mb-1">
                        لا توجد بوصلات شحن مسجلة حالياً
                      </p>
                      <p className="text-body-sm text-light-on-surface-variant mb-4">
                        تم تنظيف البيانات الوهمية بالكامل. اضغط على الزر أدناه لبدء تسيير أول قافلة وحفظها في قاعدة البيانات.
                      </p>
                      <Link
                        href="/convoys/new"
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-on-primary rounded-DEFAULT font-label text-label-md font-bold hover:bg-opacity-95 shadow-xs transition"
                      >
                        <span className="material-symbols-outlined text-lg">add_circle</span>
                        <span>إنشاء أول بوصلة</span>
                      </Link>
                    </td>
                  </tr>
                ) : pendingPortConvoys.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center bg-emerald-50/40 text-charcoal">
                      <span className="material-symbols-outlined text-3xl text-emerald-600 block mb-1">
                        task_alt
                      </span>
                      <p className="font-headline text-body-md font-bold">
                        جميع البوصلات الحالية دخلت المنفذ ✓
                      </p>
                      <p className="text-body-sm text-light-on-surface-variant mt-0.5">
                        اضغط على زر العرض أدناه لمتابعة البوصلات التي دخلت المنفذ.
                      </p>
                    </td>
                  </tr>
                ) : (
                  pendingPortConvoys.map((convoy, idx) => renderDesktopConvoyRow(convoy, idx))
                )}
              </tbody>
            </table>
          </div>

          {/* Collapsible Section for Convoys Marked "دخلت المنفذ" */}
          {enteredPortConvoys.length > 0 && (
            <div className="mt-5 pt-4 border-t border-light-gray">
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowEnteredConvoys(!showEnteredConvoys)}
                  aria-expanded={showEnteredConvoys}
                  className="px-5 py-2.5 border-2 border-emerald-300 rounded-DEFAULT bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-900 font-label text-label-md font-bold transition flex flex-wrap items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                >
                  <span className="material-symbols-outlined text-xl text-emerald-600">
                    {showEnteredConvoys ? 'expand_less' : 'check_circle'}
                  </span>
                  <span>
                    {showEnteredConvoys
                      ? `إخفاء البوصلات التي دخلت المنفذ (${enteredPortConvoys.length})`
                      : `عرض المزيد: البوصلات التي دخلت المنفذ (${enteredPortConvoys.length})`}
                  </span>
                  {enteredPendingUnloadingCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-xs bg-white text-emerald-700 border border-emerald-200 font-bold">
                      {enteredPendingUnloadingCount} بانتظار التعتيق
                    </span>
                  )}
                </button>
              </div>

              {showEnteredConvoys && (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between text-xs sm:text-body-sm text-emerald-900 bg-emerald-50/60 border border-emerald-200 rounded-lg px-3.5 py-2">
                    <span className="font-bold flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-base text-emerald-600">verified</span>
                      <span>بوصلات دخلت المنفذ (مرتبة تصاعدياً حسب رقم البكاشه)</span>
                    </span>
                    <span className="tabular-nums font-bold">{enteredPortConvoys.length} بوصلة</span>
                  </div>

                  {/* Mobile Entered Port Cards (md:hidden) */}
                  <div className="md:hidden space-y-3.5">
                    {enteredPortConvoys.map((convoy) => renderMobileConvoyCard(convoy))}
                  </div>

                  {/* Desktop Entered Port Table (hidden md:block) */}
                  <div className="hidden md:block overflow-x-auto border border-emerald-300 rounded-lg">
                    <table className="w-full text-right border-collapse">
                      <thead>{tableHeaderRow}</thead>
                      <tbody className="divide-y divide-outline font-body text-body-md">
                        {enteredPortConvoys.map((convoy, idx) => renderDesktopConvoyRow(convoy, idx))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

      </main>

      {/* Edit Convoy Modal */}
      <EditConvoyModal
        convoy={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={handleConvoySaved}
      />

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-light-surface border border-outline rounded-xl p-6 max-w-md w-full shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 mb-4 text-primary">
              <span className="w-10 h-10 rounded-full bg-pale-red flex items-center justify-center">
                <span className="material-symbols-outlined text-2xl">warning</span>
              </span>
              <div>
                <h3 className="font-headline text-headline-sm font-bold text-charcoal">
                  تأكيد حذف القافلة
                </h3>
                <p className="text-body-sm text-light-on-surface-variant">إجراء إداري دائم لا يمكن التراجع عنه</p>
              </div>
            </div>

            <div className="bg-light-surface-variant p-3.5 rounded-DEFAULT text-body-md text-charcoal mb-6 space-y-1 border border-outline">
              <p><strong>اسم البضاعة:</strong> {deleteTarget.cargo_name}</p>
              <p><strong>مكان التحميل:</strong> {deleteTarget.location_id === 'rafah' ? 'ميناء رفح' : 'ميناء العوجة'}</p>
              <p><strong>رقم البوصلة:</strong> {deleteTarget.convoy_number}</p>
            </div>

            <p className="text-body-sm text-light-on-surface-variant mb-6">
              سيتم حذف هذه القافلة وسجل شاحناتها وحساباتها ومستنداتها نهائياً من قاعدة البيانات.
            </p>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-3 border-t border-light-gray">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className="w-full sm:w-auto px-5 py-2.5 border border-outline rounded-DEFAULT text-charcoal hover:bg-light-surface-variant font-label text-label-md transition cursor-pointer min-h-[44px] flex items-center justify-center"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="w-full sm:w-auto px-5 py-2.5 bg-primary hover:bg-opacity-95 text-on-primary rounded-DEFAULT font-label text-label-md font-bold shadow-xs transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 min-h-[44px]"
              >
                <span className="material-symbols-outlined text-lg">delete</span>
                <span>{isDeleting ? 'جارٍ الحذف...' : 'تأكيد الحذف نهائياً'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </>
  );
}
