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

test('preserves guide media and numbered steps through storage parsing', () => {
  const parsed = parseGuideSections([{ id: 'coffee', title: 'Coffee', instructions: 'Use the machine.', imageUrl: 'https://example.com/coffee.jpg', imageAlt: 'Coffee controls', videoUrl: 'https://example.com/coffee.mp4', steps: [' Fill the tank ', '', 'Press start'], kind: 'guide' }])
  assert.deepEqual(parsed?.[0].steps, ['Fill the tank', 'Press start'])
  assert.equal(parsed?.[0].imageUrl, 'https://example.com/coffee.jpg')
  assert.equal(parsed?.[0].videoUrl, 'https://example.com/coffee.mp4')
  assert.equal(parsed?.[0].imageAlt, 'Coffee controls')
  assert.equal(parseGuideSections([{ id: 'bins', title: 'Recycling', instructions: 'Use the blue bin.', kind: 'essential' }])?.[0].kind, 'essential')
})

test('rejects unsafe media links and malformed step content', () => {
  const section = { id: 'coffee', title: 'Coffee', instructions: '' }
  for (const extra of [{ imageUrl: 'javascript:alert(1)' }, { videoUrl: 'http://example.com/video.mp4' }, { imageUrl: '/invalid' }, { steps: [123] }, { steps: Array(21).fill('Step') }, { steps: ['x'.repeat(501)] }, { kind: 'unknown' }]) {
    assert.equal(parseGuideSections([{ ...section, ...extra }]), null)
  }
})
