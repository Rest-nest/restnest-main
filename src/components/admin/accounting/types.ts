// ============================================
// ACCOUNTING SYSTEM — TYPE DEFINITIONS
// ============================================

export interface AccountingOwner {
  id: string;
  name: string;
  contact?: string;
}

export interface AccountingHouse {
  id: string;
  name: string;
  region: string;
  ownerId: string;
}

export interface AccountingBooking {
  id: string;
  houseId: string;
  houseName: string;
  guest: string;
  checkIn: string;  // ISO date string e.g. "2024-06-12"
  checkOut: string;
  ownerNet: number;
}

export interface AccountingExpense {
  id: string;
  houseId: string;   // '' for owner-level ("General") expenses
  houseName: string; // '' for owner-level ("General") expenses
  description: string;
  date: string;
  amount: number;
  ownerId?: string;
  /** Set when the expense was created from an owner invoice; it is kept in sync by the database. */
  invoiceId?: string;
}

export interface AccountingPayout {
  id: string;
  ownerId: string;
  date: string;
  method: string;
  amount: number;
}

export type InvoiceType = 'business' | 'owner';
export type InvoiceStatus = 'todo' | 'done';

export interface InvoiceItem {
  id: string;
  vendor: string;
  description: string;
  date: string;
  amount: number;
  type: InvoiceType;
  ownerId?: string;
  ownerName?: string;
  houseId?: string;
  houseName?: string;
  houseNote?: string;
  note?: string;
  paymentMethod?: string;
  status: InvoiceStatus;
  createdBy: string;
  fileUrl?: string;
  fileName?: string;
  googleDriveSync?: boolean;
  googleDriveFileId?: string;
  googleDriveLink?: string;
  lastSyncedToDrive?: string;
  /** Shared by invoices uploaded together (paid in one payment); shown as one grouped entry. */
  groupId?: string;
}

// Full data shape stored in localStorage
export interface AccountingStore {
  owners: AccountingOwner[];
  houses: AccountingHouse[];
  bookings: AccountingBooking[];
  expenses: AccountingExpense[];
  payouts: AccountingPayout[];
  invoices: InvoiceItem[];
}
