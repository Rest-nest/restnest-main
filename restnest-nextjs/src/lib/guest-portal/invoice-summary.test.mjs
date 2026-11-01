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

test('extended booking details and a long payment schedule paginate without breaking the PDF', async () => {
  const pdf = await PDFDocument.load(await invoiceSummaryPdf({ ...summary,
    address: '2161 Campbell Pl, West Kelowna, BC, Canada', adults: 10, guests: 10,
    hostName: 'RestNest', hostPhone: '+1 778-858-4942', hostEmail: 'info@restnest.ca',
    cancellationPolicy: 'No refund', chargesAvailable: true,
    charges: Array.from({ length: 40 }, (_, index) => ({ title: `Payment ${index + 1}`, type: 'charge', amount: 10,
      currency: index % 2 ? 'CAD' : 'USD', status: 'paid', date: '2026-11-01' })),
  }))
  assert.ok(pdf.getPageCount() > 1)
})

test('a complete summary with four price lines, contacts, two payments and cancellation fits one page', async () => {
  const pdf = await PDFDocument.load(await invoiceSummaryPdf({ ...summary,
    guestEmail: 'guest@example.com', guestPhone: '+1 250-555-0100',
    address: '2161 Campbell Pl, West Kelowna, BC V1Z 1S9, Canada', adults: 10, guests: 10,
    hostName: 'Shervin', hostPhone: '+1 778-858-4942', hostEmail: 'info@restnest.ca',
    cancellationPolicy: 'No refund', items: [{ title: 'Base rate', amount: 6841 }, { title: 'Cleaning fee', amount: 500 },
      { title: 'Sales tax', amount: 587.28 }, { title: 'VAT / GST 5%', amount: 367.05 }],
    charges: [{ title: 'Scheduled payment', type: 'charge', amount: 4147.67, currency: 'CAD', status: 'due', date: '2027-06-29' },
      { title: 'Reservation payment', type: 'charge', amount: 4147.67, currency: 'CAD', status: 'paid', date: '2026-10-13' }],
  }))
  assert.equal(pdf.getPageCount(), 1)
})
