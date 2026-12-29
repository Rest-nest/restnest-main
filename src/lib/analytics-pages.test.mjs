import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyticsPages } from './analytics-pages.ts';

test('analytics advances by the actual server page size', async () => {
  const data = [1, 2, 3, 4, 5];
  const rows = await analyticsPages(async (start) => ({ data: data.slice(start, start + 2), error: null }));
  assert.deepEqual(rows, data);
});

test('analytics surfaces a later page failure instead of reporting partial totals', async () => {
  await assert.rejects(analyticsPages(async (start) => start
    ? { data: null, error: new Error('unavailable') }
    : { data: [1], error: null }), /unavailable/);
});
