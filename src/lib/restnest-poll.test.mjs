import assert from 'node:assert/strict';
import test from 'node:test';
import { changedTables, nextPollDelay } from './restnest-poll-core.mjs';

test('changedTables ignores empty tables', () => {
  assert.deepEqual(
    changedTables({
      changes: {
        properties: [{ id: 'p1', updated_at: '2026-12-02T00:00:00.000Z' }],
        bookings: [],
        guests: [{ id: 'g1', updated_at: '2026-12-02T00:00:00.000Z' }],
      },
    }),
    ['properties', 'guests'],
  );
  assert.deepEqual(changedTables(null), []);
  assert.deepEqual(changedTables({}), []);
});

test('nextPollDelay uses the base interval and backs off exponentially', () => {
  assert.equal(nextPollDelay(0, 15000), 15000);
  assert.equal(nextPollDelay(1, 15000), 30000);
  assert.equal(nextPollDelay(2, 15000), 60000);
  assert.equal(nextPollDelay(3, 15000), 120000);
  assert.equal(nextPollDelay(9, 15000), 120000);
  assert.equal(nextPollDelay(1, 5000, 60000), 10000);
});
