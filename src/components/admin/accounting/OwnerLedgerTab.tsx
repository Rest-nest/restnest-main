import React, { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Plus, Trash2, Search, Download, Filter, Calendar, Check, ChevronsUpDown, FileText } from 'lucide-react';
import type { AccountingBooking, AccountingExpense, AccountingPayout } from './types';
import type { useAccountingStore } from './useAccountingStore';
import { convertToCSV, downloadCSV, generateTimestamp, exportToExcel } from '../../../lib/csvUtils';
import { format, parseISO } from 'date-fns';

type StoreProps = ReturnType<typeof useAccountingStore>;

function fmtMoney(n: number): string {
  return '$' + n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDateRange(checkIn: string, checkOut: string): string {
  try {
    const ci = parseISO(checkIn);
    const co = parseISO(checkOut);
    const sameMonth = ci.getMonth() === co.getMonth();
    if (sameMonth) return `${format(ci, 'MMM d')} – ${format(co, 'd')}`;
    return `${format(ci, 'MMM d')} – ${format(co, 'MMM d')}`;
  } catch { return `${checkIn} – ${checkOut}`; }
}

function fmtDate(iso: string): string {
  try { return format(parseISO(iso), 'MMM d'); } catch { return iso; }
}

function SectionCard({
  title, count, total, totalLabel, totalClass, onAdd, addLabel, children, search, onSearchChange,
}: {
  title: string; count: number; total: string; totalLabel: string; totalClass: string;
  onAdd: () => void; addLabel: string; children: React.ReactNode;
  search?: string; onSearchChange?: (v: string) => void;
}) {
  return (
    <div className="bg-white border border-gray-200/75 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
      <div className="px-4 sm:px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h3 className="font-semibold text-gray-900">{title}</h3>
          <span className="px-2 py-0.5 rounded-md bg-gray-50 text-gray-500 border border-gray-200/60 text-[11px] font-medium">
            {count} {count === 1 ? 'item' : 'items'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
          {onSearchChange && (
            <div className="relative w-full sm:w-auto mb-2 sm:mb-0">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <input
                value={search || ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search..."
                className="pl-8 pr-3 py-1.5 text-[13px] border border-gray-200/75 rounded-lg bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gray-200/50 w-full sm:w-40 transition-colors shadow-inner"
              />
            </div>
          )}
          <span className={`font-medium text-[15px] ${totalClass}`}>{total}</span>
          <button
            onClick={onAdd}
            className="flex items-center gap-1.5 text-[13px] text-gray-700 hover:text-gray-900 font-medium px-3 py-1.5 rounded-lg border border-gray-200/75 bg-white hover:bg-gray-50 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors"
          >
            <Plus className="h-3.5 w-3.5 text-gray-400" />
            {addLabel}
          </button>
        </div>
      </div>
      <div className="overflow-x-auto w-full light-scrollbar">
        <table className="w-full text-sm min-w-[600px]">
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}

export function OwnerLedgerTab({ store, addBooking, deleteBooking, addExpense, deleteExpense, addPayout, deletePayout }: StoreProps) {
  const { owners, houses, bookings, expenses, payouts } = store;

  const [selectedOwnerId, setSelectedOwnerId] = useState(owners[0]?.id ?? '');
  const [ownerSelectOpen, setOwnerSelectOpen] = useState(false);
  const [periodFilter, setPeriodFilter] = useState<'all' | 'this-month' | 'last-month' | 'this-year'>('all');
  const [bkSearch, setBkSearch] = useState('');
  const [expSearch, setExpSearch] = useState('');
  const [paySearch, setPaySearch] = useState('');

  const [bookingModal, setBookingModal] = useState(false);
  const [expenseModal, setExpenseModal] = useState(false);
  const [payoutModal, setPayoutModal] = useState(false);

  const [bkForm, setBkForm] = useState({ houseId: '', guest: '', checkIn: '', checkOut: '', ownerNet: '' });
  const [expForm, setExpForm] = useState({ houseId: '', description: '', date: '', amount: '' });
  const [payForm, setPayForm] = useState({ date: '', method: '', amount: '' });

  const selectedOwner = owners.find((o) => o.id === selectedOwnerId);
  const ownerHouses = houses.filter((h) => h.ownerId === selectedOwnerId);

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  function matchesPeriod(dateStr: string): boolean {
    if (periodFilter === 'all') return true;
    try {
      const d = parseISO(dateStr);
      if (periodFilter === 'this-month') return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      if (periodFilter === 'last-month') {
        const lm = currentMonth === 0 ? 11 : currentMonth - 1;
        const ly = currentMonth === 0 ? currentYear - 1 : currentYear;
        return d.getMonth() === lm && d.getFullYear() === ly;
      }
      if (periodFilter === 'this-year') return d.getFullYear() === currentYear;
    } catch { }
    return true;
  }

  const ownerBookings = useMemo(
    () => bookings
      .filter((b) => ownerHouses.some((h) => h.id === b.houseId))
      .filter((b) => matchesPeriod(b.checkIn))
      .filter((b) => !bkSearch || b.guest.toLowerCase().includes(bkSearch.toLowerCase()) || b.houseName.toLowerCase().includes(bkSearch.toLowerCase())),
    [bookings, ownerHouses, bkSearch, periodFilter, selectedOwnerId]
  );

  const ownerExpenses = useMemo(
    () => expenses
      // House expenses roll up through the house; owner-level ("General") ones carry the owner directly
      .filter((e) => (e.houseId ? ownerHouses.some((h) => h.id === e.houseId) : e.ownerId === selectedOwnerId))
      .filter((e) => matchesPeriod(e.date))
      .filter((e) => !expSearch || e.description.toLowerCase().includes(expSearch.toLowerCase()) || (e.houseName || 'General').toLowerCase().includes(expSearch.toLowerCase())),
    [expenses, ownerHouses, expSearch, periodFilter, selectedOwnerId]
  );

  const ownerPayouts = useMemo(
    () => payouts
      .filter((p) => p.ownerId === selectedOwnerId)
      .filter((p) => matchesPeriod(p.date))
      .filter((p) => !paySearch || p.method.toLowerCase().includes(paySearch.toLowerCase())),
    [payouts, selectedOwnerId, paySearch, periodFilter]
  );

  const totalIncome = ownerBookings.reduce((s, b) => s + b.ownerNet, 0);
  const totalExpenses = ownerExpenses.reduce((s, e) => s + e.amount, 0);
  const totalPayouts = ownerPayouts.reduce((s, p) => s + p.amount, 0);
  const outstanding = totalIncome - totalExpenses - totalPayouts;

  function saveBooking() {
    const house = houses.find((h) => h.id === bkForm.houseId);
    if (!house) return;
    addBooking({
      houseId: bkForm.houseId, houseName: house.name, guest: bkForm.guest,
      checkIn: bkForm.checkIn, checkOut: bkForm.checkOut, ownerNet: parseFloat(bkForm.ownerNet) || 0,
    });
    setBkForm({ houseId: '', guest: '', checkIn: '', checkOut: '', ownerNet: '' });
    setBookingModal(false);
  }

  function saveExpense() {
    const house = houses.find((h) => h.id === expForm.houseId);
    if (!house) return;
    addExpense({
      houseId: expForm.houseId, houseName: house.name, description: expForm.description,
      date: expForm.date, amount: parseFloat(expForm.amount) || 0,
    });
    setExpForm({ houseId: '', description: '', date: '', amount: '' });
    setExpenseModal(false);
  }

  function savePayout() {
    addPayout({ ownerId: selectedOwnerId, date: payForm.date, method: payForm.method, amount: parseFloat(payForm.amount) || 0 });
    setPayForm({ date: '', method: '', amount: '' });
    setPayoutModal(false);
  }

  function resetForms() {
    setBkForm({ houseId: '', guest: '', checkIn: '', checkOut: '', ownerNet: '' });
    setExpForm({ houseId: '', description: '', date: '', amount: '' });
    setPayForm({ date: '', method: '', amount: '' });
  }

  const handleExportLedger = () => {
    const bookingRows = ownerBookings.map((b) => ({
      Type: 'Income (Booking)', House: b.houseName, 'Guest/Detail': b.guest,
      Date: `${b.checkIn} to ${b.checkOut}`, Amount: b.ownerNet,
    }));
    const expenseRows = ownerExpenses.map((e) => ({
      Type: e.invoiceId ? 'Expense (Invoice)' : 'Expense', House: e.houseName || 'General', 'Guest/Detail': e.description,
      Date: e.date, Amount: -e.amount,
    }));
    const payoutRows = ownerPayouts.map((p) => ({
      Type: 'Payout Sent', House: '—', 'Guest/Detail': p.method,
      Date: p.date, Amount: -p.amount,
    }));
    const summaryRows = [
      { Type: '', House: '', 'Guest/Detail': '', Date: '', Amount: '' },
      { Type: 'SUMMARY', House: '', 'Guest/Detail': '', Date: '', Amount: '' },
      { Type: 'Total Income', House: '', 'Guest/Detail': '', Date: '', Amount: totalIncome },
      { Type: 'Total Expenses', House: '', 'Guest/Detail': '', Date: '', Amount: -totalExpenses },
      { Type: 'Total Payouts', House: '', 'Guest/Detail': '', Date: '', Amount: -totalPayouts },
      { Type: 'Outstanding Balance', House: '', 'Guest/Detail': '', Date: '', Amount: outstanding },
    ];
    const dataToExport = [...bookingRows, ...expenseRows, ...payoutRows, ...summaryRows];
    const ownerClean = (selectedOwner?.name || 'ledger').replace(/\s+/g, '-').toLowerCase();
    exportToExcel(dataToExport, generateTimestamp(`ledger-${ownerClean}`, 'xlsx'));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-sans text-gray-900 tracking-tight">Owner Ledger</h2>
          <p className="text-[13px] text-gray-500 mt-1.5 max-w-xl leading-relaxed">
            Per owner: income from each booking, expenses against their houses, and payouts we've sent.
            What's left is what we still owe them.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 w-full md:w-auto mt-2 md:mt-0">
          <Button
            onClick={handleExportLedger}
            variant="outline"
            className="flex items-center justify-center sm:justify-start gap-2 rounded-xl border-gray-200/75 bg-white text-gray-700 hover:bg-gray-50 hover:text-gray-900 text-[13px] font-medium h-9 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors w-full sm:w-auto order-2 sm:order-1"
          >
            <Download className="h-4 w-4 text-gray-400 shrink-0" />
            <span className="truncate">Export Excel</span>
          </Button>
          <div className="w-full sm:w-auto order-1 sm:order-2">
            <Popover open={ownerSelectOpen} onOpenChange={setOwnerSelectOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  role="combobox"
                  aria-expanded={ownerSelectOpen}
                  className="flex items-center justify-between whitespace-nowrap border px-3 py-2 text-[16px] sm:text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1 w-full sm:w-56 rounded-xl border-gray-200/75 shadow-[0_1px_2px_rgba(0,0,0,0.02)] font-medium text-gray-800 h-9 bg-white"
                >
                  <span className="truncate">
                    {selectedOwnerId
                      ? owners.find((o) => o.id === selectedOwnerId)?.name
                      : "Select owner..."}
                  </span>
                  <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0 ml-2" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search owner..." />
                  <CommandList>
                    <CommandEmpty>No owner found.</CommandEmpty>
                    <CommandGroup>
                      {owners.map((o) => (
                        <CommandItem
                          key={o.id}
                          value={`${o.name} ${o.id}`}
                          onSelect={() => {
                            setSelectedOwnerId(o.id);
                            resetForms();
                            setOwnerSelectOpen(false);
                          }}
                        >
                          <Check
                            className={`mr-2 h-4 w-4 shrink-0 ${
                              selectedOwnerId === o.id ? "opacity-100" : "opacity-0"
                            }`}
                          />
                          {o.name}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </div>

      {/* Period filter */}
      <div className="flex items-center gap-2 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] pb-2 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0">
        <Filter className="h-4 w-4 text-gray-400 shrink-0" />
        <button onClick={() => setPeriodFilter('all')} className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-all duration-200 ${periodFilter === 'all' ? 'bg-gray-900 text-white shadow-sm' : 'bg-white border border-gray-200/75 text-gray-600 hover:bg-gray-50 hover:text-gray-900 shadow-[0_1px_2px_rgba(0,0,0,0.02)]'}`}>All time</button>
        <button onClick={() => setPeriodFilter('this-month')} className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-all duration-200 ${periodFilter === 'this-month' ? 'bg-gray-900 text-white shadow-sm' : 'bg-white border border-gray-200/75 text-gray-600 hover:bg-gray-50 hover:text-gray-900 shadow-[0_1px_2px_rgba(0,0,0,0.02)]'}`}>This month</button>
        <button onClick={() => setPeriodFilter('last-month')} className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-all duration-200 ${periodFilter === 'last-month' ? 'bg-gray-900 text-white shadow-sm' : 'bg-white border border-gray-200/75 text-gray-600 hover:bg-gray-50 hover:text-gray-900 shadow-[0_1px_2px_rgba(0,0,0,0.02)]'}`}>Last month</button>
        <button onClick={() => setPeriodFilter('this-year')} className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-all duration-200 ${periodFilter === 'this-year' ? 'bg-gray-900 text-white shadow-sm' : 'bg-white border border-gray-200/75 text-gray-600 hover:bg-gray-50 hover:text-gray-900 shadow-[0_1px_2px_rgba(0,0,0,0.02)]'}`}>This year</button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)]">
          <div className="text-[13px] text-gray-500 font-medium mb-2">Income</div>
          <div className="text-2xl font-bold text-gray-900">{fmtMoney(totalIncome)}</div>
          <div className="text-[13px] text-gray-500 mt-1.5">{ownerBookings.length} bookings</div>
        </div>
        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)]">
          <div className="text-[13px] text-gray-500 font-medium mb-2">Expenses</div>
          <div className="text-2xl font-bold text-red-600">−{fmtMoney(totalExpenses)}</div>
          <div className="text-[13px] text-gray-500 mt-1.5">{ownerExpenses.length} items</div>
        </div>
        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)]">
          <div className="text-[13px] text-gray-500 font-medium mb-2">Payouts</div>
          <div className="text-2xl font-bold text-gray-900">−{fmtMoney(totalPayouts)}</div>
          <div className="text-[13px] text-gray-500 mt-1.5">{ownerPayouts.length} sent</div>
        </div>
        <div className={`rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)] border ${outstanding >= 0 ? 'bg-gray-50 border-gray-200/75' : 'bg-red-50/50 border-red-200/75'}`}>
          <div className="text-[13px] text-gray-500 font-medium mb-2">Outstanding to owner</div>
          <div className={`text-2xl font-bold ${outstanding >= 0 ? 'text-gray-900' : 'text-red-600'}`}>
            {fmtMoney(Math.abs(outstanding))}
            {outstanding < 0 && <span className="text-sm font-normal ml-1 text-red-500">(overpaid)</span>}
          </div>
          <div className="text-[13px] text-gray-500 mt-1.5">what we still owe</div>
        </div>
      </div>

      {/* Income table */}
      <SectionCard
        title="Income" count={ownerBookings.length} total={fmtMoney(totalIncome)}
        totalLabel="total income" totalClass="text-gray-900"
        onAdd={() => setBookingModal(true)} addLabel="Add booking"
        search={bkSearch} onSearchChange={setBkSearch}
      >
        {ownerBookings.length === 0 && (
          <tr><td colSpan={5} className="px-6 py-6 text-center text-gray-400 text-sm">No bookings yet</td></tr>
        )}
        {ownerBookings.length > 0 && (
          <tr className="border-b border-gray-100">
            <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">House</th>
            <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">Guest</th>
            <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">Dates</th>
            <th className="px-6 py-3 text-right text-[13px] font-medium text-gray-500 border-b border-gray-100">Owner net</th>
            <th className="px-6 py-3 w-10" />
          </tr>
        )}
        {ownerBookings.map((bk) => (
          <tr key={bk.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
            <td className="px-6 py-3 text-gray-900 font-medium">
              {bk.houseName}
              <span className="text-gray-400 font-normal ml-1 text-xs">{houses.find((h) => h.id === bk.houseId)?.region}</span>
            </td>
            <td className="px-6 py-3 text-gray-700">{bk.guest}</td>
            <td className="px-6 py-3 text-gray-500 text-sm">{fmtDateRange(bk.checkIn, bk.checkOut)}</td>
            <td className="px-6 py-3 text-right font-semibold text-gray-900">{fmtMoney(bk.ownerNet)}</td>
            <td className="px-6 py-3 text-right">
              <button onClick={() => deleteBooking(bk.id)} className="text-gray-300 hover:text-red-500 transition-colors"><Trash2 className="h-4 w-4" /></button>
            </td>
          </tr>
        ))}
      </SectionCard>

      {/* Expenses table */}
      <SectionCard
        title="Expenses" count={ownerExpenses.length} total={`−${fmtMoney(totalExpenses)}`}
        totalLabel="total expenses" totalClass="text-red-600"
        onAdd={() => setExpenseModal(true)} addLabel="Add expense"
        search={expSearch} onSearchChange={setExpSearch}
      >
        {ownerExpenses.length === 0 && (
          <tr><td colSpan={5} className="px-6 py-6 text-center text-gray-400 text-sm">No expenses yet</td></tr>
        )}
        {ownerExpenses.length > 0 && (
          <tr className="border-b border-gray-100">
            <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">House</th>
            <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">What for</th>
            <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">Date</th>
            <th className="px-6 py-3 text-right text-[13px] font-medium text-gray-500 border-b border-gray-100">Amount</th>
            <th className="px-6 py-3 w-10" />
          </tr>
        )}
        {ownerExpenses.map((exp) => (
          <tr key={exp.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
            <td className="px-6 py-3 text-gray-900 font-medium">
              {exp.houseName || 'General'}
              <span className="text-gray-400 font-normal ml-1 text-xs">{houses.find((h) => h.id === exp.houseId)?.region}</span>
            </td>
            <td className="px-6 py-3 text-gray-700">
              {exp.description}
              {exp.invoiceId && (
                <span className="ml-2 inline-flex items-center gap-1 rounded-md border border-gray-200/60 bg-gray-50 px-1.5 py-0.5 align-middle text-[11px] font-medium text-gray-500">
                  <FileText className="h-3 w-3" />
                  From invoice
                </span>
              )}
            </td>
            <td className="px-6 py-3 text-gray-500 text-sm">{fmtDate(exp.date)}</td>
            <td className="px-6 py-3 text-right font-semibold text-red-600">{fmtMoney(exp.amount)}</td>
            <td className="px-6 py-3 text-right">
              {exp.invoiceId ? (
                // Kept in sync with its invoice, so it's edited or removed from Invoices & Receipts
                <span title="Linked to an invoice. Edit or delete it from Invoices & Receipts." className="inline-flex text-gray-200 cursor-not-allowed">
                  <Trash2 className="h-4 w-4" />
                </span>
              ) : (
                <button onClick={() => deleteExpense(exp.id)} className="text-gray-300 hover:text-red-500 transition-colors"><Trash2 className="h-4 w-4" /></button>
              )}
            </td>
          </tr>
        ))}
      </SectionCard>

      {/* Payouts table */}
      <SectionCard
        title="Payouts sent" count={ownerPayouts.length} total={`−${fmtMoney(totalPayouts)}`}
        totalLabel="total paid out" totalClass="text-red-600"
        onAdd={() => setPayoutModal(true)} addLabel="Record payout"
        search={paySearch} onSearchChange={setPaySearch}
      >
        {ownerPayouts.length === 0 && (
          <tr><td colSpan={4} className="px-6 py-6 text-center text-gray-400 text-sm">No payouts recorded yet</td></tr>
        )}
        {ownerPayouts.length > 0 && (
          <tr className="border-b border-gray-100">
            <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">Date sent</th>
            <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">Method / note</th>
            <th className="px-6 py-3 text-right text-[13px] font-medium text-gray-500 border-b border-gray-100">Amount</th>
            <th className="px-6 py-3 w-10" />
          </tr>
        )}
        {ownerPayouts.map((pay) => (
          <tr key={pay.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
            <td className="px-6 py-3 text-gray-700">{fmtDate(pay.date)}</td>
            <td className="px-6 py-3 text-gray-600">{pay.method}</td>
            <td className="px-6 py-3 text-right font-semibold text-red-600">{fmtMoney(pay.amount)}</td>
            <td className="px-6 py-3 text-right">
              <button onClick={() => deletePayout(pay.id)} className="text-gray-300 hover:text-red-500 transition-colors"><Trash2 className="h-4 w-4" /></button>
            </td>
          </tr>
        ))}
      </SectionCard>

      <div className="bg-gray-50 border border-gray-200 rounded-xl px-5 py-4 text-sm text-gray-500">
        <strong className="text-gray-700">How outstanding is calculated:</strong> total income − total
        expenses − total payouts. A positive number is what we still owe{' '}
        <strong>{selectedOwner?.name}</strong>; it updates automatically as you add bookings, expenses
        and payouts.
      </div>

      {/* Add Booking Modal */}
      <Dialog open={bookingModal} onOpenChange={setBookingModal}>
        <DialogContent className="w-[95vw] sm:max-w-[440px] rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="font-sans text-xl font-semibold text-gray-900">Add booking</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">House</label>
              <Select value={bkForm.houseId} onValueChange={(v) => setBkForm((f) => ({ ...f, houseId: v }))}>
                <SelectTrigger className="rounded-xl border-gray-200 w-full"><SelectValue placeholder="Select house…" /></SelectTrigger>
                <SelectContent>
                  {ownerHouses.length > 0 ? (
                    ownerHouses.map((h) => (<SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>))
                  ) : (
                    <div className="px-2 py-3 text-sm text-center text-gray-500">No houses assigned to this owner</div>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Guest name</label>
              <Input value={bkForm.guest} onChange={(e) => setBkForm((f) => ({ ...f, guest: e.target.value }))} placeholder="e.g. The Smith family" className="rounded-xl border-gray-200" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Check-in</label>
                <div className="relative">
                  <Input type="date" value={bkForm.checkIn} onChange={(e) => setBkForm((f) => ({ ...f, checkIn: e.target.value }))} className="rounded-xl border-gray-200 text-gray-700 pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer appearance-none bg-transparent" />
                  <Calendar className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Check-out</label>
                <div className="relative">
                  <Input type="date" value={bkForm.checkOut} onChange={(e) => setBkForm((f) => ({ ...f, checkOut: e.target.value }))} className="rounded-xl border-gray-200 text-gray-700 pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer appearance-none bg-transparent" />
                  <Calendar className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Owner net (CAD)</label>
              <Input type="number" min="0" step="0.01" value={bkForm.ownerNet} onChange={(e) => setBkForm((f) => ({ ...f, ownerNet: e.target.value }))} placeholder="0.00" className="rounded-xl border-gray-200" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setBookingModal(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={saveBooking} disabled={!bkForm.houseId || !bkForm.guest || !bkForm.checkIn || !bkForm.checkOut || !bkForm.ownerNet} className="bg-gray-900 hover:bg-gray-800 text-white shadow-sm rounded-xl transition-colors">Add booking</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Expense Modal */}
      <Dialog open={expenseModal} onOpenChange={setExpenseModal}>
        <DialogContent className="w-[95vw] sm:max-w-[440px] rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="font-sans text-xl font-semibold text-gray-900">Add expense</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">House</label>
              <Select value={expForm.houseId} onValueChange={(v) => setExpForm((f) => ({ ...f, houseId: v }))}>
                <SelectTrigger className="rounded-xl border-gray-200 w-full"><SelectValue placeholder="Select house…" /></SelectTrigger>
                <SelectContent>
                  {ownerHouses.length > 0 ? (
                    ownerHouses.map((h) => (<SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>))
                  ) : (
                    <div className="px-2 py-3 text-sm text-center text-gray-500">No houses assigned to this owner</div>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">What for</label>
              <Input value={expForm.description} onChange={(e) => setExpForm((f) => ({ ...f, description: e.target.value }))} placeholder="e.g. BC Hydro" className="rounded-xl border-gray-200" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Date</label>
              <div className="relative">
                <Input type="date" value={expForm.date} onChange={(e) => setExpForm((f) => ({ ...f, date: e.target.value }))} className="rounded-xl border-gray-200 text-gray-700 pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer appearance-none bg-transparent" />
                <Calendar className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Amount (CAD)</label>
              <Input type="number" min="0" step="0.01" value={expForm.amount} onChange={(e) => setExpForm((f) => ({ ...f, amount: e.target.value }))} placeholder="0.00" className="rounded-xl border-gray-200" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setExpenseModal(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={saveExpense} disabled={!expForm.houseId || !expForm.description || !expForm.date || !expForm.amount} className="bg-gray-900 hover:bg-gray-800 text-white shadow-sm rounded-xl transition-colors">Add expense</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record Payout Modal */}
      <Dialog open={payoutModal} onOpenChange={setPayoutModal}>
        <DialogContent className="w-[95vw] sm:max-w-[440px] rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="font-sans text-xl font-semibold text-gray-900">Record payout to {selectedOwner?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Date sent</label>
              <div className="relative">
                <Input type="date" value={payForm.date} onChange={(e) => setPayForm((f) => ({ ...f, date: e.target.value }))} className="rounded-xl border-gray-200 text-gray-700 pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer appearance-none bg-transparent" />
                <Calendar className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Method / note</label>
              <Input value={payForm.method} onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))} placeholder="e.g. e-Transfer" className="rounded-xl border-gray-200" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Amount (CAD)</label>
              <Input type="number" min="0" step="0.01" value={payForm.amount} onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))} placeholder="0.00" className="rounded-xl border-gray-200" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPayoutModal(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={savePayout} disabled={!payForm.date || !payForm.method || !payForm.amount} className="bg-gray-900 hover:bg-gray-800 text-white shadow-sm rounded-xl transition-colors">Record payout</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
