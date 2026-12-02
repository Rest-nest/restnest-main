import { supabase } from '@/lib/supabase';
import { fetchAdminRows, restnestAdminEnabled, updateAdminRow } from '@/lib/restnest-admin';

/**
 * Property ordering helpers shared by the admin list and the reorder hook.
 *
 * The public website sorts properties by `display_order` ascending (lower numbers
 * first), treats 0 / null as "unordered" (shown last) and breaks ties by newest
 * first. The admin list mirrors that exact order so what you see in the dashboard
 * is what visitors see on the website.
 */

interface Orderable {
  display_order?: number | null;
  created_at?: string | null;
}

const UNORDERED = Number.POSITIVE_INFINITY;

export function getDisplayRank(item: Orderable): number {
  const order = item.display_order ?? 0;
  return order > 0 ? order : UNORDERED;
}

export function compareByDisplayOrder(a: Orderable, b: Orderable): number {
  const rankA = getDisplayRank(a);
  const rankB = getDisplayRank(b);
  if (rankA !== rankB) return rankA < rankB ? -1 : 1;

  const createdA = a.created_at ? new Date(a.created_at).getTime() : 0;
  const createdB = b.created_at ? new Date(b.created_at).getTime() : 0;
  return createdB - createdA;
}

export function sortByDisplayOrder<T extends Orderable>(items: T[]): T[] {
  return [...items].sort(compareByDisplayOrder);
}

/** Returns a new array with the item at `fromIndex` placed at `toIndex`. */
export function moveItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  const outOfRange = (i: number) => i < 0 || i >= items.length;
  if (fromIndex === toIndex || outOfRange(fromIndex) || outOfRange(toIndex)) return items;

  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export interface OrderUpdate {
  id: string;
  display_order: number;
}

/**
 * Assigns a sequential 1..N `display_order` to the given list and returns only
 * the rows whose stored value differs, so a reorder writes the minimum of rows.
 */
export function buildOrderUpdates(
  ordered: Array<{ id: string; display_order?: number | null }>
): OrderUpdate[] {
  return ordered
    .map((item, index) => ({ id: item.id, display_order: index + 1 }))
    .filter((update, index) => (ordered[index].display_order ?? 0) !== update.display_order);
}

/** Persists the given order to the database. Resolves with the number of rows written. */
export async function persistPropertyOrder(
  ordered: Array<{ id: string; display_order?: number | null }>
): Promise<number> {
  const updates = buildOrderUpdates(ordered);
  if (updates.length === 0) return 0;

  if (restnestAdminEnabled()) {
    await Promise.all(
      updates.map(({ id, display_order }) =>
        updateAdminRow('properties', id, { display_order })
      )
    );
    return updates.length;
  }

  const results = await Promise.all(
    updates.map(({ id, display_order }) =>
      supabase.from('properties').update({ display_order }).eq('id', id)
    )
  );

  const failed = results.find((result) => result.error);
  if (failed?.error) throw failed.error;

  return updates.length;
}

/** Next `display_order` value so a newly created property lands at the end of the website list. */
export async function getNextDisplayOrder(): Promise<number> {
  if (restnestAdminEnabled()) {
    const page = await fetchAdminRows<{ display_order?: number | null }>('properties', {
      limit: 1,
      order: 'display_order',
      direction: 'desc',
    });
    return (page.rows[0]?.display_order ?? 0) + 1;
  }

  const { data, error } = await supabase
    .from('properties')
    .select('display_order')
    .order('display_order', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return (data?.display_order ?? 0) + 1;
}
