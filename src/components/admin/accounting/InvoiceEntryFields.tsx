import React from 'react';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Calendar } from 'lucide-react';
import type { AccountingHouse, AccountingOwner } from './types';
import { GENERAL_HOUSE, housesOfOwner, type InvoiceFormState } from './invoiceForm';

interface InvoiceEntryFieldsProps {
  value: InvoiceFormState;
  onChange: (patch: Partial<InvoiceFormState>) => void;
  owners: AccountingOwner[];
  houses: AccountingHouse[];
  /** Inline "add new owner" control, shown under the owner select. */
  ownerExtra?: React.ReactNode;
  /** Inline "add new house" control, shown under the house select. */
  houseExtra?: React.ReactNode;
}

/**
 * The fields that describe one invoice: who it belongs to, vendor, description,
 * date, amount and the bookkeeper note. Used for the first invoice of an upload
 * and for every extra invoice that shares the same file.
 */
export function InvoiceEntryFields({ value, onChange, owners, houses, ownerExtra, houseExtra }: InvoiceEntryFieldsProps) {
  const ownerHouses = housesOfOwner(houses, value.ownerId);

  return (
    <>
      {/* Business / Owner toggle */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          This expense is…
        </label>
        <div className="flex rounded-xl border border-gray-200 overflow-hidden">
          <button
            type="button"
            onClick={() => onChange({ type: 'business', ownerId: '', houseId: '' })}
            className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
              value.type === 'business'
                ? 'bg-gray-900 text-white shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                : 'bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-900 shadow-sm border border-gray-200/50'
            }`}
          >
            Business
          </button>
          <button
            type="button"
            onClick={() => onChange({ type: 'owner' })}
            className={`flex-1 py-2.5 text-sm font-medium transition-colors border-l border-gray-200 ${
              value.type === 'owner'
                ? 'bg-gray-900 text-white shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                : 'bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-900 shadow-sm border border-gray-200/50'
            }`}
          >
            An owner&apos;s
          </button>
        </div>
      </div>

      {/* Owner + house */}
      {value.type === 'owner' && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Which owner?{' '}
            <span className="text-gray-400 font-normal">required for owner expenses</span>
          </label>
          <Select
            value={value.ownerId}
            onValueChange={(v) => onChange({ ownerId: v, houseId: '' })}
          >
            <SelectTrigger className="w-full rounded-xl border-gray-200">
              <SelectValue placeholder="Select owner…" />
            </SelectTrigger>
            <SelectContent>
              {owners.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {ownerExtra}
          {value.ownerId && (
            <div className="mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Which house?{' '}
                <span className="text-gray-400 font-normal">
                  {ownerHouses.length > 0
                    ? `this owner has ${ownerHouses.length} house${ownerHouses.length > 1 ? 's' : ''}`
                    : 'no houses registered for this owner yet'}
                </span>
              </label>
              <Select
                value={value.houseId}
                onValueChange={(v) => onChange({ houseId: v })}
              >
                <SelectTrigger className="w-full rounded-xl border-gray-200">
                  <SelectValue placeholder="Select house…" />
                </SelectTrigger>
                <SelectContent>
                  {ownerHouses.map((h) => (
                    <SelectItem key={h.id} value={h.id}>
                      {h.name}{h.region ? ` — ${h.region}` : ''}
                    </SelectItem>
                  ))}
                  <SelectItem value={GENERAL_HOUSE}>General — no specific house</SelectItem>
                </SelectContent>
              </Select>
              {houseExtra}
            </div>
          )}
        </div>
      )}

      {/* Vendor */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Vendor</label>
        <Input
          value={value.vendor}
          onChange={(e) => onChange({ vendor: e.target.value })}
          placeholder="e.g. Home Depot"
          className="rounded-xl border-gray-200"
        />
      </div>

      {/* Description */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Description</label>
        <Input
          value={value.description}
          onChange={(e) => onChange({ description: e.target.value })}
          placeholder="e.g. bathroom fixtures"
          className="rounded-xl border-gray-200"
        />
      </div>

      {/* Date */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Date</label>
        <div className="relative">
          <Input
            type="date"
            value={value.date}
            onChange={(e) => onChange({ date: e.target.value })}
            className="rounded-xl border-gray-200 text-gray-700 pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer appearance-none bg-transparent"
          />
          <Calendar className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
        </div>
      </div>

      {/* Amount */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Amount (CAD)</label>
        <Input
          type="number"
          min="0"
          step="0.01"
          value={value.amount}
          onChange={(e) => onChange({ amount: e.target.value })}
          placeholder="0.00"
          className="rounded-xl border-gray-200"
        />
      </div>

      {/* Bookkeeper note */}
      {import.meta.env.VITE_ENABLE_INVOICE_PAYMENT_METHOD === 'true' && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">How was it paid?</label>
          <Input
            value={value.paymentMethod}
            onChange={(e) => onChange({ paymentMethod: e.target.value })}
            placeholder="e.g. bank transfer, credit card, cash"
            maxLength={250}
            className="rounded-xl border-gray-200"
          />
        </div>
      )}

      {/* Bookkeeper note */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Note for bookkeeper{' '}
          <span className="text-gray-400 font-normal">optional</span>
        </label>
        <Input
          value={value.note}
          onChange={(e) => onChange({ note: e.target.value })}
          className="rounded-xl border-gray-200"
        />
      </div>
    </>
  );
}
