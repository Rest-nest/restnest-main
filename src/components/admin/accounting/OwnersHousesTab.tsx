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
import { Plus, Trash2, Users, Home, Download, Search, Pencil } from 'lucide-react';
import type { AccountingOwner, AccountingHouse } from './types';
import type { useAccountingStore } from './useAccountingStore';
import { convertToCSV, downloadCSV, generateTimestamp, exportToExcel } from '../../../lib/csvUtils';

type StoreProps = ReturnType<typeof useAccountingStore>;

export function OwnersHousesTab({
  store,
  addOwner,
  updateOwner,
  deleteOwner,
  addHouse,
  updateHouse,
  deleteHouse,
  resetToSampleData,
}: StoreProps) {
  const { owners, houses, bookings } = store;

  const [ownerModal, setOwnerModal] = useState(false);
  const [houseModal, setHouseModal] = useState(false);
  const [editingOwner, setEditingOwner] = useState<AccountingOwner | null>(null);
  const [editingHouse, setEditingHouse] = useState<AccountingHouse | null>(null);
  const [ownerSearch, setOwnerSearch] = useState('');
  const [houseSearch, setHouseSearch] = useState('');
  const [ownerPage, setOwnerPage] = useState(1);
  const OWNERS_PER_PAGE = 20;
  const [ownerForm, setOwnerForm] = useState({ name: '', contact: '' });
  const [houseForm, setHouseForm] = useState({ name: '', region: '', ownerId: '' });

  const filteredOwners = useMemo(() => {
    return owners.filter((o) => !ownerSearch || o.name.toLowerCase().includes(ownerSearch.toLowerCase()));
  }, [owners, ownerSearch]);

  const totalOwnerPages = Math.ceil(filteredOwners.length / OWNERS_PER_PAGE) || 1;
  const paginatedOwners = useMemo(() => {
    return filteredOwners.slice((ownerPage - 1) * OWNERS_PER_PAGE, ownerPage * OWNERS_PER_PAGE);
  }, [filteredOwners, ownerPage]);

  // Reset to page 1 when search changes
  React.useEffect(() => {
    setOwnerPage(1);
  }, [ownerSearch]);

  const filteredHouses = useMemo(() => {
    return houses.filter((h) => !houseSearch || h.name.toLowerCase().includes(houseSearch.toLowerCase()) || h.region.toLowerCase().includes(houseSearch.toLowerCase()));
  }, [houses, houseSearch]);

  const [housePage, setHousePage] = useState(1);
  const HOUSES_PER_PAGE = 20;
  const totalHousePages = Math.ceil(filteredHouses.length / HOUSES_PER_PAGE) || 1;
  const paginatedHouses = useMemo(() => {
    return filteredHouses.slice((housePage - 1) * HOUSES_PER_PAGE, housePage * HOUSES_PER_PAGE);
  }, [filteredHouses, housePage]);

  // Reset to page 1 when search changes
  React.useEffect(() => {
    setHousePage(1);
  }, [houseSearch]);

  function openAddOwner() {
    setEditingOwner(null);
    setOwnerForm({ name: '', contact: '' });
    setOwnerModal(true);
  }

  function openEditOwner(owner: AccountingOwner) {
    setEditingOwner(owner);
    setOwnerForm({ name: owner.name, contact: owner.contact || '' });
    setOwnerModal(true);
  }

  function saveOwner() {
    if (!ownerForm.name.trim()) return;
    if (editingOwner) {
      updateOwner(editingOwner.id, {
        name: ownerForm.name.trim(),
        contact: ownerForm.contact.trim() || undefined,
      });
    } else {
      addOwner({ name: ownerForm.name.trim(), contact: ownerForm.contact.trim() || undefined });
    }
    setOwnerForm({ name: '', contact: '' });
    setEditingOwner(null);
    setOwnerModal(false);
  }

  function openAddHouse() {
    setEditingHouse(null);
    setHouseForm({ name: '', region: '', ownerId: '' });
    setHouseModal(true);
  }

  function openEditHouse(house: AccountingHouse) {
    setEditingHouse(house);
    setHouseForm({ name: house.name, region: house.region, ownerId: house.ownerId });
    setHouseModal(true);
  }

  function saveHouse() {
    if (!houseForm.name.trim() || !houseForm.ownerId) return;
    if (editingHouse) {
      updateHouse(editingHouse.id, {
        name: houseForm.name.trim(),
        region: houseForm.region.trim(),
        ownerId: houseForm.ownerId,
      });
    } else {
      addHouse({ name: houseForm.name.trim(), region: houseForm.region.trim(), ownerId: houseForm.ownerId });
    }
    setHouseForm({ name: '', region: '', ownerId: '' });
    setEditingHouse(null);
    setHouseModal(false);
  }

  function houseCountForOwner(ownerId: string) {
    return houses.filter((h) => h.ownerId === ownerId).length;
  }

  function bookingCountForHouse(houseId: string) {
    return bookings.filter((b) => b.houseId === houseId).length;
  }

  function ownerNameForHouse(ownerId: string) {
    return owners.find((o) => o.id === ownerId)?.name ?? '—';
  }

  function totalOwnerIncome(ownerId: string) {
    const ownerHouseIds = houses.filter((h) => h.ownerId === ownerId).map((h) => h.id);
    return bookings.filter((b) => ownerHouseIds.includes(b.houseId)).reduce((s, b) => s + b.ownerNet, 0);
  }

  const handleExportOwners = () => {
    const data = filteredOwners.map((o) => ({
      'Owner ID': o.id, Name: o.name, Contact: o.contact || '—',
      'Houses Owned': houseCountForOwner(o.id),
      'Total Income': totalOwnerIncome(o.id),
    }));
    exportToExcel(data, generateTimestamp('owners', 'xlsx'));
  };

  const handleExportHouses = () => {
    const data = filteredHouses.map((h) => ({
      'House ID': h.id, House: h.name, Region: h.region,
      'Owner Name': ownerNameForHouse(h.ownerId),
      Bookings: bookingCountForHouse(h.id),
    }));
    exportToExcel(data, generateTimestamp('houses', 'xlsx'));
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold font-sans text-gray-900 tracking-tight">Owners &amp; Houses</h2>
        <p className="text-[13px] text-gray-500 mt-1.5 max-w-xl leading-relaxed">
          Set up the owners you manage for and the houses each one owns. Bookings and expenses attach
          to a house, which is how they roll up to the right owner.
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)]">
          <div className="flex items-center gap-2 text-[13px] text-gray-500 font-medium mb-2">
            <Users className="h-4 w-4 text-gray-400" />
            Owners
          </div>
          <div className="text-2xl font-bold text-gray-900">{owners.length}</div>
        </div>
        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)]">
          <div className="flex items-center gap-2 text-[13px] text-gray-500 font-medium mb-2">
            <Home className="h-4 w-4 text-gray-400" />
            Houses
          </div>
          <div className="text-2xl font-bold text-gray-900">{houses.length}</div>
        </div>
        <div className="col-span-2 sm:col-span-1 bg-white border border-gray-200/75 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)]">
          <div className="flex items-center gap-2 text-[13px] text-gray-500 font-medium mb-2">
            <Users className="h-4 w-4 text-gray-400" />
            Avg houses/owner
          </div>
          <div className="text-2xl font-bold text-gray-900">
            {owners.length > 0 ? (houses.length / owners.length).toFixed(1) : '0'}
          </div>
        </div>
      </div>

      {/* Owners table */}
      <div className="bg-white border border-gray-200/75 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
        <div className="px-4 sm:px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-gray-50 rounded-lg border border-gray-200/60"><Users className="h-4 w-4 text-gray-500" /></div>
            <h3 className="font-semibold text-gray-900">Owners</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto justify-between sm:justify-end">
            <div className="relative w-full sm:w-auto mb-1 sm:mb-0">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <input
                value={ownerSearch}
                onChange={(e) => setOwnerSearch(e.target.value)}
                placeholder="Search owners..."
                className="pl-8 pr-3 py-1.5 text-[13px] border border-gray-200/75 rounded-lg bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gray-200/50 w-full sm:w-44 transition-colors shadow-inner"
              />
            </div>
            <button onClick={handleExportOwners} className="flex-1 sm:flex-none justify-center sm:justify-start items-center gap-1.5 text-[13px] text-gray-700 hover:text-gray-900 font-medium px-3 py-1.5 rounded-lg border border-gray-200/75 bg-white hover:bg-gray-50 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors flex">
              <Download className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              Export Excel
            </button>
            <button onClick={openAddOwner} className="flex-1 sm:flex-none justify-center sm:justify-start items-center gap-1.5 text-[13px] text-gray-700 hover:text-gray-900 font-medium px-3 py-1.5 rounded-lg border border-gray-200/75 bg-white hover:bg-gray-50 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors flex">
              <Plus className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              Add owner
            </button>
          </div>
        </div>
        <div className="overflow-x-auto w-full light-scrollbar">
          <table className="w-full text-sm min-w-[600px]">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">Name</th>
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">Contact</th>
                <th className="px-6 py-3 text-center text-[13px] font-medium text-gray-500 border-b border-gray-100">Houses</th>
                <th className="px-6 py-3 text-center text-[13px] font-medium text-gray-500 border-b border-gray-100">Total Income</th>
                <th className="px-6 py-3 w-24" />
              </tr>
            </thead>
            <tbody>
              {paginatedOwners.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-gray-400">
                    {ownerSearch ? 'No owners match your search.' : 'No owners yet — add one above.'}
                  </td>
                </tr>
              )}
              {paginatedOwners.map((owner) => (
                <tr key={owner.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-4 font-medium text-gray-900">{owner.name}</td>
                  <td className="px-6 py-4 text-gray-500">{owner.contact || '—'}</td>
                  <td className="px-6 py-4 text-center">
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-gold/15 text-dark font-semibold text-sm">
                      {houseCountForOwner(owner.id)}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-center font-medium text-gray-700">
                    ${totalOwnerIncome(owner.id).toLocaleString('en-CA', { minimumFractionDigits: 0 })}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEditOwner(owner)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => { if (confirm(`Remove ${owner.name}? This won't delete their houses or bookings.`)) deleteOwner(owner.id); }}
                        className="p-1.5 rounded-lg hover:bg-red-50 text-gray-300 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {/* Pagination Controls */}
        <div className="px-4 sm:px-5 py-3 border-t border-gray-100 flex items-center justify-between bg-gray-50/50">
          <span className="text-sm text-gray-500">
            Showing <span className="font-medium text-gray-900">{filteredOwners.length > 0 ? (ownerPage - 1) * OWNERS_PER_PAGE + 1 : 0}</span> to <span className="font-medium text-gray-900">{Math.min(ownerPage * OWNERS_PER_PAGE, filteredOwners.length)}</span> of <span className="font-medium text-gray-900">{filteredOwners.length}</span> owners
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setOwnerPage(p => Math.max(1, p - 1))}
              disabled={ownerPage === 1}
              className="h-8 rounded-lg shadow-sm border-gray-200/75"
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setOwnerPage(p => Math.min(totalOwnerPages, p + 1))}
              disabled={ownerPage === totalOwnerPages}
              className="h-8 rounded-lg shadow-sm border-gray-200/75"
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {/* Houses table */}
      <div className="bg-white border border-gray-200/75 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.02)] mt-8">
        <div className="px-4 sm:px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-gray-50 rounded-lg border border-gray-200/60"><Home className="h-4 w-4 text-gray-500" /></div>
            <h3 className="font-semibold text-gray-900">Houses</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto justify-between sm:justify-end">
            <div className="relative w-full sm:w-auto mb-1 sm:mb-0">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <input
                value={houseSearch}
                onChange={(e) => setHouseSearch(e.target.value)}
                placeholder="Search houses..."
                className="pl-8 pr-3 py-1.5 text-[13px] border border-gray-200/75 rounded-lg bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gray-200/50 w-full sm:w-44 transition-colors shadow-inner"
              />
            </div>
            <button onClick={handleExportHouses} className="flex-1 sm:flex-none justify-center sm:justify-start items-center gap-1.5 text-[13px] text-gray-700 hover:text-gray-900 font-medium px-3 py-1.5 rounded-lg border border-gray-200/75 bg-white hover:bg-gray-50 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors flex">
              <Download className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              Export Excel
            </button>
            <button onClick={openAddHouse} className="flex-1 sm:flex-none justify-center sm:justify-start items-center gap-1.5 text-[13px] text-gray-700 hover:text-gray-900 font-medium px-3 py-1.5 rounded-lg border border-gray-200/75 bg-white hover:bg-gray-50 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors flex">
              <Plus className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              Add house
            </button>
          </div>
        </div>
        <div className="overflow-x-auto w-full light-scrollbar">
          <table className="w-full text-sm min-w-[600px]">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">House</th>
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">Region</th>
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 border-b border-gray-100">Owner</th>
                <th className="px-6 py-3 text-center text-[13px] font-medium text-gray-500 border-b border-gray-100">Bookings</th>
                <th className="px-6 py-3 w-24" />
              </tr>
            </thead>
            <tbody>
              {paginatedHouses.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-gray-400">
                    {houseSearch ? 'No houses match your search.' : 'No houses yet — add one above.'}
                  </td>
                </tr>
              )}
              {paginatedHouses.map((house) => (
                <tr key={house.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-4 font-medium text-gray-900">{house.name}</td>
                  <td className="px-6 py-4 text-gray-500">{house.region}</td>
                  <td className="px-6 py-4 text-gray-700">{ownerNameForHouse(house.ownerId)}</td>
                  <td className="px-6 py-4 text-center">
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-blue-50 text-blue-700 font-semibold text-sm">
                      {bookingCountForHouse(house.id)}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEditHouse(house)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => { if (confirm(`Remove ${house.name}?`)) deleteHouse(house.id); }}
                        className="p-1.5 rounded-lg hover:bg-red-50 text-gray-300 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {/* Pagination Controls for Houses */}
        <div className="px-4 sm:px-5 py-3 border-t border-gray-100 flex items-center justify-between bg-gray-50/50">
          <span className="text-sm text-gray-500">
            Showing <span className="font-medium text-gray-900">{filteredHouses.length > 0 ? (housePage - 1) * HOUSES_PER_PAGE + 1 : 0}</span> to <span className="font-medium text-gray-900">{Math.min(housePage * HOUSES_PER_PAGE, filteredHouses.length)}</span> of <span className="font-medium text-gray-900">{filteredHouses.length}</span> houses
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setHousePage(p => Math.max(1, p - 1))}
              disabled={housePage === 1}
              className="h-8 rounded-lg shadow-sm border-gray-200/75"
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setHousePage(p => Math.min(totalHousePages, p + 1))}
              disabled={housePage === totalHousePages}
              className="h-8 rounded-lg shadow-sm border-gray-200/75"
            >
              Next
            </Button>
          </div>
        </div>
      </div>


      {/* Add/Edit Owner Modal */}
      <Dialog open={ownerModal} onOpenChange={setOwnerModal}>
        <DialogContent className="w-[95vw] sm:max-w-[400px] rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-sans text-xl font-semibold text-gray-900">{editingOwner ? 'Edit owner' : 'Add owner'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Name</label>
              <Input value={ownerForm.name} onChange={(e) => setOwnerForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. D. Roy" className="rounded-xl border-gray-200" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Contact <span className="text-gray-400 font-normal">optional</span></label>
              <Input value={ownerForm.contact} onChange={(e) => setOwnerForm((f) => ({ ...f, contact: e.target.value }))} placeholder="e.g. email or phone" className="rounded-xl border-gray-200" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setOwnerModal(false); setEditingOwner(null); }} className="rounded-xl">Cancel</Button>
            <Button onClick={saveOwner} disabled={!ownerForm.name.trim()} className="bg-gray-900 hover:bg-gray-800 text-white shadow-sm rounded-xl transition-colors">
              {editingOwner ? 'Save' : 'Add owner'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add/Edit House Modal */}
      <Dialog open={houseModal} onOpenChange={setHouseModal}>
        <DialogContent className="w-[95vw] sm:max-w-[400px] rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-sans text-xl font-semibold text-gray-900">{editingHouse ? 'Edit house' : 'Add house'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">House name</label>
              <Input value={houseForm.name} onChange={(e) => setHouseForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. The Cedar House" className="rounded-xl border-gray-200" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Region / city</label>
              <Input value={houseForm.region} onChange={(e) => setHouseForm((f) => ({ ...f, region: e.target.value }))} placeholder="e.g. Whistler" className="rounded-xl border-gray-200" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Owner</label>
              <Select value={houseForm.ownerId} onValueChange={(v) => setHouseForm((f) => ({ ...f, ownerId: v }))}>
                <SelectTrigger className="rounded-xl border-gray-200">
                  <SelectValue placeholder="Select owner…" />
                </SelectTrigger>
                <SelectContent>
                  {owners.map((o) => (
                    <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setHouseModal(false); setEditingHouse(null); }} className="rounded-xl">Cancel</Button>
            <Button onClick={saveHouse} disabled={!houseForm.name.trim() || !houseForm.ownerId} className="bg-gray-900 hover:bg-gray-800 text-white shadow-sm rounded-xl transition-colors">
              {editingHouse ? 'Save' : 'Add house'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
