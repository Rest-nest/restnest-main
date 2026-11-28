import { useCallback, useEffect, useRef, useState } from 'react';
import type { InvoiceItem } from './types';
import { describeInvoiceSheetError, invoiceSheetFingerprint, syncInvoiceSheet } from '../../../lib/invoiceSheet';

const DEBOUNCE_MS = 1500;

export type InvoiceSheetStatus =
  | { state: 'idle' }
  | { state: 'syncing' }
  | { state: 'synced'; at: Date }
  | { state: 'error'; message: string };

/**
 * Keeps the "RestNest Invoice Log" Google Sheet in step with the invoices while Drive
 * is connected: once when the page opens, then after every change (debounced).
 * Runs in the background and never blocks or fails invoice saving; problems are
 * only reported through `status`.
 */
export function useInvoiceSheetSync(invoices: InvoiceItem[], driveConnected: boolean) {
  const [status, setStatus] = useState<InvoiceSheetStatus>({ state: 'idle' });
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);

  const invoicesRef = useRef(invoices);
  invoicesRef.current = invoices;
  const lastSyncedRef = useRef<string | null>(null);
  const inFlightRef = useRef<Promise<string | null> | null>(null);
  const pendingRef = useRef(false);

  const run = useCallback((force: boolean): Promise<string | null> => {
    if (inFlightRef.current) {
      // Let the current sync finish, then catch up with the latest invoices
      pendingRef.current = true;
      return inFlightRef.current;
    }

    const fingerprint = invoiceSheetFingerprint(invoicesRef.current);
    if (!force && fingerprint === lastSyncedRef.current) return Promise.resolve(null);

    const task = (async () => {
      setStatus({ state: 'syncing' });
      try {
        const url = await syncInvoiceSheet(invoicesRef.current);
        lastSyncedRef.current = fingerprint;
        setSheetUrl(url);
        setStatus({ state: 'synced', at: new Date() });
        return url;
      } catch (err) {
        console.warn('Invoice log sheet sync failed:', err);
        setStatus({ state: 'error', message: describeInvoiceSheetError(err) });
        return null;
      } finally {
        inFlightRef.current = null;
        if (pendingRef.current) {
          pendingRef.current = false;
          void run(false);
        }
      }
    })();

    inFlightRef.current = task;
    return task;
  }, []);

  const fingerprint = invoiceSheetFingerprint(invoices);
  useEffect(() => {
    if (!driveConnected) return;
    const timer = setTimeout(() => void run(false), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [fingerprint, driveConnected, run]);

  // A different Google account may be connected next time, so sync again after reconnecting
  useEffect(() => {
    if (!driveConnected) lastSyncedRef.current = null;
  }, [driveConnected]);

  /** Sync now (even if nothing changed). Resolves with the sheet URL, or null on failure. */
  const syncNow = useCallback(() => run(true), [run]);

  return { status, sheetUrl, syncNow };
}
