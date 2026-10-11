import { useState, useCallback, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import type {
  AccountingStore,
  AccountingOwner,
  AccountingHouse,
  AccountingBooking,
  AccountingExpense,
  AccountingPayout,
  InvoiceItem,
} from './types';
import { toast } from 'sonner';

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

// Invoice fields that change the linked ledger expense (see the sync trigger in
// supabase/migrations/20260917000000_link_owner_invoices_to_ledger.sql)
const LEDGER_INVOICE_FIELDS: (keyof InvoiceItem)[] = [
  'type', 'ownerId', 'houseId', 'houseName', 'vendor', 'description', 'date', 'amount',
];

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
      const [
        { data: ownersData },
        { data: housesData },
        { data: bookingsData },
        { data: expensesData },
        { data: payoutsData },
        { data: invoicesData },
      ] = await Promise.all([
        supabase.from('accounting_owners').select('*').order('created_at', { ascending: false }),
        supabase.from('accounting_houses').select('*').order('created_at', { ascending: false }),
        supabase.from('accounting_bookings').select('*').order('created_at', { ascending: false }),
        supabase.from('accounting_expenses').select('*').order('created_at', { ascending: false }),
        supabase.from('accounting_payouts').select('*').order('created_at', { ascending: false }),
        supabase.from('accounting_invoices').select('*').order('created_at', { ascending: false }),
      ]);

      const mappedOwners: AccountingOwner[] = (ownersData || []).map((o: any) => ({
        id: o.id,
        name: o.name,
        contact: o.contact,
      }));

      const mappedHouses: AccountingHouse[] = (housesData || []).map((h: any) => ({
        id: h.id,
        name: h.name,
        region: h.region,
        ownerId: h.owner_id,
      }));

      const mappedBookings: AccountingBooking[] = (bookingsData || []).map((b: any) => ({
        id: b.id,
        houseId: b.house_id,
        houseName: b.house_name,
        guest: b.guest,
        checkIn: b.check_in,
        checkOut: b.check_out,
        ownerNet: Number(b.owner_net),
      }));

      const mappedExpenses: AccountingExpense[] = (expensesData || []).map(mapExpense);

      const mappedPayouts: AccountingPayout[] = (payoutsData || []).map((p: any) => ({
        id: p.id,
        ownerId: p.owner_id,
        date: p.date,
        method: p.method,
        amount: Number(p.amount),
      }));

      const mappedInvoices: InvoiceItem[] = (invoicesData || []).map((i: any) => ({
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
      }));

      setStore({
        owners: mappedOwners,
        houses: mappedHouses,
        bookings: mappedBookings,
        expenses: mappedExpenses,
        payouts: mappedPayouts,
        invoices: mappedInvoices,
      });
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

  // The database adds/updates/removes ledger expenses on its own (owner invoices,
  // cascades), so reload them after those writes instead of guessing locally.
  const refreshExpenses = useCallback(async () => {
    const { data, error } = await supabase
      .from('accounting_expenses')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) { console.error('Error refreshing expenses:', error); return; }
    setStore(s => ({ ...s, expenses: (data || []).map(mapExpense) }));
  }, []);

  // ── Invoices ──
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
    };
    const insert = (row: object) => supabase.from('accounting_invoices').insert([row]).select().single();

    let saved = item;
    let { data, error } = await insert(item.groupId ? { ...dbItem, group_id: item.groupId } : dbItem);
    if (error && item.groupId && /group_id/.test(error.message)) {
      // Grouping column not added to the database yet: still save the invoice, just ungrouped
      console.warn('accounting_invoices.group_id is missing; saved without a group. Run the add_invoice_group migration.');
      ({ data, error } = await insert(dbItem));
      saved = { ...item, groupId: undefined };
    }
    if (error) { toast.error('Failed to add invoice'); throw error; }
    setStore(s => ({ ...s, invoices: [{ ...saved, id: data.id }, ...s.invoices] }));
    if (item.type === 'owner') void refreshExpenses();
  }, [refreshExpenses]);

  const addInvoiceGroup = useCallback(async (items: Omit<InvoiceItem, 'id'>[]) => {
    if (items.length < 2 || !items.every((item) => item.groupId && item.groupId === items[0].groupId)) {
      throw new Error('Invoice group is invalid');
    }
    const rows = items.map((item) => ({
      id: crypto.randomUUID(),
      vendor: item.vendor, description: item.description, date: item.date,
      amount: item.amount, type: item.type, owner_id: item.ownerId,
      owner_name: item.ownerName, house_id: item.houseId, house_name: item.houseName,
      house_note: item.houseNote, note: item.note, status: item.status,
      created_by: item.createdBy, file_url: item.fileUrl, file_name: item.fileName,
      google_drive_sync: item.googleDriveSync, google_drive_file_id: item.googleDriveFileId,
      google_drive_link: item.googleDriveLink, group_id: item.groupId,
      ...(import.meta.env.VITE_ENABLE_INVOICE_PAYMENT_METHOD === 'true' ? { payment_method: item.paymentMethod || null } : {}),
    }));
    const { error } = await supabase.from('accounting_invoices').insert(rows);
    if (error) {
      toast.error('Failed to save the invoice group');
      throw error;
    }
    setStore((state) => ({ ...state, invoices: [
      ...items.map((item, index) => ({ ...item, id: rows[index].id })),
      ...state.invoices,
    ] }));
    if (items.some((item) => item.type === 'owner')) void refreshExpenses();
  }, [refreshExpenses]);

  const updateInvoice = useCallback(async (id: string, patch: Partial<InvoiceItem>) => {
    // 'in' checks (not !== undefined) so explicitly-passed undefined clears the column.
    const dbPatch: any = {};
    if ('vendor' in patch) dbPatch.vendor = patch.vendor;
    if ('description' in patch) dbPatch.description = patch.description;
    if ('date' in patch) dbPatch.date = patch.date;
    if ('amount' in patch) dbPatch.amount = patch.amount;
    if ('type' in patch) dbPatch.type = patch.type;
    if ('ownerId' in patch) dbPatch.owner_id = patch.ownerId ?? null;
    if ('ownerName' in patch) dbPatch.owner_name = patch.ownerName ?? null;
    if ('houseId' in patch) dbPatch.house_id = patch.houseId ?? null;
    if ('houseName' in patch) dbPatch.house_name = patch.houseName ?? null;
    if ('note' in patch) dbPatch.note = patch.note;
    if (import.meta.env.VITE_ENABLE_INVOICE_PAYMENT_METHOD === 'true' && 'paymentMethod' in patch) dbPatch.payment_method = patch.paymentMethod || null;
    if ('status' in patch) dbPatch.status = patch.status;
    if ('createdBy' in patch) dbPatch.created_by = patch.createdBy;
    if ('fileUrl' in patch) dbPatch.file_url = patch.fileUrl;
    if ('fileName' in patch) dbPatch.file_name = patch.fileName;
    if (patch.googleDriveSync !== undefined) dbPatch.google_drive_sync = patch.googleDriveSync;
    if (patch.googleDriveFileId !== undefined) dbPatch.google_drive_file_id = patch.googleDriveFileId;
    if (patch.googleDriveLink !== undefined) dbPatch.google_drive_link = patch.googleDriveLink;
    if (patch.lastSyncedToDrive !== undefined) dbPatch.last_synced_to_drive = patch.lastSyncedToDrive;

    const { error } = await supabase.from('accounting_invoices').update(dbPatch).eq('id', id);
    if (error) { toast.error('Failed to update invoice'); return false; }
    setStore(s => ({ ...s, invoices: s.invoices.map(inv => inv.id === id ? { ...inv, ...patch } : inv) }));
    if (LEDGER_INVOICE_FIELDS.some(field => field in patch)) void refreshExpenses();
    return true;
  }, [refreshExpenses]);

  const deleteInvoice = useCallback(async (id: string) => {
    const { error } = await supabase.from('accounting_invoices').delete().eq('id', id);
    if (error) { toast.error('Failed to delete invoice'); return; }
    setStore(s => ({ ...s, invoices: s.invoices.filter(inv => inv.id !== id) }));
    void refreshExpenses();
  }, [refreshExpenses]);

  // ── Bookings ──
  const addBooking = useCallback(async (item: Omit<AccountingBooking, 'id'>) => {
    const dbItem = {
      house_id: item.houseId,
      house_name: item.houseName,
      guest: item.guest,
      check_in: item.checkIn,
      check_out: item.checkOut,
      owner_net: item.ownerNet,
    };
    const { data, error } = await supabase.from('accounting_bookings').insert([dbItem]).select().single();
    if (error) { toast.error('Failed to add booking'); return; }
    setStore(s => ({ ...s, bookings: [{ ...item, id: data.id }, ...s.bookings] }));
  }, []);

  const deleteBooking = useCallback(async (id: string) => {
    const { error } = await supabase.from('accounting_bookings').delete().eq('id', id);
    if (error) { toast.error('Failed to delete booking'); return; }
    setStore(s => ({ ...s, bookings: s.bookings.filter(b => b.id !== id) }));
  }, []);

  // ── Expenses ──
  const addExpense = useCallback(async (item: Omit<AccountingExpense, 'id'>) => {
    const dbItem = {
      house_id: item.houseId,
      house_name: item.houseName,
      description: item.description,
      date: item.date,
      amount: item.amount,
    };
    const { data, error } = await supabase.from('accounting_expenses').insert([dbItem]).select().single();
    if (error) { toast.error('Failed to add expense'); return; }
    setStore(s => ({ ...s, expenses: [{ ...item, id: data.id }, ...s.expenses] }));
  }, []);

  const deleteExpense = useCallback(async (id: string) => {
    const { error } = await supabase.from('accounting_expenses').delete().eq('id', id);
    if (error) { toast.error('Failed to delete expense'); return; }
    setStore(s => ({ ...s, expenses: s.expenses.filter(e => e.id !== id) }));
  }, []);

  // ── Payouts ──
  const addPayout = useCallback(async (item: Omit<AccountingPayout, 'id'>) => {
    const dbItem = {
      owner_id: item.ownerId,
      date: item.date,
      method: item.method,
      amount: item.amount,
    };
    const { data, error } = await supabase.from('accounting_payouts').insert([dbItem]).select().single();
    if (error) { toast.error('Failed to add payout'); return; }
    setStore(s => ({ ...s, payouts: [{ ...item, id: data.id }, ...s.payouts] }));
  }, []);

  const deletePayout = useCallback(async (id: string) => {
    const { error } = await supabase.from('accounting_payouts').delete().eq('id', id);
    if (error) { toast.error('Failed to delete payout'); return; }
    setStore(s => ({ ...s, payouts: s.payouts.filter(p => p.id !== id) }));
  }, []);

  // ── Owners ──
  const addOwner = useCallback(async (item: Omit<AccountingOwner, 'id'>): Promise<AccountingOwner | null> => {
    const dbItem = { name: item.name, contact: item.contact };
    const { data, error } = await supabase.from('accounting_owners').insert([dbItem]).select().single();
    if (error) { toast.error('Failed to add owner'); return null; }
    const newOwner = { ...item, id: data.id };
    setStore(s => ({ ...s, owners: [newOwner, ...s.owners] }));
    return newOwner;
  }, []);

  const updateOwner = useCallback(async (id: string, patch: Partial<AccountingOwner>) => {
    const dbPatch = { name: patch.name, contact: patch.contact };
    const { error } = await supabase.from('accounting_owners').update(dbPatch).eq('id', id);
    if (error) { toast.error('Failed to update owner'); return; }
    setStore(s => ({ ...s, owners: s.owners.map(o => o.id === id ? { ...o, ...patch } : o) }));
  }, []);

  const deleteOwner = useCallback(async (id: string) => {
    const { error } = await supabase.from('accounting_owners').delete().eq('id', id);
    if (error) { toast.error('Failed to delete owner'); return; }
    setStore(s => ({ ...s, owners: s.owners.filter(o => o.id !== id) }));
    void refreshExpenses();
  }, [refreshExpenses]);

  // ── Houses ──
  const addHouse = useCallback(async (item: Omit<AccountingHouse, 'id'>): Promise<AccountingHouse | null> => {
    const dbItem = { name: item.name, region: item.region, owner_id: item.ownerId };
    const { data, error } = await supabase.from('accounting_houses').insert([dbItem]).select().single();
    if (error) { toast.error('Failed to add house'); return null; }
    const newHouse = { ...item, id: data.id };
    setStore(s => ({ ...s, houses: [newHouse, ...s.houses] }));
    return newHouse;
  }, []);

  const updateHouse = useCallback(async (id: string, patch: Partial<AccountingHouse>) => {
    const dbPatch: any = {};
    if (patch.name !== undefined) dbPatch.name = patch.name;
    if (patch.region !== undefined) dbPatch.region = patch.region;
    if (patch.ownerId !== undefined) dbPatch.owner_id = patch.ownerId;
    const { error } = await supabase.from('accounting_houses').update(dbPatch).eq('id', id);
    if (error) { toast.error('Failed to update house'); return; }
    setStore(s => ({ ...s, houses: s.houses.map(h => h.id === id ? { ...h, ...patch } : h) }));
  }, []);

  const deleteHouse = useCallback(async (id: string) => {
    const { error } = await supabase.from('accounting_houses').delete().eq('id', id);
    if (error) { toast.error('Failed to delete house'); return; }
    setStore(s => ({ ...s, houses: s.houses.filter(h => h.id !== id) }));
    void refreshExpenses();
  }, [refreshExpenses]);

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
