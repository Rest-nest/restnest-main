import { useState, useEffect, useCallback, useRef } from 'react';
import { Property } from '@/lib/supabase';
import { moveItem, persistPropertyOrder } from '@/lib/propertyOrder';

interface UsePropertyOrderOptions {
  properties: Property[];
  onSaved?: (changedCount: number) => void;
  onError?: (error: Error) => void;
}

/**
 * Optimistic drag-and-drop ordering for the admin properties list.
 * Reorders locally right away, then writes the new `display_order` values
 * (which the public website sorts by) and rolls back if the save fails.
 */
export function usePropertyOrder({ properties, onSaved, onError }: UsePropertyOrderOptions) {
  const [ordered, setOrdered] = useState<Property[]>(properties);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  // Follow the server list, except while our own save is still in flight
  useEffect(() => {
    if (!savingRef.current) setOrdered(properties);
  }, [properties]);

  const commit = useCallback(
    async (next: Property[]) => {
      setOrdered(next);
      savingRef.current = true;
      setSaving(true);
      try {
        const changed = await persistPropertyOrder(next);
        onSaved?.(changed);
      } catch (err) {
        setOrdered(properties);
        onError?.(err instanceof Error ? err : new Error('Failed to save property order'));
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [properties, onSaved, onError]
  );

  /** Moves `propertyId` so it takes the position currently held by `targetId`. */
  const moveToProperty = useCallback(
    (propertyId: string, targetId: string) => {
      if (savingRef.current || propertyId === targetId) return;
      const fromIndex = ordered.findIndex((p) => p.id === propertyId);
      const toIndex = ordered.findIndex((p) => p.id === targetId);
      const next = moveItem(ordered, fromIndex, toIndex);
      if (next !== ordered) void commit(next);
    },
    [ordered, commit]
  );

  /** Moves `propertyId` up (negative delta) or down (positive delta) by a number of rows. */
  const moveBy = useCallback(
    (propertyId: string, delta: number) => {
      if (savingRef.current) return;
      const fromIndex = ordered.findIndex((p) => p.id === propertyId);
      if (fromIndex === -1) return;
      const toIndex = Math.max(0, Math.min(ordered.length - 1, fromIndex + delta));
      const next = moveItem(ordered, fromIndex, toIndex);
      if (next !== ordered) void commit(next);
    },
    [ordered, commit]
  );

  return { ordered, saving, moveToProperty, moveBy };
}
