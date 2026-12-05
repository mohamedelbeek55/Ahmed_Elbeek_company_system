import { supabase } from './supabase/client';
import type { Database, ConvoyWithDetails, LoadingLocationId, ConvoyStatus } from '@/types/database.types';
import { calculateConvoyFinances } from './calculations';

// Zero fake/mock convoys - Starts empty as requested by owner
const INITIAL_CONVOYS: ConvoyWithDetails[] = [];

const INITIAL_SETTINGS: Database['public']['Tables']['company_settings']['Row'] = {
  id: 'primary',
  company_name: 'شركة أحمد البيك للاستيراد والتصدير',
  trade_name_en: 'Ahmed Elbeek Import & Export',
  owner_name: 'أحمد البيك',
  owner_title: 'صاحب الشركة / المدير العام',
  phone: '01093313193',
  email: 'elbeekb2b@gmail.com',
  address: 'مدينة العريش، شمال سيناء، جمهورية مصر العربية',
  commercial_registration: '104829',
  tax_id: '692-410-883',
  default_daily_rate: 500.0,
  default_freight_rate: 8500.0,
  updated_at: new Date().toISOString(),
};

// Storage Key for real user-created convoys only
const LOCAL_STORAGE_CONVOYS = 'ahmed_elbeek_real_convoys_v3';
const LOCAL_STORAGE_SETTINGS = 'ahmed_elbeek_settings_v2';

function cleanLegacyMocks(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('ahmed_elbeek_convoys_v2');
    localStorage.removeItem('ahmed_elbeek_convoys');
  } catch {}
}

function getLocalConvoys(): ConvoyWithDetails[] {
  if (typeof window === 'undefined') return INITIAL_CONVOYS;
  cleanLegacyMocks();
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_CONVOYS);
    if (!raw) {
      return INITIAL_CONVOYS;
    }
    const parsed: ConvoyWithDetails[] = JSON.parse(raw);
    // Filter out any mock IDs just in case
    return parsed.filter((c) => !c.id.startsWith('convoy-1') && !c.id.startsWith('convoy-2') && !c.id.startsWith('convoy-3') && !c.id.startsWith('convoy-4'));
  } catch {
    return INITIAL_CONVOYS;
  }
}

function setLocalConvoys(convoys: ConvoyWithDetails[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Only store user created convoys
    const realConvoys = convoys.filter((c) => !c.id.startsWith('convoy-1') && !c.id.startsWith('convoy-2') && !c.id.startsWith('convoy-3') && !c.id.startsWith('convoy-4'));
    localStorage.setItem(LOCAL_STORAGE_CONVOYS, JSON.stringify(realConvoys));
  } catch (e) {
    console.error('LocalStorage write failed:', e);
  }
}

function getLocalSettings(): Database['public']['Tables']['company_settings']['Row'] {
  if (typeof window === 'undefined') return INITIAL_SETTINGS;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_SETTINGS);
    if (!raw) {
      localStorage.setItem(LOCAL_STORAGE_SETTINGS, JSON.stringify(INITIAL_SETTINGS));
      return INITIAL_SETTINGS;
    }
    return JSON.parse(raw);
  } catch {
    return INITIAL_SETTINGS;
  }
}

function setLocalSettings(settings: Database['public']['Tables']['company_settings']['Row']): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_SETTINGS, JSON.stringify(settings));
  } catch (e) {
    console.error('LocalStorage write failed:', e);
  }
}

function defaultRouteText(locationId: LoadingLocationId): string {
  return `${locationId === 'rafah' ? 'ميناء رفح' : 'ميناء العوجة'} ⟵ ميناء الإسكندرية البحري`;
}

export interface ConvoyMetaFields {
  bakasha_number: string | null;
  convoy_date: string | null;
  entered_port: boolean;
}

export interface UpdateConvoyInput {
  cargo_name?: string;
  bakasha_number?: string | null;
  location_id?: LoadingLocationId;
  truck_count?: number;
  loading_date?: string;
  convoy_date?: string | null;
  completion_date?: string | null;
  entered_port?: boolean;
  route_notes?: string | null;
}

/**
 * Unpacks convoy metadata (bakasha_number, convoy_date, entered_port)
 * from either dedicated database columns or JSON fallback stored in route_notes.
 * Always leaves `route_notes` as clean human-readable route text.
 */
export function parseConvoyMeta<T extends Record<string, any>>(raw: T): T & ConvoyMetaFields {
  if (!raw) return raw;
  let cleanRoute: string | null = typeof raw.route_notes === 'string' ? raw.route_notes : null;
  let fallbackMeta: Partial<ConvoyMetaFields> | null = null;

  if (cleanRoute && cleanRoute.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(cleanRoute);
      if (parsed && typeof parsed === 'object' && ('bakasha_number' in parsed || 'convoy_date' in parsed || 'entered_port' in parsed || 'route' in parsed)) {
        cleanRoute = typeof parsed.route === 'string' ? parsed.route : null;
        fallbackMeta = {
          bakasha_number: parsed.bakasha_number ?? null,
          convoy_date: parsed.convoy_date ?? null,
          entered_port: Boolean(parsed.entered_port),
        };
      }
    } catch {
      // Plain text route_notes
    }
  }

  const hasNativeBakasha = raw.bakasha_number !== undefined && raw.bakasha_number !== null && raw.bakasha_number !== '';
  const hasNativeDate = raw.convoy_date !== undefined && raw.convoy_date !== null && raw.convoy_date !== '';
  const bakasha_number = hasNativeBakasha
    ? String(raw.bakasha_number)
    : (fallbackMeta?.bakasha_number ?? (raw.bakasha_number ?? null));
  const convoy_date = hasNativeDate
    ? String(raw.convoy_date)
    : (fallbackMeta?.convoy_date ?? (raw.convoy_date ?? null));
  const entered_port = raw.entered_port === true || fallbackMeta?.entered_port === true;

  return {
    ...raw,
    route_notes: cleanRoute,
    bakasha_number,
    convoy_date,
    entered_port,
  };
}

/**
 * Serializes metadata inside route_notes as JSON when remote DB schema
 * has not yet applied the bakasha_number / convoy_date / entered_port columns.
 */
export function serializeConvoyRouteNotes(routeText: string | null | undefined, meta: ConvoyMetaFields): string {
  return JSON.stringify({
    route: routeText || '',
    bakasha_number: meta.bakasha_number || null,
    convoy_date: meta.convoy_date || null,
    entered_port: Boolean(meta.entered_port),
  });
}

/**
 * Persists convoy create/update to Supabase with native columns first,
 * falling back seamlessly to JSON metadata inside route_notes if remote
 * columns are not yet migrated.
 */
async function persistConvoyToSupabase(
  action: 'insert' | 'update',
  convoyId: string,
  corePayload: Record<string, any>,
  meta: ConvoyMetaFields
): Promise<{ data: any; error: any }> {
  const nativePayload = {
    ...corePayload,
    bakasha_number: meta.bakasha_number || null,
    convoy_date: meta.convoy_date || null,
    entered_port: Boolean(meta.entered_port),
  };

  if (action === 'insert') {
    const res = await (supabase as any).from('convoys').insert(nativePayload).select().single();
    if (!res.error) return res;
    const fallbackPayload = {
      ...corePayload,
      route_notes: serializeConvoyRouteNotes(corePayload.route_notes, meta),
    };
    return (supabase as any).from('convoys').insert(fallbackPayload).select().single();
  }

  const res = await (supabase as any).from('convoys').update(nativePayload).eq('id', convoyId).select().single();
  if (!res.error) return res;
  const fallbackPayload = {
    ...corePayload,
    route_notes: serializeConvoyRouteNotes(corePayload.route_notes, meta),
  };
  return (supabase as any).from('convoys').update(fallbackPayload).eq('id', convoyId).select().single();
}

function normalizeDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/**
 * Compares two bakasha numbers ascending (smallest number first, e.g. 2491414 before 2491544).
 * Empty / unset bakasha numbers always sort after populated ones.
 */
export function compareBakashaValue(aVal?: string | null, bVal?: string | null): number {
  const aClean = normalizeDigits((aVal || '').trim());
  const bClean = normalizeDigits((bVal || '').trim());

  const aHas = aClean.length > 0;
  const bHas = bClean.length > 0;

  if (!aHas && !bHas) return 0;
  if (aHas && !bHas) return -1;
  if (!aHas && bHas) return 1;

  const aDigitsMatch = aClean.match(/\d+/g);
  const bDigitsMatch = bClean.match(/\d+/g);
  const aDigits = aDigitsMatch ? aDigitsMatch.join('').replace(/^0+(?=\d)/, '') : '';
  const bDigits = bDigitsMatch ? bDigitsMatch.join('').replace(/^0+(?=\d)/, '') : '';

  if (aDigits && bDigits) {
    if (aDigits.length !== bDigits.length) {
      return aDigits.length - bDigits.length;
    }
    if (aDigits !== bDigits) {
      return aDigits < bDigits ? -1 : 1;
    }
    return aClean.localeCompare(bClean, 'ar');
  }

  if (aDigits && !bDigits) return -1;
  if (!aDigits && bDigits) return 1;

  return aClean.localeCompare(bClean, 'ar', { numeric: true });
}

/**
 * Sorts convoys ascending by lowest bakasha_number first.
 * Optionally keeps active convoys ahead of completed/cancelled ones (for Dashboard view).
 * Tie-breaker: newest created_at first.
 */
export function sortConvoysByBakasha(
  items: ConvoyWithDetails[],
  options?: { activeFirst?: boolean }
): ConvoyWithDetails[] {
  const activeFirst = options?.activeFirst ?? false;
  return [...items].sort((a, b) => {
    if (activeFirst) {
      const aActive = a.status === 'active' ? 0 : 1;
      const bActive = b.status === 'active' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
    }

    const bakashaDiff = compareBakashaValue(a.bakasha_number, b.bakasha_number);
    if (bakashaDiff !== 0) return bakashaDiff;

    const aTime = new Date(a.created_at || 0).getTime();
    const bTime = new Date(b.created_at || 0).getTime();
    return bTime - aTime;
  });
}

/**
 * Robust parser for calculation metadata.
 * Unpacks custom_items and port_demurrage from JSON in additional_expenses_notes if needed.
 */
export function parseCalculationMeta(calc: any, truckCount?: number): any {
  if (!calc) return null;
  let customItems: any[] = Array.isArray(calc.custom_items) ? [...calc.custom_items] : [];
  let portDemurrage: number = Number(calc.port_demurrage ?? 0);

  if (calc.additional_expenses_notes && typeof calc.additional_expenses_notes === 'string') {
    try {
      const parsed = JSON.parse(calc.additional_expenses_notes);
      if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.custom_items) && customItems.length === 0) {
          customItems = parsed.custom_items;
        }
        if (parsed.port_demurrage !== undefined && !portDemurrage) {
          portDemurrage = Number(parsed.port_demurrage) || 0;
        }
      }
    } catch {
      // not JSON
    }
  }

  // Ensure grand_total always includes custom items (calculating per vehicle if set) and port demurrage
  const effectiveTrucks = Number(truckCount) || Number(calc.truck_count) || 1;
  const customSum = customItems.reduce((acc: number, it: any) => {
    const mode = it.calculation_mode || it.calculationMode || 'FIXED_TOTAL';
    const amt = Number(it?.amount) || 0;
    return acc + (mode === 'PER_VEHICLE' ? amt * effectiveTrucks : amt);
  }, 0);
  const baseSum =
    (Number(calc.total_freight) || 0) +
    (Number(calc.total_accommodation) || 0) +
    (Number(calc.customs_clearance) || 0) +
    portDemurrage;
  const grandTotal = Math.max(Number(calc.grand_total) || 0, baseSum + customSum);

  return {
    ...calc,
    custom_items: customItems,
    port_demurrage: portDemurrage,
    grand_total: grandTotal,
  };
}

export const ConvoyRepository = {
  /**
   * Get all convoys with filters (Real user-created data only)
   */
  async getConvoys(filters?: {
    locationId?: string;
    status?: string;
    search?: string;
  }): Promise<ConvoyWithDetails[]> {
    // 1. Try Supabase first
    try {
      let query = (supabase as any).from('convoys').select(`
        *,
        location:loading_locations(*),
        trucks:convoy_trucks(*),
        calculation:cost_calculations(*),
        documents:issued_documents(*)
      `);

      if (filters?.locationId && filters.locationId !== 'all') {
        query = query.eq('location_id', filters.locationId);
      }
      if (filters?.status && filters.status !== 'all') {
        query = query.eq('status', filters.status);
      }

      const { data, error } = await query.order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        const localMap = new Map(getLocalConvoys().map((item) => [item.id, parseConvoyMeta(item)]));
        const cleaned = (data as any[])
          .map((rawConvoy) => {
            const c = parseConvoyMeta(rawConvoy);
            const rawCalc = Array.isArray(c.calculation)
              ? c.calculation.length > 0
                ? c.calculation[0]
                : null
              : c.calculation;
            const localItem = localMap.get(c.id);
            const parsedRemote = parseCalculationMeta(rawCalc, c.truck_count);
            const parsedLocal = parseCalculationMeta(localItem?.calculation, c.truck_count);

            let resolvedCalc: any = null;
            if (parsedLocal && parsedRemote) {
              const localHasItems = (parsedLocal.custom_items?.length || 0) > 0;
              const remoteHasItems = (parsedRemote.custom_items?.length || 0) > 0;
              if (localHasItems && !remoteHasItems) {
                resolvedCalc = { ...parsedRemote, ...parsedLocal };
              } else {
                resolvedCalc = { ...parsedLocal, ...parsedRemote };
              }
            } else {
              resolvedCalc = parsedLocal || parsedRemote || null;
            }

            return {
              ...c,
              calculation: resolvedCalc,
              trucks: Array.isArray(c.trucks) ? c.trucks : [],
              documents: Array.isArray(c.documents) ? c.documents : [],
            };
          })
          .filter(
            (c) =>
              !c.id.startsWith('convoy-1') &&
              !c.id.startsWith('convoy-2') &&
              !c.id.startsWith('convoy-3') &&
              !c.id.startsWith('convoy-4')
          );

        const sortedAll = sortConvoysByBakasha(cleaned as ConvoyWithDetails[]);

        if (!filters?.search) {
          setLocalConvoys(sortedAll);
          return sortedAll;
        }

        const term = filters.search.trim().toLowerCase();
        return sortedAll.filter(
          (c) =>
            c.cargo_name.toLowerCase().includes(term) ||
            c.convoy_number.toLowerCase().includes(term) ||
            c.bakasha_number?.toLowerCase().includes(term) ||
            c.route_notes?.toLowerCase().includes(term)
        );
      }
    } catch {
      // Fall through to local store
    }

    // 2. Local fallback for real convoys
    let items = getLocalConvoys().map((c) => parseConvoyMeta(c));

    if (filters?.locationId && filters.locationId !== 'all') {
      items = items.filter((c) => c.location_id === filters.locationId);
    }
    if (filters?.status && filters.status !== 'all') {
      items = items.filter((c) => c.status === filters.status);
    }
    if (filters?.search) {
      const term = filters.search.trim().toLowerCase();
      items = items.filter(
        (c) =>
          c.cargo_name.toLowerCase().includes(term) ||
          c.convoy_number.toLowerCase().includes(term) ||
          c.bakasha_number?.toLowerCase().includes(term) ||
          c.route_notes?.toLowerCase().includes(term)
      );
    }

    return sortConvoysByBakasha(items);
  },

  /**
   * Get single convoy by ID
   */
  async getConvoyById(id: string): Promise<ConvoyWithDetails | null> {
    try {
      const { data, error } = await (supabase as any)
        .from('convoys')
        .select(`
          *,
          location:loading_locations(*),
          trucks:convoy_trucks(*),
          calculation:cost_calculations(*),
          documents:issued_documents(*)
        `)
        .eq('id', id)
        .single();

      if (!error && data) {
        const parsedConvoy = parseConvoyMeta(data);
        const rawCalc = Array.isArray(parsedConvoy.calculation)
          ? parsedConvoy.calculation.length > 0
            ? parsedConvoy.calculation[0]
            : null
          : parsedConvoy.calculation;

        const localList = getLocalConvoys();
        const localIdx = localList.findIndex((c) => c.id === id);
        const localItem = localIdx !== -1 ? parseConvoyMeta(localList[localIdx]) : undefined;

        const parsedRemote = parseCalculationMeta(rawCalc, parsedConvoy.truck_count);
        const parsedLocal = parseCalculationMeta(localItem?.calculation, parsedConvoy.truck_count);

        // Never let an older remote calculation wipe out custom items from local state!
        let resolvedCalc: any = null;
        if (parsedLocal && parsedRemote) {
          const localHasItems = (parsedLocal.custom_items?.length || 0) > 0;
          const remoteHasItems = (parsedRemote.custom_items?.length || 0) > 0;

          if (localHasItems && !remoteHasItems) {
            resolvedCalc = {
              ...parsedRemote,
              ...parsedLocal,
              custom_items: parsedLocal.custom_items,
              port_demurrage: parsedLocal.port_demurrage ?? parsedRemote.port_demurrage ?? 0,
              grand_total: parsedLocal.grand_total || parsedRemote.grand_total,
            };
          } else {
            resolvedCalc = {
              ...parsedLocal,
              ...parsedRemote,
              custom_items: remoteHasItems ? parsedRemote.custom_items : (parsedLocal.custom_items || []),
              port_demurrage: parsedRemote.port_demurrage ?? parsedLocal.port_demurrage ?? 0,
              grand_total: parsedRemote.grand_total || parsedLocal.grand_total,
            };
          }
        } else {
          resolvedCalc = parsedLocal || parsedRemote || null;
        }

        const normalized: ConvoyWithDetails = {
          ...parsedConvoy,
          calculation: resolvedCalc,
          trucks: Array.isArray(parsedConvoy.trucks) && parsedConvoy.trucks.length > 0 ? parsedConvoy.trucks : (localItem?.trucks || []),
          documents: Array.isArray(parsedConvoy.documents) ? parsedConvoy.documents : (localItem?.documents || []),
        };

        if (localIdx !== -1) {
          localList[localIdx] = normalized;
          setLocalConvoys(localList);
        } else {
          localList.unshift(normalized);
          setLocalConvoys(localList);
        }

        return normalized;
      }
    } catch {
      // Fallback
    }

    const items = getLocalConvoys();
    const found = items.find((c) => c.id === id);
    return found ? parseConvoyMeta(found) : null;
  },

  /**
   * Create new convoy (Stored in Supabase database & local cache)
   */
  async createConvoy(input: {
    cargo_name: string;
    bakasha_number?: string | null;
    location_id: LoadingLocationId;
    truck_count: number;
    loading_date: string;
    convoy_date?: string | null;
    entered_port?: boolean;
    route_notes?: string;
  }): Promise<ConvoyWithDetails> {
    const convoyId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `c-${Date.now()}`;
    const convoy_number = `ELB-${new Date().getFullYear()}-${input.location_id === 'rafah' ? 'RF' : 'AW'}-${Math.floor(100 + Math.random() * 900)}`;
    const cleanRoute = input.route_notes || defaultRouteText(input.location_id);
    const meta: ConvoyMetaFields = {
      bakasha_number: input.bakasha_number?.trim() || null,
      convoy_date: input.convoy_date?.trim() || null,
      entered_port: Boolean(input.entered_port),
    };

    const newConvoy: ConvoyWithDetails = {
      id: convoyId,
      convoy_number,
      cargo_name: input.cargo_name.trim(),
      bakasha_number: meta.bakasha_number,
      location_id: input.location_id,
      truck_count: Number(input.truck_count),
      loading_date: input.loading_date,
      convoy_date: meta.convoy_date,
      completion_date: null,
      entered_port: meta.entered_port,
      route_notes: cleanRoute,
      status: 'active',
      created_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      location: {
        id: input.location_id,
        name_ar: input.location_id === 'rafah' ? 'ميناء رفح' : 'ميناء العوجة',
        name_en: input.location_id === 'rafah' ? 'Rafah Port' : 'Al-Awja Port',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      trucks: [],
      calculation: null,
      documents: [],
    };

    // Auto generate placeholder trucks for coordination
    for (let i = 1; i <= newConvoy.truck_count; i++) {
      newConvoy.trucks?.push({
        id: `truck-${convoyId}-${i}`,
        convoy_id: convoyId,
        sequence_number: i,
        political_destination: input.location_id === 'rafah' ? 'ميناء رفح' : 'ميناء العوجة',
        driver_name: '',
        national_id: '',
        truck_plate: '',
        trailer_plate: '',
        notes: '',
        created_at: new Date().toISOString(),
      });
    }

    // Insert into Supabase table (with automatic route_notes JSON fallback if DB columns not yet migrated)
    try {
      const { data, error } = await persistConvoyToSupabase(
        'insert',
        newConvoy.id,
        {
          id: newConvoy.id,
          convoy_number: newConvoy.convoy_number,
          cargo_name: newConvoy.cargo_name,
          location_id: newConvoy.location_id,
          truck_count: newConvoy.truck_count,
          loading_date: newConvoy.loading_date,
          route_notes: cleanRoute,
          status: 'active',
        },
        meta
      );

      if (!error && data) {
        newConvoy.id = data.id;
      }
    } catch (e) {
      console.warn('Supabase insert note:', e);
    }

    // Insert truck rows into Supabase
    if (newConvoy.trucks && newConvoy.trucks.length > 0) {
      try {
        await (supabase as any).from('convoy_trucks').insert(newConvoy.trucks as any);
      } catch (e) {
        console.warn('Supabase trucks insert note:', e);
      }
    }

    const list = getLocalConvoys();
    list.unshift(newConvoy);
    setLocalConvoys(list);

    return newConvoy;
  },

  /**
   * Update an existing convoy's metadata (name, bakasha_number, location, truck_count, dates, entered_port)
   */
  async updateConvoy(convoyId: string, input: UpdateConvoyInput): Promise<ConvoyWithDetails | null> {
    let list = getLocalConvoys();
    let idx = list.findIndex((c) => c.id === convoyId);
    if (idx === -1) {
      await this.getConvoyById(convoyId);
      list = getLocalConvoys();
      idx = list.findIndex((c) => c.id === convoyId);
    }
    if (idx === -1) return null;

    const existing = parseConvoyMeta(list[idx]);
    const nextLocationId: LoadingLocationId = input.location_id ?? existing.location_id;
    const nextTruckCount =
      input.truck_count !== undefined
        ? Math.max(1, Math.round(Number(input.truck_count) || 1))
        : existing.truck_count;

    const meta: ConvoyMetaFields = {
      bakasha_number:
        input.bakasha_number !== undefined
          ? input.bakasha_number?.trim() || null
          : existing.bakasha_number ?? null,
      convoy_date:
        input.convoy_date !== undefined
          ? input.convoy_date?.trim() || null
          : existing.convoy_date ?? null,
      entered_port:
        input.entered_port !== undefined ? Boolean(input.entered_port) : Boolean(existing.entered_port),
    };

    let nextRouteNotes = input.route_notes !== undefined ? input.route_notes : existing.route_notes;
    if (
      nextLocationId !== existing.location_id &&
      (!nextRouteNotes ||
        nextRouteNotes === defaultRouteText('rafah') ||
        nextRouteNotes === defaultRouteText('al_awja'))
    ) {
      nextRouteNotes = defaultRouteText(nextLocationId);
    }
    const cleanRoute = nextRouteNotes || defaultRouteText(nextLocationId);

    const nextPortLabel = nextLocationId === 'rafah' ? 'ميناء رفح' : 'ميناء العوجة';
    const currentTrucks = Array.isArray(existing.trucks) ? [...existing.trucks] : [];

    // Safely adjust placeholder trucks only when count grows or empty trailing rows shrink
    const updatedTrucks = currentTrucks.map((t) => ({
      ...t,
      political_destination:
        nextLocationId !== existing.location_id &&
        (!t.political_destination || t.political_destination === 'ميناء رفح' || t.political_destination === 'ميناء العوجة')
          ? nextPortLabel
          : t.political_destination,
    }));

    if (nextTruckCount > updatedTrucks.length) {
      for (let seq = updatedTrucks.length + 1; seq <= nextTruckCount; seq++) {
        updatedTrucks.push({
          id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `truck-${convoyId}-${seq}`,
          convoy_id: convoyId,
          sequence_number: seq,
          political_destination: nextPortLabel,
          driver_name: '',
          national_id: '',
          truck_plate: '',
          trailer_plate: '',
          notes: '',
          created_at: new Date().toISOString(),
        });
      }
    } else if (nextTruckCount < updatedTrucks.length) {
      while (updatedTrucks.length > nextTruckCount) {
        const tail = updatedTrucks[updatedTrucks.length - 1];
        const isEmpty = !tail.driver_name && !tail.national_id && !tail.truck_plate && !tail.trailer_plate;
        if (!isEmpty) break;
        updatedTrucks.pop();
      }
    }

    const updated: ConvoyWithDetails = {
      ...existing,
      cargo_name: input.cargo_name !== undefined ? input.cargo_name.trim() : existing.cargo_name,
      bakasha_number: meta.bakasha_number,
      location_id: nextLocationId,
      truck_count: nextTruckCount,
      loading_date: input.loading_date ?? existing.loading_date,
      convoy_date: meta.convoy_date,
      completion_date:
        input.completion_date !== undefined
          ? input.completion_date?.trim() || null
          : existing.completion_date,
      entered_port: meta.entered_port,
      route_notes: cleanRoute,
      updated_at: new Date().toISOString(),
      location: {
        id: nextLocationId,
        name_ar: nextPortLabel,
        name_en: nextLocationId === 'rafah' ? 'Rafah Port' : 'Al-Awja Port',
        is_active: true,
        created_at: existing.location?.created_at || new Date().toISOString(),
      },
      trucks: updatedTrucks,
    };

    list[idx] = updated;
    setLocalConvoys(list);

    try {
      await persistConvoyToSupabase(
        'update',
        convoyId,
        {
          cargo_name: updated.cargo_name,
          location_id: updated.location_id,
          truck_count: updated.truck_count,
          loading_date: updated.loading_date,
          completion_date: updated.completion_date,
          route_notes: cleanRoute,
          updated_at: updated.updated_at,
        },
        meta
      );

      if (nextTruckCount > currentTrucks.length) {
        const addedRows = updatedTrucks.slice(currentTrucks.length);
        if (addedRows.length > 0) {
          await (supabase as any).from('convoy_trucks').insert(addedRows as any);
        }
      } else if (updatedTrucks.length < currentTrucks.length) {
        await (supabase as any)
          .from('convoy_trucks')
          .delete()
          .eq('convoy_id', convoyId)
          .gt('sequence_number', updatedTrucks.length);
      }
    } catch (e) {
      console.warn('Supabase updateConvoy note:', e);
    }

    return updated;
  },

  /**
   * Toggle whether the convoy has entered the port (علامة صح المندوب)
   */
  async toggleEnteredPort(convoyId: string, enteredPort: boolean): Promise<ConvoyWithDetails | null> {
    return this.updateConvoy(convoyId, { entered_port: enteredPort });
  },

  /**
   * Delete convoy (Admin privilege) - Deletes from Supabase and cache
   */
  async deleteConvoy(convoyId: string): Promise<boolean> {
    // 1. Delete from Supabase
    try {
      await (supabase as any).from('convoys').delete().eq('id', convoyId);
      await (supabase as any).from('convoy_trucks').delete().eq('convoy_id', convoyId);
      await (supabase as any).from('cost_calculations').delete().eq('convoy_id', convoyId);
      await (supabase as any).from('issued_documents').delete().eq('convoy_id', convoyId);
    } catch (e) {
      console.warn('Supabase delete error note:', e);
    }

    // 2. Delete from local cache
    const list = getLocalConvoys();
    const updated = list.filter((c) => c.id !== convoyId);
    setLocalConvoys(updated);

    return true;
  },

  /**
   * Complete convoy (تعتيق)
   */
  async completeConvoy(convoyId: string, completionDate: string): Promise<ConvoyWithDetails | null> {
    const list = getLocalConvoys();
    const idx = list.findIndex((c) => c.id === convoyId);
    if (idx === -1) return null;

    list[idx].status = 'completed';
    list[idx].completion_date = completionDate;
    list[idx].updated_at = new Date().toISOString();

    // Auto compute prefilled calculation if not present
    if (!list[idx].calculation) {
      const fin = calculateConvoyFinances({
        truckCount: list[idx].truck_count,
        loadingDate: list[idx].loading_date,
        completionDate: completionDate,
        dailyAccommodationRate: 500,
        freightRatePerTruck: 8500,
        customsClearance: 14500,
        additionalExpenses: 0,
      });

      list[idx].calculation = {
        id: `calc-${Date.now()}`,
        convoy_id: convoyId,
        loading_date: list[idx].loading_date,
        completion_date: completionDate,
        accommodation_nights: fin.accommodationNights,
        daily_accommodation_rate: 500,
        total_accommodation: fin.totalAccommodation,
        freight_rate_per_truck: 8500,
        total_freight: fin.totalFreight,
        customs_clearance: fin.customsClearance,
        port_demurrage: 0,
        additional_expenses: 0,
        additional_expenses_notes: null,
        custom_items: [],
        grand_total: fin.grandTotal,
        average_cost_per_truck: fin.averageCostPerTruck,
        currency: 'EGP',
        calculated_by: null,
        calculated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }

    try {
      await (supabase as any).from('convoys').update({
        status: 'completed',
        completion_date: completionDate,
        updated_at: new Date().toISOString(),
      }).eq('id', convoyId);
    } catch {
      // Local fallback
    }

    setLocalConvoys(list);
    return list[idx];
  },

  /**
   * Save or update Cost Calculation
   */
  async saveCalculation(data: Database['public']['Tables']['cost_calculations']['Insert']): Promise<Database['public']['Tables']['cost_calculations']['Row']> {
    const list = getLocalConvoys();
    const idx = list.findIndex((c) => c.id === data.convoy_id);

    // Generate valid UUID if missing or invalid
    const isUUID = data.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.id);
    const validId = isUUID
      ? data.id
      : (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : undefined);

    const customItems = Array.isArray(data.custom_items) ? data.custom_items : [];
    const portDemurrage = Number(data.port_demurrage ?? 0);

    const metaString = JSON.stringify({
      custom_items: customItems,
      port_demurrage: portDemurrage,
      saved_at: new Date().toISOString(),
    });

    const record: Database['public']['Tables']['cost_calculations']['Row'] = {
      id: validId || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `calc-${Date.now()}`),
      convoy_id: data.convoy_id,
      loading_date: data.loading_date,
      completion_date: data.completion_date,
      accommodation_nights: Number(data.accommodation_nights),
      daily_accommodation_rate: Number(data.daily_accommodation_rate),
      total_accommodation: Number(data.total_accommodation),
      freight_rate_per_truck: Number(data.freight_rate_per_truck),
      total_freight: Number(data.total_freight),
      customs_clearance: Number(data.customs_clearance ?? 0),
      port_demurrage: portDemurrage,
      additional_expenses: Number(data.additional_expenses ?? 0),
      additional_expenses_notes: metaString,
      custom_items: customItems,
      grand_total: Number(data.grand_total),
      average_cost_per_truck: Number(data.average_cost_per_truck),
      currency: data.currency || 'EGP',
      calculated_by: data.calculated_by || null,
      calculated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (idx !== -1) {
      list[idx].calculation = record;
      list[idx].status = 'completed';
      list[idx].completion_date = data.completion_date;
      list[idx].loading_date = data.loading_date;
      setLocalConvoys(list);
    } else {
      list.unshift({
        id: data.convoy_id,
        convoy_number: 'ELB-TEMP',
        cargo_name: 'بضاعة',
        location_id: 'rafah',
        truck_count: 1,
        loading_date: data.loading_date,
        completion_date: data.completion_date,
        status: 'completed',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        calculation: record,
      } as any);
      setLocalConvoys(list);
    }

    try {
      const fullPayload: any = {
        convoy_id: data.convoy_id,
        loading_date: data.loading_date,
        completion_date: data.completion_date,
        accommodation_nights: Number(data.accommodation_nights),
        daily_accommodation_rate: Number(data.daily_accommodation_rate),
        total_accommodation: Number(data.total_accommodation),
        freight_rate_per_truck: Number(data.freight_rate_per_truck),
        total_freight: Number(data.total_freight),
        customs_clearance: Number(data.customs_clearance ?? 0),
        port_demurrage: portDemurrage,
        additional_expenses: Number(data.additional_expenses ?? 0),
        additional_expenses_notes: metaString,
        custom_items: customItems,
        grand_total: Number(data.grand_total),
        average_cost_per_truck: Number(data.average_cost_per_truck),
        currency: data.currency || 'EGP',
        updated_at: new Date().toISOString(),
      };
      if (validId) fullPayload.id = validId;

      const { error: upsertErr } = await (supabase as any)
        .from('cost_calculations')
        .upsert(fullPayload, { onConflict: 'convoy_id' });

      if (upsertErr) {
        // Fallback: If custom_items or port_demurrage column does not exist yet on remote table,
        // retry with core standard columns; metaString preserves custom_items in additional_expenses_notes.
        const safePayload: any = {
          convoy_id: data.convoy_id,
          loading_date: data.loading_date,
          completion_date: data.completion_date,
          accommodation_nights: Number(data.accommodation_nights),
          daily_accommodation_rate: Number(data.daily_accommodation_rate),
          total_accommodation: Number(data.total_accommodation),
          freight_rate_per_truck: Number(data.freight_rate_per_truck),
          total_freight: Number(data.total_freight),
          customs_clearance: Number(data.customs_clearance ?? 0),
          additional_expenses: Number(data.additional_expenses ?? 0),
          additional_expenses_notes: metaString,
          grand_total: Number(data.grand_total),
          average_cost_per_truck: Number(data.average_cost_per_truck),
          currency: data.currency || 'EGP',
          updated_at: new Date().toISOString(),
        };
        if (validId) safePayload.id = validId;

        await (supabase as any)
          .from('cost_calculations')
          .upsert(safePayload, { onConflict: 'convoy_id' });
      }

      await (supabase as any).from('convoys').update({
        status: 'completed',
        completion_date: data.completion_date,
        updated_at: new Date().toISOString(),
      }).eq('id', data.convoy_id);
    } catch (err) {
      console.warn('Supabase saveCalculation note:', err);
    }

    return record;
  },

  /**
   * Save Trucks Manifest
   */
  async saveTrucks(convoyId: string, trucks: Database['public']['Tables']['convoy_trucks']['Insert'][]): Promise<void> {
    const list = getLocalConvoys();
    const idx = list.findIndex((c) => c.id === convoyId);

    const formattedTrucks: Database['public']['Tables']['convoy_trucks']['Row'][] = trucks.map((t, i) => ({
      id: t.id || `truck-${convoyId}-${i + 1}`,
      convoy_id: convoyId,
      sequence_number: i + 1,
      political_destination: t.political_destination || '',
      driver_name: t.driver_name || '',
      national_id: t.national_id || '',
      truck_plate: t.truck_plate || '',
      trailer_plate: t.trailer_plate || '',
      notes: t.notes || '',
      created_at: new Date().toISOString(),
    }));

    if (idx !== -1) {
      list[idx].trucks = formattedTrucks;
      list[idx].truck_count = formattedTrucks.length;
      setLocalConvoys(list);
    }

    try {
      await (supabase as any).from('convoy_trucks').delete().eq('convoy_id', convoyId);
      await (supabase as any).from('convoy_trucks').insert(formattedTrucks as any);
    } catch {
      // Local fallback
    }
  },

  /**
   * Save Issued Document (Statement PDF)
   */
  async saveDocument(doc: Database['public']['Tables']['issued_documents']['Insert']): Promise<Database['public']['Tables']['issued_documents']['Row']> {
    const list = getLocalConvoys();
    const idx = list.findIndex((c) => c.id === doc.convoy_id);

    const record: Database['public']['Tables']['issued_documents']['Row'] = {
      id: doc.id || `doc-${Date.now()}`,
      convoy_id: doc.convoy_id,
      document_type: doc.document_type,
      document_number: doc.document_number,
      file_name: doc.file_name,
      storage_path: doc.storage_path || null,
      file_size_bytes: doc.file_size_bytes || 250000,
      mime_type: 'application/pdf',
      public_url: doc.public_url || null,
      metadata: doc.metadata || null,
      created_by: null,
      issued_at: new Date().toISOString(),
    };

    if (idx !== -1) {
      if (!list[idx].documents) list[idx].documents = [];
      list[idx].documents?.unshift(record);
      setLocalConvoys(list);
    }

    try {
      await (supabase as any).from('issued_documents').insert(record as any);
    } catch {
      // Local fallback
    }

    return record;
  },

  /**
   * Get all issued documents (Archive)
   */
  async getAllDocuments(): Promise<Array<Database['public']['Tables']['issued_documents']['Row'] & { convoy?: ConvoyWithDetails }>> {
    const convoys = await this.getConvoys();
    const docs: Array<Database['public']['Tables']['issued_documents']['Row'] & { convoy?: ConvoyWithDetails }> = [];

    for (const c of convoys) {
      if (c.documents && c.documents.length > 0) {
        for (const d of c.documents) {
          docs.push({
            ...d,
            convoy: c,
          });
        }
      }
    }

    return docs.sort((a, b) => new Date(b.issued_at).getTime() - new Date(a.issued_at).getTime());
  },

  /**
   * Settings
   */
  async getSettings(): Promise<Database['public']['Tables']['company_settings']['Row']> {
    try {
      const { data, error } = await (supabase as any).from('company_settings').select('*').eq('id', 'primary').single();
      if (!error && data) {
        return data as Database['public']['Tables']['company_settings']['Row'];
      }
    } catch {
      // Fallback
    }
    return getLocalSettings();
  },

  async updateSettings(settings: Partial<Database['public']['Tables']['company_settings']['Row']>): Promise<Database['public']['Tables']['company_settings']['Row']> {
    const current = getLocalSettings();
    const updated = {
      ...current,
      ...settings,
      updated_at: new Date().toISOString(),
    };
    setLocalSettings(updated);

    try {
      await (supabase as any).from('company_settings').upsert(updated as any);
    } catch {
      // Local fallback
    }

    return updated;
  },
};
