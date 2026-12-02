import { useState, useCallback, useEffect } from 'react';
import type {
  AccountingStore,
  AccountingOwner,
  AccountingHouse,
  AccountingBooking,
  AccountingExpense,
  AccountingPayout,
  InvoiceItem,
} from './types';
import {
  createAdminRow,
  deleteAdminRow,
  fetchAdminRows,
  restnestAdminEnabled,
  updateAdminRow,
} from '@/lib/restnest-admin';
import { toast } from 'sonner';

// Supabase import removed — now uses admin API exclusively
// import { supabase } from '@/lib/supabase';

// Accounting tables — these are now accessed exclusively through the
// admin API (/api/admin/accounting_*), which proxies to the Worker D1 bindings.

function mapExpense(e: any): AccountingExpense {
  return {
    id: e.id,
    houseId: e.house_id ?? '',
    houseName: e.house_name ?? '',
    description: e.description,
    date: e.date,
    amount: Number(e.amount),
    ownerId: e.owner_id ?? undefined,
    invoiceId: e.invoice_id ?? undefined,
  };
}

// Accounting tables page size
const ADMIN_PAGE_SIZE = 500;

// --- Table names for admin API ---
enum AccountingTables {
  OWNERS = 'accounting_owners',
  HOUSES = 'accounting_houses',
  BOOKINGS = 'accounting_bookings',
  EXPENSES = 'accounting_expenses',
  PAYOUTS = 'accounting_payouts',
  INVOICES = 'accounting_invoices',
}

/**
 * Fetch all rows from an accounting table via the admin API.
 * Paginates automatically until all rows are retrieved.
 */
async function fetchAllAccountingRows(table: AccountingTables): Promise<any[]> {
  const rows: any[] = [];
  for (let offset = 0; offset <= 100000; offset += ADMIN_PAGE_SIZE) {
    const page = await fetchAdminRows<AnyObject>(table, { limit: ADMIN_PAGE_SIZE, offset });
    rows.push(...page.rows);
    if (page.rows.length < ADMIN_PAGE_SIZE) break;
  }
  return rows;
}

/** Helper: fetch all accounting data via admin API. */
async function fetchAllAccountingData() {
  return Promise.all([
    fetchAllAccountingRows(AccountingTables.OWNERS),
    fetchAllAccountingRows(AccountingTables.HOUSES),
    fetchAllAccountingRows(AccountingTables.BOOKINGS),
    fetchAllAccountingRows(AccountingTables.EXPENSES),
    fetchAllAccountingRows(AccountingTables.PAYOUTS),
    fetchAllAccountingRows(AccountingTables.INVOICES),
  ]);
}

/** Simple object type for spread operations. */
type AnyObject = Record<string, any>;

export function useAccountingStore() {
  const [store, setStore] = useState<AccountingStore>({
    owners: [],
    houses: [],
    bookings: [],
    expenses: [],
    payouts: [],
    invoices: [],
  });
  const [isLoading, setIsLoading] = useState(true);

  const fetchStoreData = useCallback(async () => {
    setIsLoading(true);
    try {
      if (restnestAdminEnabled()) {
        // Admin mode: fetch via restnest-admin fetchAdminRows
        const [
          ownersData,
          housesData,
          bookingsData,
          expensesData,
          payoutsData,
          invoicesData,
        ] = await fetchAllAccountingData();

        const mappedOwners: AccountingOwner[] = (ownersData || []).map((o: AnyObject) => ({
          id: o.id,
          name: o.name,
          contact: o.contact,
        }));

        const mappedHouses: AccountingHouse[] = (housesData || []).map((h: AnyObject) => ({
          id: h.id,
          name: h.name,
          region: h.region,
          ownerId: h.owner_id,
        }));

        const mappedBookings: AccountingBooking[] = (bookingsData || []).map((b: AnyObject) => ({
          id: b.id,
          houseId: b.house_id,
          houseName: b.house_name,
          guest: b.guest,
          checkIn: b.check_in,
          checkOut: b.check_out,
          ownerNet: Number(b.owner_net),
        }));

        const mappedExpenses: AccountingExpense[] = (expensesData || []).map(mapExpense);

        const mappedPayouts: AccountingPayout[] = (payoutsData || []).map((p: AnyObject) => ({
          id: p.id,
          ownerId: p.owner_id,
          date: p.date,
          method: p.method,
          amount: Number(p.amount),
        }));

        const mappedInvoices: InvoiceItem[] = (invoicesData || []).map((i: AnyObject) => ({
          id: i.id,
          vendor: i.vendor,
          description: i.description,
          date: i.date,
          amount: Number(i.amount),
          type: i.type,
          ownerId: i.owner_id,
          ownerName: i.owner_name,
          houseId: i.house_id,
          houseName: i.house_name,
          houseNote: i.house_note,
          note: i.note,
          paymentMethod: i.payment_method ?? undefined,
          status: i.status,
          createdBy: i.created_by,
          fileUrl: i.file_url,
          fileName: i.file_name,
          googleDriveSync: i.google_drive_sync,
          googleDriveFileId: i.google_drive_file_id,
          googleDriveLink: i.google_drive_link,
          lastSyncedToDrive: i.last_synced_to_drive,
          groupId: i.group_id ?? undefined,
        });

        setStore({
          owners: mappedOwners,
          houses: mappedHouses,
          bookings: mappedBookings,
          expenses: mappedExpenses,
          payouts: mappedPayouts,
          invoices: mappedInvoices,
        });
      } else {
        // D1/Worker mode: fetch via admin API endpoints
        const [
          ownersData,
          housesData,
          bookingsData,
          expensesData,
          payoutsData,
          invoicesData,
        ] = await fetchAllAccountingData();

        // Map owners
        const mappedOwners: AccountingOwner[] = (ownersData || []).map((o: AnyObject) => ({
          id: o.id,
          name: o.name,
          contact: o.contact,
        }));

        // Map houses
        const mappedHouses: AccountingHouse[] = (housesData || []).map((h: AnyObject) => ({
          id: h.id,
          name: h.name,
          region: h.region,
          ownerId: h.owner_id,
        }));

        // Map bookings
        const mappedBookings: AccountingBooking[] = (bookingsData || []).map((b: AnyObject) => ({
          id: b.id,
          houseId: b.house_id,
          houseName: b.house_name,
          guest: b.guest,
          checkIn: b.check_in,
          checkOut: b.check_out,
          ownerNet: Number(b.owner_net),
        }));

        // Map expenses
        const mappedExpenses: AccountingExpense[] = (expensesData || []).map(mapExpense);

        // Map payouts
        const mappedPayouts: AccountingPayout[] = (payoutsData || []).map((p: AnyObject) => ({
          id: p.id,
          ownerId: p.owner_id,
          date: p.date,
          method: p.method,
          amount: Number(p.amount),
        }));

        // Map invoices
        const mappedInvoices: InvoiceItem[] = (invoicesData || []).map((i: AnyObject) => ({
          id: i.id,
          vendor: i.vendor,
          description: i.description,
          date: i.date,
          amount: Number(i.amount),
          type: i.type,
          ownerId: i.owner_id,
          ownerName: i.owner_name,
          houseId: i.house_id,
          houseName: i.house_name,
          houseNote: i.house_note,
          note: i.note,
          paymentMethod: i.payment_method ?? undefined,
          status: i.status,
          createdBy: i.created_by,
          fileUrl: i.file_url,
          fileName: i.file_name,
          googleDriveSync: i.google_drive_sync,
          googleDriveFileId: i.google_drive_file_id,
          googleDriveLink: i.google_drive_link,
          lastSyncedToDrive: i.last_synced_to_drive,
          groupId: i.group_id ?? undefined,
        });

        setStore({
          owners: mappedOwners,
          houses: mappedHouses,
          bookings: mappedBookings,
          expenses: mappedExpenses,
          payouts: mappedPayouts,
          invoices: mappedInvoices,
        });
      }
    } catch (error) {
      console.error('Error fetching accounting data:', error);
      toast.error('Failed to load accounting data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStoreData();
  }, [fetchStoreData]);

  // ---- Expense refresh — now via admin API instead of direct supabase ----

  const refreshExpenses = useCallback(async () => {
    if (restnestAdminEnabled()) {
      const rows = await fetchAllAccountingRows(AccountingTables.EXPENSES);
      setStore((s) => ({ ...s, expenses: (rows || []).map(mapExpense) }));
      return;
    }

    // D1/Worker mode: fetch via admin API
    try {
      const resp = await fetch('/api/admin/accounting/expenses', {
        credentials: 'include',
      });
      if (!resp.ok) throw new Error('Failed to refresh expenses');
      const data = await resp.json();
      setStore((s) => ({ ...s, expenses: (data || []).map(mapExpense) }));
    } catch (err: any) {
      console.error('Error refreshing expenses:', err);
      toast.error('Failed to refresh expenses');
    }
  }, []);

  // ---- Invoice operations — already use restnest-admin (no supabase changes needed) ----

  const addInvoice = useCallback(async (item: Omit<InvoiceItem, 'id'>) => {
    const dbItem = {
      vendor: item.vendor,
      description: item.description,
      date: item.date,
      amount: item.amount,
      type: item.type,
      owner_id: item.ownerId,
      owner_name: item.ownerName,
      house_id: item.houseId,
      house_name: item.houseName,
      house_note: item.houseNote,
      note: item.note,
      ...(import.meta.env.VITE_ENABLE_INVOICE_PAYMENT_METHOD === 'true' ? { payment_method: item.paymentMethod || null } : {}),
      status: item.status,
      created_by: item.createdBy,
      file_url: item.fileUrl,
      file_name: item.fileName,
      google_drive_sync: item.googleDriveSync,
      google_drive_file_id: item.googleDriveFileId,
      google_drive_link: item.googleDriveLink,
      ...(item.groupId ? { group_id: item.groupId } : {}),
    };

    const result = await createAdminRow<{ id: string }>('accounting_invoices', dbItem);
    const saved = item;
    setStore(s => ({ ...s, invoices: [{ ...saved, id: result.id }, ...s.invoices] }));
    if (item.type === 'owner') void refreshExpenses();
    return saved;
  }, [refreshExpenses]);

  const addInvoiceGroup = useCallback(async (items: Omit<InvoiceItem, 'id'>[]) => {
    if (items.length < 2 || !items.every((item) => item.groupId && item.groupId === items[0].groupId)) {
      throw new Error('Invoice group is invalid');
    }
    const inserted: { item: Omit<InvoiceItem, 'id'>; id: string }[] = [];
    for (const item of items) {
      const result = await createAdminRow<{ id: string }>('accounting_invoices', {
        vendor: item.vendor,
        description: item.description,
        date: item.date,
        amount: item.amount,
        type: item.type,
        owner_id: item.ownerId,
        owner_name: item.ownerName,
        house_id: item.houseId,
        house_name: item.houseName,
        house_note: item.note,
        ...(import.meta.env.VITE_ENABLE_INVOICE_PAYMENT_METHOD === 'true' ? { payment_method: item.paymentMethod || null } : {}),
        status: item.status,
        created_by: item.createdBy,
        file_url: item.fileUrl,
        file_name: item.fileName,
        google_drive_sync: item.googleDriveSync,
        google_drive_file_id: item.googleDriveFileId,
        google_drive_link: item.googleDriveLink,
        group_id: item.groupId ?? null,
      });
      inserted.push({ item, id: result.id });
    }
    setStore((state) => ({ ...state, invoices: [
      ...items.map((item, index) => ({ ...item, id: inserted[index].id })),
      ...state.invoices,
   ] }));
    if (items.some((item) => item.type === 'owner')) void refreshExpenses();
  }, [refreshExpenses]);

  const updateInvoice = useCallback(async (id: string, patch: Partial<InvoiceItem>) => {
    const dbPatch: Record<string, unknown> = {};
    if ('vendor' in patch) dbPatch.vendor = patch.vendor;
    if ('description' in patch) dbPatch.description = patch.description;
    if ('date' in patch) dbPatch.date = patch.date;
    if ('amount' in patch) dbPatch.amount = patch.amount;
    if ('type' in patch) dbPatch.type = patch.type;
    if ('ownerId' in patch) dbPatch.owner_id = patch.ownerId ?? null;
    if ('ownerName' in patch) dbPatch.owner_name = patch.ownerName ?? null;
    if ('houseId' in patch) dbPatch.house_id = patch.houseId ?? null;
    if ('houseName' in patch) dbPatch.house_name = patch.houseName ?? null;
    if (import.meta.env.VITE_ENABLE_INVOICE_PAYMENT_METHOD === 'true' && 'paymentMethod' in patch) dbPatch.payment_method = patch.paymentMethod || null;
    if ('status' in patch) dbPatch.status = patch.status;
    if ('createdBy' in patch) dbPatch.created_by = patch.createdBy;
    if ('fileUrl' in patch) dbPatch.file_url = patch.fileUrl;
    if ('fileName' in patch) dbPatch.file_name = patch.fileName;
    if ('googleDriveSync' in patch) dbPatch.google_drive_sync = patch.googleDriveSync;
    if ('googleDriveFileId' in patch) dbPatch.google_drive_file_id = patch.googleDriveFileId ?? null;
    if ('googleDriveLink' in patch) dbPatch.google_drive_link = patch.googleDriveLink ?? null;
    if ('lastSyncedToDrive' in patch) dbPatch.last_synced_to_drive = patch.lastSyncedToDrive ?? null;

    const result = await updateAdminRow('accounting_invoices', id, dbPatch);
    const nextPatch: Record<string, unknown> = { ...patch };
    if (result.row) {
      nextPatch.amount = Number(result.row.amount);
      nextPatch.ownerId = result.row.owner_id;
      nextPatch.ownerName = result.row.owner_name;
      nextPatch.houseId = result.row.house_id;
      nextPatch.houseName = result.row.house_name;
      nextPatch.date = result.row.date;
      nextPatch.description = result.row.description;
      nextPatch.type = result.row.type;
      nextPatch.status = result.row.status;
    }
    setStore(s => ({ ...s, invoices: s.invoices.map(inv => inv.id === id ? { ...inv, ...nextPatch, id } : inv) }));
    if (LEDGER_INVOICE_FIELDS.some(field => field in patch)) void refreshExpenses();
    return true;
  }, [refreshExpenses, LEDGER_INVOICE_FIELDS]);

  const deleteInvoice = useCallback(async (id: string) => {
    const result = await deleteAdminRow('accounting_invoices', id);
    setStore(s => ({ ...s, invoices: s.invoices.filter(inv => inv.id !== id) }));
    void refreshExpenses();
    return result.ok;
  }, [refreshExpenses]);

  // ---- Booking operations — already use restnest-admin ----

  const addBooking = useCallback(async (item: Omit<AccountingBooking, 'id'>) => {
    const dbItem = {
      house_id: item.houseId,
      house_name: item.houseName,
      guest: item.guest,
      check_in: item.checkIn,
      check_out: item.checkOut,
      owner_net: item.ownerNet,
    };
    const result = await createAdminRow<{ id: string }>('accounting_bookings', dbItem);
    setStore(s => ({ ...s, bookings: [{ ...item, id: result.id }, ...s.bookings] }));
    return item;
  }, []);

  const deleteBooking = useCallback(async (id: string) => {
    const result = await deleteAdminRow('accounting_bookings', id);
    setStore(s => ({ ...s, bookings: s.bookings.filter(b => b.id !== id) }));
    return result.ok;
  }, []);

  // ---- Expense operations — already use createAdminRow/deleteAdminRow ----

  const addExpense = useCallback(async (item: Omit<AccountingExpense, 'id'>) => {
    const dbItem = {
      house_id: item.houseId,
      house_name: item.houseName,
      description: item.description,
      date: item.date,
      amount: item.amount,
    };
    const result = await createAdminRow<{ id: string }>('accounting_expenses', dbItem);
    setStore(s => ({ ...s, expenses: [{ ...item, id: result.id }, ...s.expenses] }));
    return item;
  }, []);

  const deleteExpense = useCallback(async (id: string) => {
    const result = await deleteAdminRow('accounting_expenses', id);
    setStore(s => ({ ...s, expenses: s.expenses.filter(e => e.id !== id) }));
    return result.ok;
  }, []);

  // ---- Payout operations — already use restnest-admin ----

  const addPayout = useCallback(async (item: Omit<AccountingPayout, 'id'>) => {
    const dbItem = {
      owner_id: item.ownerId,
      date: item.date,
      method: item.method,
      amount: item.amount,
    };
    const result = await createAdminRow<{ id: string }>('accounting_payouts', dbItem);
    setStore(s => ({ ...s, payouts: [{ ...item, id: result.id }, ...s.payouts] }));
    return item;
  }, []);

  const deletePayout = useCallback(async (id: string) => {
    const result = await deleteAdminRow('accounting_payouts', id);
    setStore(s => ({ ...s, payouts: s.payouts.filter(p => p.id !== id) }));
    return result.ok;
  }, []);

  // ---- Owner operations — already use restnest-admin ----

  const addOwner = useCallback(async (item: Omit<AccountingOwner, 'id'>): Promise<AccountingOwner | null> => {
    const dbItem = { name: item.name, contact: item.contact };
    const result = await createAdminRow<{ id: string; name: string; contact: string | null }>('accounting_owners', dbItem);
    const newOwner = { ...item, id: result.id };
    setStore(s => ({ ...s, owners: [newOwner, ...s.owners] }));
    return newOwner;
  }, []);

  const updateOwner = useCallback(async (id: string, patch: Partial<AccountingOwner>) => {
    const dbPatch = { name: patch.name, contact: patch.contact };
    const result = await updateAdminRow('accounting_owners', id, dbPatch);
    setStore(s => ({ ...s, owners: s.owners.map(o => o.id === id ? { ...o, ...patch } : o) }));
    return result.ok;
  }, []);

  const deleteOwner = useCallback(async (id: string) => {
    const result = await deleteAdminRow('accounting_owners', id);
    setStore(s => ({ ...s, owners: s.owners.filter(o => o.id !== id) }));
    void refreshExpenses();
    return result.ok;
  }, [refreshExpenses]);

  // ---- House operations — already use restnest-admin ----

  const addHouse = useCallback(async (item: Omit<AccountingHouse, 'id'>): Promise<AccountingHouse | null> => {
    const dbItem = { name: item.name, region: item.region, owner_id: item.ownerId };
    const result = await createAdminRow<{ id: string; name: string; region: string; owner_id: string | null }>('accounting_houses', dbItem);
    const newHouse = { ...item, id: result.id };
    setStore(s => ({ ...s, houses: [newHouse, ...s.houses] }));
    return newHouse;
  }, []);

  const updateHouse = useCallback(async (id: string, patch: Partial<AccountingHouse>) => {
    const dbPatch: Record<string, unknown> = {};
    if (patch.name !== undefined) dbPatch.name = patch.name;
    if (patch.ownerId !== undefined) dbPatch.owner_id = patch.ownerId;
    if (patch.region !== undefined) dbPatch.region = patch.region;
    const result = await updateAdminRow('accounting_houses', id, dbPatch);
    setStore(s => ({ ...s, houses: s.houses.map(h => h.id === id ? { ...h, ...patch } : h) }));
    return result.ok;
  }, []);

  const deleteHouse = useCallback(async (id: string) => {
    const result = await deleteAdminRow('accounting_houses', id);
    setStore(s => ({ ...s, houses: s.houses.filter(h => h.id !== id) }));
    void refreshExpenses();
    return result.ok;
  }, [refreshExpenses]);

  // ---- resetToSampleData — disabled for production DB ----

  const resetToSampleData = useCallback(() => {
    // Deprecated for production DB
    toast.error('Reset to sample data is disabled for the live database.');
  }, []);

  return {
    store,
    isLoading,
    fetchStoreData,
    addInvoice,
    addInvoiceGroup,
    updateInvoice,
    deleteInvoice,
    addBooking,
    deleteBooking,
    addExpense,
    deleteExpense,
    addPayout,
    deletePayout,
    addOwner,
    updateOwner,
    deleteOwner,
    addHouse,
    updateHouse,
    deleteHouse,
    resetToSampleData,
  };
}

// ---------------------------------------------------------------------------
// Migration helpers & types
// ---------------------------------------------------------------------------

/** Simple spread-compatible object type. */
type AnyObject = Record<string, any>;

/** LEDGER_INVOICE_FIELDS — triggers expense reconciliation when these fields change. */
const LEDGER_INVOICE_FIELDS: (keyof InvoiceItem)[] = [
  'type', 'ownerId', 'houseId', 'houseName', 'vendor', 'description', 'date', 'amount',
];

// ---------------------------------------------------------------------------
// Migration note
// ---------------------------------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * useAccountingStore now exclusively uses the admin API for all accounting
 * table access:
 *   - fetchStoreData: Uses /api/admin/accounting_* endpoints (D1/Worker mode)
 *                or fetchAdminRows (restnest-admin mode)
 *   - refreshExpenses: Uses /api/admin/accounting/expenses (D1/Worker mode)
 *   - All CRUD operations: Use createAdminRow/deleteAdminRow/updateAdminRow
 *     from restnest-admin (already admin-API-backed)
 * 
 * No direct supabase.from() calls remain in this file.
 * 
 * After full migration:
 *   - D1 bindings replace these API calls directly in the Worker
 *   - VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY removed from .env*
 *   - All auth uses PBKDF2 D1 sessions (ADR-008)
 */
