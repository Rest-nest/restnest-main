import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseGuideSections } from './guide-sections.ts'

test('guide sections allow plain text and ignore injected fields', () => {
  assert.deepEqual(parseGuideSections([{ id: 'section-1', title: ' Arrival ', instructions: '<script>plain text</script>', secret: 'ignored' }]), [{ id: 'section-1', title: 'Arrival', instructions: '<script>plain text</script>' }])
  assert.deepEqual(parseGuideSections([]), [])
})
test('reject malformed, duplicate and excessive sections', () => {
  const valid = { id: 'a', title: 'Title', instructions: 'Text' }
  for (const value of [null, {}, [null], [{ ...valid, title: '' }], [{ ...valid, instructions: 'x'.repeat(4001) }], [valid, valid], Array.from({ length: 21 }, (_, i) => ({ ...valid, id: String(i) }))]) assert.equal(parseGuideSections(value), null)
})
