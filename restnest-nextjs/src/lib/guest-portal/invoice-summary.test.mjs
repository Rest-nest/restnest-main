import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { invoiceSummaryPdf } from './invoice-summary.ts'

const summary = { number: 'RN-STG-TEST', property: 'Château Okanagan', guest: 'Guest', checkIn: '2026-11-03', checkOut: '2026-11-05', currency: 'CAD', total: 22.6, paid: 22.6, balance: 0, test: true, items: [{ title: 'Accommodation', amount: 20 }, { title: 'Tax', amount: 2.6 }] }

test('summary generates a readable single-page PDF with booking metadata', async () => {
  const pdf = await PDFDocument.load(await invoiceSummaryPdf(summary))
  assert.equal(pdf.getPageCount(), 1)
  assert.match(pdf.getTitle(), /RN-STG-TEST/)
})

test('long financial breakdowns paginate and missing amounts or Unicode names do not break download', async () => {
  const pdf = await PDFDocument.load(await invoiceSummaryPdf({ ...summary, guest: 'ضيف 🏡', total: null, paid: null, balance: null,
    items: Array.from({ length: 80 }, () => ({ title: 'Long fee description '.repeat(12), amount: 1 })) }))
  assert.ok(pdf.getPageCount() > 2)
})
