import { ensureFolder, googleApiFetch } from './googleDrive';
import type { InvoiceItem } from '../components/admin/accounting/types';

/**
 * "RestNest Invoice Log" — a Google Sheet next to the uploaded invoices in the
 * "RestNest Accounting" Drive folder, listing every invoice with a link to its file.
 *
 * The sheet mirrors the database: each sync rewrites the first tab from the current
 * invoices, so edits, deletions and older invoices always show correctly. It is
 * one-way — values typed into that tab are replaced on the next sync (extra tabs
 * and formatting are left alone).
 *
 * Needs the Google Sheets API enabled on the same Google Cloud project as Drive.
 * Works with the existing drive.file scope because the app creates the sheet.
 */

export const INVOICE_SHEET_NAME = 'RestNest Invoice Log';
const SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

export const INVOICE_SHEET_HEADERS = [
  'Date',
  'Vendor',
  'Description',
  'Amount (CAD)',
  'Type',
  'Owner',
  'House',
  'Status',
  'Note',
  'File',
  'Drive link',
  'Added by',
  'Invoice ID',
  'How was it paid',
] as const;

type Cell = string | number;

// Text starting with these characters would be run as a formula by Sheets
const FORMULA_PREFIX = /^[=+\-@]/;

function text(value: string | undefined | null): string {
  const v = (value ?? '').trim();
  return FORMULA_PREFIX.test(v) ? `'${v}` : v;
}

function hyperlink(url: string | undefined, label: string): string {
  if (!url || !/^https:\/\//i.test(url)) return '';
  return `=HYPERLINK("${url.replace(/"/g, '%22')}","${label.replace(/"/g, "'")}")`;
}

/** Sheet rows (without header), newest invoice date first. */
export function buildInvoiceRows(invoices: InvoiceItem[]): Cell[][] {
  return [...invoices]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .map((inv) => [
      inv.date || '',
      text(inv.vendor),
      text(inv.description),
      Number.isFinite(inv.amount) ? inv.amount : 0,
      inv.type === 'owner' ? 'Owner expense' : 'Business',
      inv.type === 'owner' ? text(inv.ownerName) : '',
      inv.type === 'owner' ? text(inv.houseName) || (inv.ownerId ? 'General' : '') : '',
      inv.status === 'done' ? 'Done' : 'To do',
      text(inv.note),
      text(inv.fileName),
      hyperlink(inv.googleDriveLink, 'View on Drive'),
      text(inv.createdBy),
      inv.id,
      text(inv.paymentMethod),
    ]);
}

/** Stable fingerprint of what the sheet should contain, to skip no-op syncs. */
export function invoiceSheetFingerprint(invoices: InvoiceItem[]): string {
  return JSON.stringify(buildInvoiceRows(invoices));
}

function columnLetter(count: number): string {
  let n = count;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function a1(title: string, range: string): string {
  return encodeURIComponent(`'${title.replace(/'/g, "''")}'!${range}`);
}

let cachedSheetId: string | null = null;

async function findSheet(folderId: string): Promise<string | null> {
  const q = encodeURIComponent(
    `name='${INVOICE_SHEET_NAME}' and mimeType='${SHEET_MIME}' and '${folderId}' in parents and trashed=false`
  );
  const res = await googleApiFetch<{ files: { id: string }[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&orderBy=createdTime`
  );
  return res.files?.[0]?.id ?? null;
}

async function createSheet(folderId: string): Promise<string> {
  const file = await googleApiFetch<{ id: string }>('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: INVOICE_SHEET_NAME, mimeType: SHEET_MIME, parents: [folderId] }),
  });

  // Name the tab, freeze and bold the header row
  const meta = await getFirstTab(file.id);
  await googleApiFetch(`${SHEETS_API}/${file.id}:batchUpdate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [
        {
          updateSheetProperties: {
            properties: { sheetId: meta.sheetId, title: 'Invoices', gridProperties: { frozenRowCount: 1 } },
            fields: 'title,gridProperties.frozenRowCount',
          },
        },
        {
          repeatCell: {
            range: { sheetId: meta.sheetId, startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { textFormat: { bold: true } } },
            fields: 'userEnteredFormat.textFormat.bold',
          },
        },
      ],
    }),
  });
  return file.id;
}

async function resolveSheetId(): Promise<string> {
  if (cachedSheetId) return cachedSheetId;
  const folderId = await ensureFolder();
  cachedSheetId = (await findSheet(folderId)) ?? (await createSheet(folderId));
  return cachedSheetId;
}

interface TabMeta {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

async function getFirstTab(spreadsheetId: string): Promise<TabMeta> {
  const res = await googleApiFetch<{
    sheets: { properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } } }[];
  }>(`${SHEETS_API}/${spreadsheetId}?fields=sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))`);
  const p = res.sheets[0].properties;
  return { sheetId: p.sheetId, title: p.title, rowCount: p.gridProperties.rowCount, columnCount: p.gridProperties.columnCount };
}

async function writeRows(spreadsheetId: string, invoices: InvoiceItem[]): Promise<void> {
  const tab = await getFirstTab(spreadsheetId);
  const values: Cell[][] = [[...INVOICE_SHEET_HEADERS], ...buildInvoiceRows(invoices)];
  const lastCol = columnLetter(INVOICE_SHEET_HEADERS.length);

  // values.update does not grow the grid, so add rows/columns first when needed
  const growRequests = [];
  const addedRows = values.length > tab.rowCount ? values.length - tab.rowCount + 100 : 0;
  if (addedRows > 0) {
    growRequests.push({ appendDimension: { sheetId: tab.sheetId, dimension: 'ROWS', length: addedRows } });
  }
  if (INVOICE_SHEET_HEADERS.length > tab.columnCount) {
    growRequests.push({ appendDimension: { sheetId: tab.sheetId, dimension: 'COLUMNS', length: INVOICE_SHEET_HEADERS.length - tab.columnCount } });
  }
  if (growRequests.length > 0) {
    await googleApiFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: growRequests }),
    });
  }
  const rowCount = tab.rowCount + addedRows;

  // Write first, then clear leftovers below — the sheet is never empty mid-sync
  await googleApiFetch(
    `${SHEETS_API}/${spreadsheetId}/values/${a1(tab.title, `A1:${lastCol}${values.length}`)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ majorDimension: 'ROWS', values }),
    }
  );

  const firstLeftoverRow = values.length + 1;
  if (firstLeftoverRow <= rowCount) {
    await googleApiFetch(
      `${SHEETS_API}/${spreadsheetId}/values/${a1(tab.title, `A${firstLeftoverRow}:${lastCol}${rowCount}`)}:clear`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
    );
  }

  await googleApiFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: formatRequests(tab.sheetId, values.length) }),
  });
}

/**
 * Layout applied on every sync (so existing sheets pick it up too): left-to-right
 * sheet and text, left-aligned cells, a fixed amount format, and columns sized to fit.
 * Only these properties are set, so bold headers and other formatting are kept.
 */
export function formatRequests(sheetId: number, rowCount: number): object[] {
  const columnCount = INVOICE_SHEET_HEADERS.length;
  const amountColumn = INVOICE_SHEET_HEADERS.indexOf('Amount (CAD)');
  return [
    {
      updateSheetProperties: {
        properties: { sheetId, rightToLeft: false, gridProperties: { frozenRowCount: 1 } },
        fields: 'rightToLeft,gridProperties.frozenRowCount',
      },
    },
    {
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: columnCount },
        cell: { userEnteredFormat: { textFormat: { bold: true } } },
        fields: 'userEnteredFormat.textFormat.bold',
      },
    },
    {
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: rowCount, startColumnIndex: 0, endColumnIndex: columnCount },
        cell: { userEnteredFormat: { textDirection: 'LEFT_TO_RIGHT', horizontalAlignment: 'LEFT' } },
        fields: 'userEnteredFormat.textDirection,userEnteredFormat.horizontalAlignment',
      },
    },
    {
      repeatCell: {
        range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: amountColumn, endColumnIndex: amountColumn + 1 },
        cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0.00' } } },
        fields: 'userEnteredFormat.numberFormat',
      },
    },
    {
      autoResizeDimensions: {
        dimensions: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: columnCount },
      },
    },
  ];
}

/** Rewrites the invoice log from the given invoices. Resolves with the sheet URL. */
export async function syncInvoiceSheet(invoices: InvoiceItem[]): Promise<string> {
  let spreadsheetId = await resolveSheetId();
  try {
    await writeRows(spreadsheetId, invoices);
  } catch (err) {
    // The sheet was deleted since we looked it up: find or create it again, once
    if (err instanceof Error && /\((404)\)/.test(err.message)) {
      cachedSheetId = null;
      spreadsheetId = await resolveSheetId();
      await writeRows(spreadsheetId, invoices);
    } else {
      throw err;
    }
  }
  return invoiceSheetUrl(spreadsheetId);
}

export function invoiceSheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

/** Human-readable reason for a failed sync. */
export function describeInvoiceSheetError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/SERVICE_DISABLED|has not been used|is disabled/i.test(message)) {
    return 'Google Sheets API is not enabled for this Google Cloud project.';
  }
  if (/expired|not connected/i.test(message)) return 'Google Drive session expired. Reconnect Drive.';
  return 'Could not update the invoice log sheet.';
}

/** Test hook: forget the cached spreadsheet id. */
export function resetInvoiceSheetCache(): void {
  cachedSheetId = null;
}
