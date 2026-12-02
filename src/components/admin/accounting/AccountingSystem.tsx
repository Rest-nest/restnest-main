import React, { useState, useEffect } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Receipt, BookOpen, Home, Download, Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { InvoicesTab } from './InvoicesTab';
import { OwnerLedgerTab } from './OwnerLedgerTab';
import { OwnersHousesTab } from './OwnersHousesTab';
import { useAccountingStore } from './useAccountingStore';
import { convertToCSV, downloadCSV, generateTimestamp, exportToExcel, exportMultipleSheetsToExcel } from '../../../lib/csvUtils';
import { initGoogleDrive, isConnected, connect, disconnect, isGoogleDriveConfigured } from '../../../lib/googleDrive';
import type { AccountingStore } from './types';

function exportAllData(store: AccountingStore) {
  const data = {
    Owners: store.owners.map(o => ({ ID: o.id, Name: o.name, Contact: o.contact || '' })),
    Houses: store.houses.map(h => ({ ID: h.id, Name: h.name, Region: h.region, Owner: store.owners.find(o => o.id === h.ownerId)?.name || '' })),
    Bookings: store.bookings.map(b => ({ ID: b.id, House: b.houseName, Guest: b.guest, 'Check In': b.checkIn, 'Check Out': b.checkOut, 'Owner Net': b.ownerNet })),
    Expenses: store.expenses.map(e => ({ ID: e.id, House: e.houseName || 'General', Description: e.description, Date: e.date, Amount: e.amount, Source: e.invoiceId ? 'Invoice' : 'Manual' })),
    Payouts: store.payouts.map(p => ({ ID: p.id, Owner: store.owners.find(o => o.id === p.ownerId)?.name || '', Date: p.date, Method: p.method, Amount: p.amount })),
    Invoices: store.invoices.map(inv => ({
      ID: inv.id, Vendor: inv.vendor, Description: inv.description,
      Date: inv.date, Amount: inv.amount, Type: inv.type,
      'Owner Name': inv.ownerName || '', House: inv.houseName || '', Status: inv.status,
      'File Name': inv.fileName || '', 'Google Drive Sync': inv.googleDriveSync ? 'Yes' : 'No',
    })),
  };

  exportMultipleSheetsToExcel(data, generateTimestamp('accounting-full-export', 'xlsx'));
}

export function AccountingSystem() {
  const [activeTab, setActiveTab] = useState('invoices');
  const accountingStore = useAccountingStore();
  const { store, isLoading } = accountingStore;
  const [driveReady, setDriveReady] = useState(false);
  const [driveConnected, setDriveConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const driveConfigured = isGoogleDriveConfigured();

  useEffect(() => {
    initGoogleDrive().then((ready) => {
      setDriveReady(ready);
      if (ready && isConnected()) setDriveConnected(true);
    });
  }, []);

  async function handleConnect() {
    setConnecting(true);
    try {
      const ok = await connect();
      setDriveConnected(ok);
    } finally {
      setConnecting(false);
    }
  }

  function handleDisconnect() {
    disconnect();
    setDriveConnected(false);
  }

  const invoiceTotal = store.invoices.reduce((s, i) => s + i.amount, 0);
  const todoInvoices = store.invoices.filter((i) => i.status === 'todo').length;
  const allBookings = store.bookings;
  const totalIncome = allBookings.reduce((s, b) => s + b.ownerNet, 0);
  const totalExpenses = store.expenses.reduce((s, e) => s + e.amount, 0);
  const totalPayouts = store.payouts.reduce((s, p) => s + p.amount, 0);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-slide-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold font-sans text-gray-900 tracking-tight">Accounting System</h1>
          <p className="text-gray-500 mt-1 text-sm">
            Invoices, owner ledgers, and property management — all in one place.
          </p>
        </div>
        <div className="flex flex-row items-center gap-2 sm:gap-3 w-full sm:w-auto mt-4 sm:mt-0">
          {/* Google Drive status */}
          <div className="flex items-center justify-center gap-2 px-4 h-9 bg-white border border-gray-200 text-gray-700 rounded-xl text-[13px] sm:text-sm font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)] flex-1 sm:flex-none">
            {!driveConfigured ? (
              <>
                <CloudOff className="h-4 w-4 text-amber-500 shrink-0" />
                <span className="truncate">Drive setup required</span>
              </>
            ) : driveReady && driveConnected ? (
              <>
                <Cloud className="h-4 w-4 text-emerald-500 shrink-0" />
                <span className="truncate">Drive connected</span>
                <button onClick={handleDisconnect} className="text-[10px] text-gray-400 hover:text-red-500 font-medium ml-1">Disconnect</button>
              </>
            ) : (
              <>
                <CloudOff className="h-4 w-4 text-gray-400 shrink-0" />
                <span className="truncate">Drive</span>
                <button
                  onClick={handleConnect}
                  disabled={connecting || !driveReady}
                  className="text-[10px] text-gold hover:text-dark font-medium disabled:opacity-50 ml-1"
                >
                  {connecting ? 'Connecting...' : driveReady ? 'Connect' : 'Loading...'}
                </button>
              </>
            )}
          </div>
          {/* Export All */}
          <button
            onClick={() => exportAllData(store)}
            className="flex items-center justify-center gap-2 px-4 h-9 bg-white border border-gray-200 text-gray-700 rounded-xl text-[13px] sm:text-sm font-medium hover:bg-gray-50 hover:text-gray-900 transition-colors shadow-[0_1px_2px_rgba(0,0,0,0.04)] flex-1 sm:flex-none"
          >
            <Download className="h-4 w-4 text-gray-400 shrink-0" />
            <span className="truncate">Export Excel</span>
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)] hover:shadow-[0_8px_24px_-4px_rgba(6,81,237,0.08)] transition-all duration-300">
          <div className="flex justify-between items-start">
            <div className="text-[13px] font-medium text-gray-500">Invoices</div>
            <div className="p-1.5 bg-gray-50 rounded-lg">
              <Receipt className="h-4 w-4 text-gray-400" />
            </div>
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-3">${invoiceTotal.toLocaleString('en-CA', { minimumFractionDigits: 0 })}</div>
          <div className="flex items-center gap-2 mt-2">
            <span className="text-xs text-gray-500">{store.invoices.length} total</span>
            <span className="w-1 h-1 rounded-full bg-gray-300"></span>
            <span className="text-xs font-medium text-gold">{todoInvoices} to do</span>
          </div>
        </div>

        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)] hover:shadow-[0_8px_24px_-4px_rgba(6,81,237,0.08)] transition-all duration-300">
          <div className="flex justify-between items-start">
            <div className="text-[13px] font-medium text-gray-500">Income</div>
            <div className="p-1.5 bg-green-50/50 rounded-lg">
              <RefreshCw className="h-4 w-4 text-green-600" />
            </div>
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-3">${totalIncome.toLocaleString('en-CA', { minimumFractionDigits: 0 })}</div>
          <div className="text-xs text-gray-500 mt-2">{allBookings.length} bookings</div>
        </div>

        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)] hover:shadow-[0_8px_24px_-4px_rgba(6,81,237,0.08)] transition-all duration-300">
          <div className="flex justify-between items-start">
            <div className="text-[13px] font-medium text-gray-500">Expenses</div>
            <div className="p-1.5 bg-red-50/50 rounded-lg">
              <BookOpen className="h-4 w-4 text-red-500" />
            </div>
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-3">${totalExpenses.toLocaleString('en-CA', { minimumFractionDigits: 0 })}</div>
          <div className="text-xs text-gray-500 mt-2">{store.expenses.length} items</div>
        </div>

        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)] hover:shadow-[0_8px_24px_-4px_rgba(6,81,237,0.08)] transition-all duration-300">
          <div className="flex justify-between items-start">
            <div className="text-[13px] font-medium text-gray-500">Owners</div>
            <div className="p-1.5 bg-gray-50 rounded-lg">
              <Home className="h-4 w-4 text-gray-400" />
            </div>
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-3">{store.owners.length}</div>
          <div className="text-xs text-gray-500 mt-2">{store.houses.length} houses managed</div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="acct-tabs-list h-12 sm:h-11 p-1.5 flex-nowrap overflow-x-auto justify-start w-full light-scrollbar sm:flex-wrap">
          <TabsTrigger value="invoices" className="acct-tab-trigger py-2 sm:py-1.5 text-[14px] sm:text-[13px] flex items-center gap-2">
            <Receipt className="h-4 w-4" />
            <span>Invoices &amp; Receipts</span>
          </TabsTrigger>
          <TabsTrigger value="ledger" className="acct-tab-trigger py-2 sm:py-1.5 text-[14px] sm:text-[13px] flex items-center gap-2">
            <BookOpen className="h-4 w-4" />
            <span>Owner Ledger</span>
          </TabsTrigger>
          <TabsTrigger value="owners" className="acct-tab-trigger py-2 sm:py-1.5 text-[14px] sm:text-[13px] flex items-center gap-2">
            <Home className="h-4 w-4" />
            <span>Owners &amp; Houses</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="invoices" className="mt-6">
          <InvoicesTab {...accountingStore} />
        </TabsContent>

        <TabsContent value="ledger" className="mt-6">
          <OwnerLedgerTab {...accountingStore} />
        </TabsContent>

        <TabsContent value="owners" className="mt-6">
          <OwnersHousesTab {...accountingStore} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
