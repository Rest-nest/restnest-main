/**
 * CSV Utility Functions for Import/Export
 */

/**
 * Convert an array of objects to CSV string
 */
export function convertToCSV<T extends Record<string, any>>(data: T[]): string {
  if (data.length === 0) return '';

  // Get headers from the first object
  const headers = Object.keys(data[0]);

  // Create CSV header row
  const csvRows = [headers.join(',')];

  // Add data rows
  for (const row of data) {
    const values = headers.map(header => {
      const value = row[header];
      // Handle null/undefined
      if (value === null || value === undefined) return '';

      // Convert to string and escape if needed
      const stringValue = String(value);

      // Escape quotes and wrap in quotes if contains comma, quote, or newline
      if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
        return `"${stringValue.replace(/"/g, '""')}"`;
      }

      return stringValue;
    });
    csvRows.push(values.join(','));
  }

  return csvRows.join('\n');
}

/**
 * Download data as CSV file
 */
export function downloadCSV(csvContent: string, filename: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);

  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}

/**
 * Parse CSV string to array of objects
 */
export function parseCSV<T extends Record<string, any>>(csvContent: string): T[] {
  const lines = csvContent.trim().split('\n');

  if (lines.length < 2) return [];

  // Parse headers
  const headers = parseCSVLine(lines[0]);

  const result: T[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);

    // Skip empty rows
    if (values.length === 0 || (values.length === 1 && values[0] === '')) continue;

    const obj: any = {};

    for (let j = 0; j < headers.length; j++) {
      const header = headers[j];
      const value = values[j] || '';

      // Try to convert to appropriate type
      obj[header] = value;
    }

    result.push(obj as T);
  }

  return result;
}

/**
 * Parse a single CSV line handling quoted values
 */
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        // Escaped quote
        current += '"';
        i++; // Skip next quote
      } else {
        // Toggle quote mode
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      // Field separator
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }

  // Add last field
  result.push(current);

  return result;
}

/**
 * Generate timestamp for filename
 */
export function generateTimestamp(prefix: string, extension: string = 'csv'): string {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, -5);
  return `${prefix}-${timestamp}.${extension}`;
}

import * as XLSX from 'xlsx';

function getWorksheetCols(data: any[]) {
  if (!data || data.length === 0) return [];
  const keys = Object.keys(data[0]);
  return keys.map((key) => {
    let maxLength = key.length;
    data.forEach((row) => {
      const value = row[key];
      if (value !== null && value !== undefined) {
        const valueLength = String(value).length;
        if (valueLength > maxLength) {
          maxLength = valueLength;
        }
      }
    });
    // Add padding and set a reasonable max width
    return { wch: Math.min(maxLength + 2, 60) };
  });
}

/**
 * Export data to Excel file (.xlsx)
 */
export function exportToExcel<T extends Record<string, any>>(data: T[], filename: string) {
  if (data.length === 0) return;
  const worksheet = XLSX.utils.json_to_sheet(data);
  worksheet['!cols'] = getWorksheetCols(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");
  XLSX.writeFile(workbook, filename);
}

/**
 * Export multiple sheets to an Excel file (.xlsx)
 */
export function exportMultipleSheetsToExcel(sheetsData: Record<string, any[]>, filename: string) {
  if (Object.keys(sheetsData).length === 0) return;
  const workbook = XLSX.utils.book_new();
  for (const [sheetName, data] of Object.entries(sheetsData)) {
    const worksheet = XLSX.utils.json_to_sheet(data);
    worksheet['!cols'] = getWorksheetCols(data);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  }
  XLSX.writeFile(workbook, filename);
}
