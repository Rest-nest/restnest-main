import type { AccountingHouse, InvoiceStatus, InvoiceType } from './types';

/** '' = not chosen, GENERAL_HOUSE = owner-level (no specific house) */
export const GENERAL_HOUSE = 'general';

/** One invoice as typed in the upload form (amount kept as text while editing). */
export interface InvoiceFormState {
  vendor: string;
  description: string;
  date: string;
  amount: string;
  type: InvoiceType;
  ownerId: string;
  houseId: string;
  note: string;
  paymentMethod: string;
  status: InvoiceStatus;
}

export function emptyInvoiceForm(): InvoiceFormState {
  return {
    vendor: '',
    description: '',
    date: new Date().toISOString().slice(0, 10),
    amount: '',
    type: 'business',
    ownerId: '',
    houseId: '',
    note: '',
    paymentMethod: '',
    status: 'todo',
  };
}

export function housesOfOwner(houses: AccountingHouse[], ownerId: string): AccountingHouse[] {
  return houses.filter((h) => h.ownerId === ownerId);
}

/** True when this entry has everything needed to be saved as an invoice. */
export function isInvoiceEntryValid(form: InvoiceFormState, houses: AccountingHouse[]): boolean {
  const amount = Number(form.amount);
  if (!form.vendor.trim() || !form.date || !Number.isFinite(amount) || amount <= 0 || amount > 99999999.99
    || !/^\d+(\.\d{1,2})?$/.test(form.amount)) return false;
  if (form.type === 'business') return true;
  const ownerHouses = housesOfOwner(houses, form.ownerId);
  return Boolean(form.ownerId && (ownerHouses.length === 0 || form.houseId));
}
