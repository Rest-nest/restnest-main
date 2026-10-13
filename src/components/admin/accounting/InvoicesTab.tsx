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
import { Plus, Search, Trash2, Upload, Download, Cloud, Loader2, ExternalLink, RefreshCw, Sheet } from 'lucide-react';
import type { InvoiceItem } from './types';
import type { useAccountingStore } from './useAccountingStore';
import { InvoiceEntryFields } from './InvoiceEntryFields';
import { InvoiceRow } from './InvoiceRow';
import { InvoiceGroupCard } from './InvoiceGroupCard';
import { InvoiceFilePreview } from './InvoiceFilePreview';
import { fmtDate, fmtMoney, groupInvoices, invoiceFileKind } from './invoiceDisplay';
import {
  GENERAL_HOUSE,
  emptyInvoiceForm,
  isInvoiceEntryValid,
  type InvoiceFormState,
} from './invoiceForm';
import { convertToCSV, downloadCSV, generateTimestamp, exportToExcel } from '../../../lib/csvUtils';
import { supabase } from '../../../lib/supabase';
import { isConnected, uploadFile, ensureFolder } from '../../../lib/googleDrive';
import { useInvoiceSheetSync } from './useInvoiceSheetSync';

type StoreProps = ReturnType<typeof useAccountingStore>;

function Chip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-all duration-200 ${
        active
          ? 'bg-gray-900 text-white shadow-sm'
          : 'bg-white border border-gray-200/75 text-gray-600 hover:bg-gray-50 hover:text-gray-900 shadow-[0_1px_2px_rgba(0,0,0,0.02)]'
      }`}
    >
      {label}
    </button>
  );
}

export function InvoicesTab({ store, addInvoice, addInvoiceGroup, updateInvoice, deleteInvoice, addOwner, addHouse }: StoreProps) {
  const { invoices, owners, houses } = store;

  const [filter, setFilter] = useState<'all' | 'todo' | 'done' | 'business' | 'owner'>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<InvoiceFormState>(emptyInvoiceForm);
  // More invoices paid together in the same payment. Each can have its own file;
  // without one it uses the first invoice's file (one receipt covering several invoices).
  const [extraForms, setExtraForms] = useState<InvoiceFormState[]>([]);
  const [extraFiles, setExtraFiles] = useState<(File | null)[]>([]);
  const [sharedPaymentTotal, setSharedPaymentTotal] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [syncToDrive, setSyncToDrive] = useState(true);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [driveFolderLink, setDriveFolderLink] = useState<string | null>(null);
  const [viewingInvoice, setViewingInvoice] = useState<InvoiceItem | null>(null);
  const [addingOwner, setAddingOwner] = useState(false);
  const [newOwnerName, setNewOwnerName] = useState('');
  const [savingOwner, setSavingOwner] = useState(false);
  const [addingHouse, setAddingHouse] = useState(false);
  const [newHouseName, setNewHouseName] = useState('');
  const [newHouseRegion, setNewHouseRegion] = useState('');
  const [savingHouse, setSavingHouse] = useState(false);

  const driveConnected = isConnected();
  const { status: sheetStatus, syncNow: syncInvoiceLog } = useInvoiceSheetSync(invoices, driveConnected);

  const filtered = useMemo(() => {
    let list = invoices;
    if (filter === 'todo') list = list.filter((i) => i.status === 'todo');
    else if (filter === 'done') list = list.filter((i) => i.status === 'done');
    else if (filter === 'business') list = list.filter((i) => i.type === 'business');
    else if (filter === 'owner') list = list.filter((i) => i.type === 'owner');
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (i) =>
          i.vendor.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          (i.note || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [invoices, filter, search]);

  const listItems = useMemo(() => groupInvoices(filtered), [filtered]);

  const todoCount = invoices.filter((i) => i.status === 'todo').length;
  const doneCount = invoices.filter((i) => i.status === 'done').length;
  const syncedCount = invoices.filter((i) => i.googleDriveFileId).length;

  function openAdd() {
    setEditingId(null);
    setSelectedFile(null);
    setSyncToDrive(true);
    setForm(emptyInvoiceForm());
    setExtraForms([]);
    setExtraFiles([]);
    setSharedPaymentTotal('');
    setAddingOwner(false);
    setNewOwnerName('');
    setAddingHouse(false);
    setNewHouseName('');
    setNewHouseRegion('');
    setModalOpen(true);
  }

  async function handleAddOwnerInline() {
    const name = newOwnerName.trim();
    if (!name) return;
    setSavingOwner(true);
    try {
      const created = await addOwner({ name });
      if (created) {
        setForm((f) => ({ ...f, ownerId: created.id, houseId: '' }));
        setAddingOwner(false);
        setNewOwnerName('');
      }
    } finally {
      setSavingOwner(false);
    }
  }

  async function handleAddHouseInline() {
    const name = newHouseName.trim();
    if (!name || !form.ownerId) return;
    setSavingHouse(true);
    try {
      const created = await addHouse({ name, region: newHouseRegion.trim(), ownerId: form.ownerId });
      if (created) {
        setForm((f) => ({ ...f, houseId: created.id }));
        setAddingHouse(false);
        setNewHouseName('');
        setNewHouseRegion('');
      }
    } finally {
      setSavingHouse(false);
    }
  }

  function openEdit(inv: InvoiceItem) {
    setViewingInvoice(null);
    setEditingId(inv.id);
    setSelectedFile(null);
    setExtraForms([]);
    setExtraFiles([]);
    setSharedPaymentTotal('');
    setSyncToDrive(inv.googleDriveSync ?? true);
    setForm({
      vendor: inv.vendor,
      description: inv.description,
      date: inv.date,
      amount: inv.amount.toString(),
      type: inv.type,
      ownerId: inv.ownerId || '',
      // Old invoices have no house; treat them as "general" so editing doesn't force a choice.
      houseId: inv.houseId || (inv.type === 'owner' ? GENERAL_HOUSE : ''),
      note: inv.note || '',
      paymentMethod: inv.paymentMethod || '',
      status: inv.status,
    });
    setModalOpen(true);
  }

  async function syncInvoiceToDrive(inv: InvoiceItem): Promise<boolean> {
    if (!inv.fileUrl) return false;
    try {
      const response = await fetch(inv.fileUrl);
      if (!response.ok) throw new Error('The invoice file could not be downloaded.');
      const blob = await response.blob();
      const file = new File([blob], inv.fileName || `invoice-${inv.id}.pdf`, { type: blob.type });
      const driveFile = await uploadFile(file);
      const saved = await updateInvoice(inv.id, {
        googleDriveFileId: driveFile.id,
        googleDriveLink: driveFile.webViewLink,
        googleDriveSync: true,
        lastSyncedToDrive: new Date().toISOString(),
      });
      return saved;
    } catch {
      return false;
    }
  }

  async function handleSyncToDrive(inv: InvoiceItem) {
    setSyncingId(inv.id);
    try {
      const ok = await syncInvoiceToDrive(inv);
      if (ok) setDriveFolderLink(null);
      else alert('Failed to sync to Google Drive. Make sure you are connected and try again.');
    } finally {
      setSyncingId(null);
    }
  }

  type FileFields = Pick<InvoiceItem, 'fileUrl' | 'fileName' | 'googleDriveSync' | 'googleDriveFileId' | 'googleDriveLink' | 'lastSyncedToDrive'>;

  /** Uploads one file to storage (and Drive when enabled) and returns the invoice file fields. */
  async function uploadInvoiceFile(file: File): Promise<FileFields> {
    let fileUrl: string;
    let googleDriveFileId: string | undefined;
    let googleDriveLink: string | undefined;
    try {
      const fileExt = file.name.split('.').pop();
      const safeName = `${crypto.randomUUID()}.${fileExt}`;
      const filePath = `accounting-invoices/${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from('stoarge')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from('stoarge')
        .getPublicUrl(filePath);

      fileUrl = urlData.publicUrl;

      if (syncToDrive && isConnected()) {
        try {
          const driveFile = await uploadFile(file);
          googleDriveFileId = driveFile.id;
          googleDriveLink = driveFile.webViewLink;
        } catch (driveErr) {
          console.warn('Google Drive upload failed, file saved to Supabase only:', driveErr);
        }
      }
    } catch (err) {
      console.error('Storage upload failed:', err);
      throw new Error('The invoice file could not be uploaded. Please try again.');
    }
    return {
      fileUrl,
      fileName: file.name,
      googleDriveSync: syncToDrive && !!googleDriveFileId,
      googleDriveFileId,
      googleDriveLink,
      lastSyncedToDrive: googleDriveFileId ? new Date().toISOString() : undefined,
    };
  }

  async function handleSave() {
    if (uploading || !isFormValid) return;
    setUploading(true);

    const buildPayload = (entry: InvoiceFormState, fileFields: FileFields, groupId?: string): Partial<InvoiceItem> => {
      const owner = owners.find((o) => o.id === entry.ownerId);
      const isRealHouse = entry.type === 'owner' && entry.houseId && entry.houseId !== GENERAL_HOUSE;
      const house = isRealHouse ? houses.find((h) => h.id === entry.houseId) : undefined;
      return {
        vendor: entry.vendor.trim(),
        description: entry.description.trim(),
        date: entry.date,
        amount: Number(entry.amount),
        type: entry.type,
        ownerId: entry.type === 'owner' ? entry.ownerId : undefined,
        ownerName: entry.type === 'owner' ? owner?.name : undefined,
        houseId: house?.id,
        houseName: house?.name,
        note: entry.note.trim(),
        ...(import.meta.env.VITE_ENABLE_INVOICE_PAYMENT_METHOD === 'true' ? { paymentMethod: entry.paymentMethod.trim() } : {}),
        status: entry.status,
        createdBy: 'Aseel',
        ...fileFields,
        ...(groupId ? { groupId } : {}),
      };
    };

    try {
      if (editingId) {
        const current = invoices.find((i) => i.id === editingId);
        if (!current) throw new Error('This invoice is no longer available.');
        const fileFields: FileFields = selectedFile
          ? await uploadInvoiceFile(selectedFile)
          : { fileUrl: current?.fileUrl, fileName: current?.fileName, googleDriveSync: syncToDrive };
        const patch = buildPayload(form, fileFields);
        delete patch.createdBy;
        const saved = await updateInvoice(editingId, patch);
        if (!saved) throw new Error('The invoice could not be saved. Your changes are still in this form.');
        if (selectedFile && syncToDrive && !fileFields.googleDriveFileId) {
          alert('Invoice saved with the new file. Google Drive was not synced; connect Drive and use Sync to Drive to upload the replacement.');
        }
      } else {
        const firstFile: FileFields = selectedFile
          ? await uploadInvoiceFile(selectedFile)
          : { fileUrl: undefined, fileName: undefined, googleDriveSync: syncToDrive };
        // Invoices saved together are paid together: one group, shown as one entry
        const groupId = extraForms.length > 0 ? crypto.randomUUID() : undefined;

        const entries: Omit<InvoiceItem, 'id'>[] = [buildPayload(form, firstFile, groupId) as Omit<InvoiceItem, 'id'>];
        for (let i = 0; i < extraForms.length; i++) {
          const ownFile = extraFiles[i];
          const fileFields = ownFile ? await uploadInvoiceFile(ownFile) : firstFile;
          entries.push(buildPayload(extraForms[i], fileFields, groupId) as Omit<InvoiceItem, 'id'>);
        }
        if (entries.length > 1) await addInvoiceGroup(entries);
        else await addInvoice(entries[0]);
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not save invoices. Please try again.');
      return;
    } finally {
      setUploading(false);
    }

    setSelectedFile(null);
    setExtraForms([]);
    setExtraFiles([]);
    setModalOpen(false);
  }

  function toggleStatus(inv: InvoiceItem) {
    updateInvoice(inv.id, { status: inv.status === 'done' ? 'todo' : 'done' });
  }

  async function handleOpenDriveFolder() {
    try {
      const folderId = await ensureFolder();
      setDriveFolderLink(`https://drive.google.com/drive/folders/${folderId}`);
      window.open(`https://drive.google.com/drive/folders/${folderId}`, '_blank');
    } catch {
      alert('Could not open Drive folder. Make sure you are connected.');
    }
  }

  async function handleOpenInvoiceLog() {
    // Open the tab now (inside the click) so the browser doesn't block it as a popup
    const tab = window.open('', '_blank');
    const url = await syncInvoiceLog();
    if (url && tab) {
      tab.location.href = url;
    } else {
      tab?.close();
      if (!url) alert('Could not open the invoice log sheet. Make sure Drive is connected and the Google Sheets API is enabled.');
    }
  }

  const handleExportCSV = () => {
    const dataToExport = invoices.map((inv) => ({
      'Invoice ID': inv.id,
      Vendor: inv.vendor,
      Description: inv.description,
      Date: inv.date,
      Amount: inv.amount,
      Type: inv.type,
      'Owner Name': inv.ownerName || '',
      House: inv.houseName || '',
      Note: inv.note || '',
      'How was it paid': inv.paymentMethod || '',
      Status: inv.status === 'done' ? 'Done' : 'To do',
      'Created By': inv.createdBy,
      'File Name': inv.fileName || '',
      'Synced to Google Drive': inv.googleDriveFileId ? 'Yes' : inv.googleDriveSync ? 'Flagged' : 'No',
      'Drive Link': inv.googleDriveLink || '',
    }));
    exportToExcel(dataToExport, generateTimestamp('invoices', 'xlsx'));
  };

  const entryCount = 1 + extraForms.length;
  const allocatedCents = [form, ...extraForms].reduce((sum, entry) => sum + Math.round((Number(entry.amount) || 0) * 100), 0);
  const expectedCents = sharedPaymentTotal.trim() ? Math.round(Number(sharedPaymentTotal) * 100) : null;
  const paymentSplitMatches = extraForms.length === 0 || expectedCents === null || (Number.isFinite(expectedCents) && expectedCents > 0 && allocatedCents === expectedCents);

  const isFormValid =
    isInvoiceEntryValid(form, houses) && extraForms.every((entry) => isInvoiceEntryValid(entry, houses)) && paymentSplitMatches;

  function addExtraInvoice() {
    // Same vendor and date by default — the usual case is several invoices paid to one vendor
    setExtraForms((list) => [
      ...list,
      { ...emptyInvoiceForm(), vendor: form.vendor, date: form.date, paymentMethod: form.paymentMethod },
    ]);
    setExtraFiles((list) => [...list, null]);
  }

  function updateExtraInvoice(index: number, patch: Partial<InvoiceFormState>) {
    setExtraForms((list) => list.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
  }

  function setExtraFile(index: number, file: File | null) {
    setExtraFiles((list) => list.map((f, i) => (i === index ? file : f)));
  }

  function removeExtraInvoice(index: number) {
    setExtraForms((list) => list.filter((_, i) => i !== index));
    setExtraFiles((list) => list.filter((_, i) => i !== index));
  }

  function renderInvoiceRow(inv: InvoiceItem, nested: boolean) {
    return (
      <InvoiceRow
        inv={inv}
        nested={nested}
        driveConnected={driveConnected}
        syncing={syncingId === inv.id}
        onView={() => setViewingInvoice(inv)}
        onSyncToDrive={() => handleSyncToDrive(inv)}
        onToggleStatus={() => toggleStatus(inv)}
        onEdit={() => openEdit(inv)}
        onDelete={() => { if (confirm('Delete this invoice?')) deleteInvoice(inv.id); }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-sans text-gray-900 tracking-tight">Invoices &amp; Receipts</h2>
          <p className="text-[13px] text-gray-500 mt-1.5 max-w-lg leading-relaxed">
            Upload a photo of any invoice or receipt, tag it as a business expense or an owner's
            personal expense, and the bookkeeper works through the list, marking each one done once
            it's entered in QuickBooks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto shrink-0 [&>*]:flex-1 sm:[&>*]:flex-none">
          {isConnected() && (
            <Button
              onClick={handleOpenDriveFolder}
              variant="outline"
              className="flex items-center gap-2 rounded-xl border-gray-200/75 bg-white text-gray-700 hover:bg-gray-50 hover:text-gray-900 text-[13px] font-medium h-9 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5 text-gray-400" />
              Open Drive Folder
            </Button>
          )}
          <Button
            onClick={handleExportCSV}
            variant="outline"
            className="flex items-center gap-2 rounded-xl border-gray-200/75 bg-white text-gray-700 hover:bg-gray-50 hover:text-gray-900 text-[13px] font-medium h-9 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors"
          >
            <Download className="h-3.5 w-3.5 text-gray-400" />
            Download Excel
          </Button>
          <Button
            onClick={openAdd}
            className="shrink-0 bg-gray-900 hover:bg-gray-800 text-white flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.05)] h-9 transition-colors"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Invoice
          </Button>
        </div>
      </div>

      {isConnected() && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
          <div className="flex items-center gap-2 font-medium">
            <Cloud className="h-4 w-4 text-emerald-500" />
            Google Drive connected
          </div>
          <span className="text-emerald-500 hidden sm:inline">·</span>
          <span className="opacity-80">{syncedCount} of {invoices.length} invoices synced to Drive</span>
          {sheetStatus.state !== 'idle' && <span className="text-emerald-500 hidden sm:inline">·</span>}
          {sheetStatus.state === 'syncing' && (
            <span className="flex items-center gap-1 opacity-80">
              <Loader2 className="h-3 w-3 animate-spin" />
              Updating invoice log…
            </span>
          )}
          {sheetStatus.state === 'synced' && (
            <span className="opacity-80">Invoice log up to date</span>
          )}
          {sheetStatus.state === 'error' && (
            <span className="text-amber-700" title="Invoices and files are still saved normally.">
              Invoice log not updated: {sheetStatus.message}
            </span>
          )}
          <button
            type="button"
            onClick={handleOpenInvoiceLog}
            className="sm:ml-auto flex items-center gap-1.5 font-medium text-emerald-800 hover:text-emerald-950 underline-offset-2 hover:underline"
          >
            <Sheet className="h-3.5 w-3.5" />
            Open Invoice Log
          </button>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
        <div className="flex items-center gap-2 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] pb-2 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0 flex-1 w-full sm:w-auto">
          <Chip label={`All ${invoices.length}`} active={filter === 'all'} onClick={() => setFilter('all')} />
          <Chip label={`To do ${todoCount}`} active={filter === 'todo'} onClick={() => setFilter('todo')} />
          <Chip label={`Done ${doneCount}`} active={filter === 'done'} onClick={() => setFilter('done')} />
          <Chip label="Business" active={filter === 'business'} onClick={() => setFilter('business')} />
          <Chip label="Owner expense" active={filter === 'owner'} onClick={() => setFilter('owner')} />
        </div>

        <div className="w-full sm:w-auto relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor or note..."
            className="pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-full bg-white focus:outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold/50 w-full sm:w-64"
          />
        </div>
      </div>

      {/* Invoice list */}
      <div className="space-y-2">
        {filtered.length === 0 && (
          <div className="text-center py-16 text-gray-400 text-sm">No invoices match your filter.</div>
        )}
        {listItems.map((item) =>
          item.kind === 'group' ? (
            <InvoiceGroupCard
              key={item.groupId}
              invoices={item.invoices}
              renderInvoice={(inv) => renderInvoiceRow(inv, true)}
            />
          ) : (
            <div key={item.invoice.id}>{renderInvoiceRow(item.invoice, false)}</div>
          )
        )}
      </div>

      {/* ── Modal ── */}
      <Dialog open={modalOpen} onOpenChange={(open) => { if (!uploading) setModalOpen(open); }}>
        <DialogContent className="w-[95vw] sm:max-w-[480px] rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-sans text-xl font-semibold text-gray-900">
              {editingId ? 'Edit invoice' : 'Upload invoice'}
            </DialogTitle>
          </DialogHeader>

          <fieldset disabled={uploading} className="space-y-5 py-2">
            {/* File upload */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {extraForms.length > 0 ? 'Invoice 1 — file' : 'Receipt / invoice file'}
              </label>
              <input
                type="file"
                id="invoice-file-upload"
                className="hidden"
                disabled={uploading}
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
              <label
                htmlFor="invoice-file-upload"
                className="border-2 border-dashed border-gray-200 rounded-xl p-6 flex flex-col items-center gap-2 cursor-pointer hover:bg-gray-50 transition-colors"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-5 w-5 text-gold animate-spin" />
                    <span className="text-sm text-gray-500 font-medium">Uploading document...</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-5 w-5 text-gray-400" />
                    <span className="text-sm text-gray-700 font-medium truncate max-w-[320px]">
                      {selectedFile ? selectedFile.name : editingId ? 'Choose replacement file' : 'Tap to select invoice or receipt'}
                    </span>
                    {selectedFile && (
                      <span className="text-xs text-gray-400">
                        {(selectedFile.size / 1024).toFixed(1)} KB
                      </span>
                    )}
                  </>
                )}
              </label>
              {editingId && (
                <div className="mt-3 space-y-2 text-sm text-gray-500">
                  <p>Current file: <span className="break-all font-medium text-gray-700">{invoices.find(inv => inv.id === editingId)?.fileName || 'No file attached'}</span></p>
                  <p>{selectedFile ? 'The selected file will replace this invoice’s attachment when you save.' : 'Keep the current file or choose a replacement. Other invoices in this payment group keep their files.'}</p>
                  {selectedFile && <button type="button" className="text-gray-700 underline underline-offset-4" onClick={() => { setSelectedFile(null); const input = document.getElementById('invoice-file-upload') as HTMLInputElement | null; if (input) input.value = ''; }}>Keep current file</button>}
                </div>
              )}
            </div>

            {/* Google Drive sync */}
            <div className="flex items-center justify-between p-3.5 bg-gray-50 border border-gray-200 rounded-xl">
              <div className="flex items-center gap-2.5">
                <span className={`p-1.5 rounded-lg ${isConnected() ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600'}`}>
                  <Cloud className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-gray-800">
                    {isConnected() ? 'Sync to Google Drive' : 'Safe Sync to Google Drive'}
                  </div>
                  <div className="text-[10px] text-gray-400">
                    {isConnected()
                      ? 'File will be uploaded to RestNest Accounting folder'
                      : 'Connect Google Drive above to auto-sync files'}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={syncToDrive && isConnected()}
                onChange={(e) => setSyncToDrive(e.target.checked)}
                disabled={!isConnected()}
                className="h-4 w-4 rounded text-[#ac9576] focus:ring-[#ac9576] border-gray-300 cursor-pointer disabled:opacity-40"
              />
            </div>

            {/* Invoice details (first invoice on this file) */}
            <InvoiceEntryFields
              value={form}
              onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
              owners={owners}
              houses={houses}
              ownerExtra={
                addingOwner ? (
                  <div className="flex items-center gap-2 mt-2">
                    <Input
                      value={newOwnerName}
                      onChange={(e) => setNewOwnerName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleAddOwnerInline(); }}
                      placeholder="New owner name"
                      autoFocus
                      className="rounded-xl border-gray-200 h-9 text-sm"
                    />
                    <Button
                      size="sm"
                      onClick={handleAddOwnerInline}
                      disabled={!newOwnerName.trim() || savingOwner}
                      className="bg-gray-900 hover:bg-gray-800 text-white rounded-xl h-9 shrink-0"
                    >
                      {savingOwner ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Add'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => { setAddingOwner(false); setNewOwnerName(''); }}
                      className="rounded-xl h-9 shrink-0"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <button
                    onClick={() => setAddingOwner(true)}
                    className="flex items-center gap-1 mt-2 text-xs font-medium text-gold hover:text-dark transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add new owner
                  </button>
                )
              }
              houseExtra={
                addingHouse ? (
                  <div className="flex items-center gap-2 mt-2">
                    <Input
                      value={newHouseName}
                      onChange={(e) => setNewHouseName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleAddHouseInline(); }}
                      placeholder="House name"
                      autoFocus
                      className="rounded-xl border-gray-200 h-9 text-sm"
                    />
                    <Input
                      value={newHouseRegion}
                      onChange={(e) => setNewHouseRegion(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleAddHouseInline(); }}
                      placeholder="Region"
                      className="rounded-xl border-gray-200 h-9 text-sm w-28 shrink-0"
                    />
                    <Button
                      size="sm"
                      onClick={handleAddHouseInline}
                      disabled={!newHouseName.trim() || savingHouse}
                      className="bg-gray-900 hover:bg-gray-800 text-white rounded-xl h-9 shrink-0"
                    >
                      {savingHouse ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Add'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => { setAddingHouse(false); setNewHouseName(''); setNewHouseRegion(''); }}
                      className="rounded-xl h-9 shrink-0"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <button
                    onClick={() => setAddingHouse(true)}
                    className="flex items-center gap-1 mt-2 text-xs font-medium text-gold hover:text-dark transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add new house for this owner
                  </button>
                )
              }
            />

            {/* More invoices paid together (each with its own file, or sharing the first one) */}
            {!editingId && (
              <>
                {extraForms.map((entry, index) => (
                  <div key={index} className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 space-y-5">
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-semibold text-gray-800">Invoice {index + 2}</div>
                      <button
                        type="button"
                        onClick={() => removeExtraInvoice(index)}
                        className="flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Invoice file{' '}
                        <span className="text-gray-400 font-normal">
                          {extraFiles[index] ? '' : `optional — uses ${selectedFile ? `"${selectedFile.name}"` : 'the first file'} if empty`}
                        </span>
                      </label>
                      <input
                        type="file"
                        id={`invoice-file-upload-${index + 2}`}
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => setExtraFile(index, e.target.files?.[0] || null)}
                      />
                      <label
                        htmlFor={`invoice-file-upload-${index + 2}`}
                        className="border-2 border-dashed border-gray-200 bg-white rounded-xl px-4 py-3 flex items-center justify-center gap-2 cursor-pointer hover:bg-gray-50 transition-colors"
                      >
                        <Upload className="h-4 w-4 text-gray-400 shrink-0" />
                        <span className="text-sm text-gray-700 font-medium truncate max-w-[300px]">
                          {extraFiles[index] ? extraFiles[index]!.name : 'Tap to select this invoice’s file'}
                        </span>
                      </label>
                    </div>
                    <InvoiceEntryFields
                      value={entry}
                      onChange={(patch) => updateExtraInvoice(index, patch)}
                      owners={owners}
                      houses={houses}
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={addExtraInvoice}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-gray-300 py-2.5 text-[13px] font-medium text-gray-600 hover:border-gold hover:text-gold transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  Add another invoice paid together
                </button>
                <p className="text-[11px] text-gray-400 -mt-2">
                  Use separate entries to split one vendor payment across owners. For example, enter $120 for owner X and $80 for owner Y; both can share the same receipt.
                </p>
                {extraForms.length > 0 && <div className="rounded-xl border border-gray-200 p-4 space-y-2">
                  <label htmlFor="shared-payment-total" className="block text-sm font-medium text-gray-700">Total payment (optional check)</label>
                  <Input id="shared-payment-total" type="number" min="0.01" step="0.01" value={sharedPaymentTotal} onChange={(event) => setSharedPaymentTotal(event.target.value)} placeholder="e.g. 200.00" className="rounded-xl border-gray-200" />
                  <p className={`text-xs ${paymentSplitMatches ? 'text-gray-500' : 'text-red-600'}`}>Allocated across entries: {fmtMoney(allocatedCents / 100)}{!paymentSplitMatches ? ' — amounts must equal the total payment' : ''}</p>
                </div>}
              </>
            )}
          </fieldset>

          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={uploading} onClick={() => setModalOpen(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button
              disabled={uploading || !isFormValid}
              onClick={handleSave}
              className="bg-gray-900 hover:bg-gray-800 text-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] rounded-xl transition-colors"
            >
              {uploading ? (
                <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Saving...</span>
              ) : (
                editingId ? 'Save' : entryCount > 1 ? `Save ${entryCount} invoices` : 'Save to list'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* View Invoice Modal */}
      <Dialog open={!!viewingInvoice} onOpenChange={(open) => !open && setViewingInvoice(null)}>
        {viewingInvoice && (
          <DialogContent className={`w-[95vw] ${invoiceFileKind(viewingInvoice) === 'pdf' ? 'sm:max-w-[680px]' : 'sm:max-w-[500px]'} max-h-[92vh] overflow-y-auto rounded-2xl p-0 gap-0`}>
            <div className="p-6 pb-5 border-b border-gray-100 flex items-start justify-between bg-white">
              <DialogTitle className="font-sans text-[22px] font-semibold text-gray-900 tracking-tight leading-snug pr-4">
                {viewingInvoice.vendor} {viewingInvoice.description ? <span className="text-gray-400 font-normal">— {viewingInvoice.description}</span> : null}
              </DialogTitle>
            </div>
            
            <div className="p-6 space-y-6 bg-white">
              <InvoiceFilePreview inv={viewingInvoice} />
              <Button variant="outline" className="w-full" onClick={() => openEdit(viewingInvoice)}>Edit invoice / replace file</Button>

              <div className="space-y-4 text-[13px]">
                <div className="grid grid-cols-[110px_1fr] gap-3">
                  <span className="text-gray-400 font-medium">Type</span>
                  <span className="text-gray-900 font-medium">{viewingInvoice.type === 'owner' ? `Owner expense — ${viewingInvoice.ownerName}` : 'Business expense'}</span>
                </div>
                {viewingInvoice.type === 'owner' && (
                  <div className="grid grid-cols-[110px_1fr] gap-3">
                    <span className="text-gray-400 font-medium">House</span>
                    <span className="text-gray-900 font-medium">{viewingInvoice.houseName || 'General — no specific house'}</span>
                  </div>
                )}
                <div className="grid grid-cols-[110px_1fr] gap-3">
                  <span className="text-gray-400 font-medium">Amount</span>
                  <span className="text-gray-900 font-medium text-base">{fmtMoney(viewingInvoice.amount)}</span>
                </div>
                <div className="grid grid-cols-[110px_1fr] gap-3">
                  <span className="text-gray-400 font-medium">Date</span>
                  <span className="text-gray-900 font-medium">{fmtDate(viewingInvoice.date)}</span>
                </div>
                {viewingInvoice.paymentMethod && (
                  <div className="grid grid-cols-[110px_1fr] gap-3">
                    <span className="text-gray-400 font-medium">Paid via</span>
                    <span className="text-gray-900 font-medium">{viewingInvoice.paymentMethod}</span>
                  </div>
                )}
                <div className="grid grid-cols-[110px_1fr] gap-3">
                  <span className="text-gray-400 font-medium">Uploaded by</span>
                  <span className="text-gray-900 font-medium">{viewingInvoice.createdBy}</span>
                </div>
                <div className="grid grid-cols-[110px_1fr] gap-3">
                  <span className="text-gray-400 font-medium">Status</span>
                  <span className="text-gray-900 font-medium">{viewingInvoice.status === 'done' ? 'Done — entered in QuickBooks' : 'To do — needs processing'}</span>
                </div>
                {viewingInvoice.note && (
                  <div className="grid grid-cols-[110px_1fr] gap-3">
                    <span className="text-gray-400 font-medium">Note</span>
                    <span className="text-gray-900 font-medium">{viewingInvoice.note}</span>
                  </div>
                )}
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
