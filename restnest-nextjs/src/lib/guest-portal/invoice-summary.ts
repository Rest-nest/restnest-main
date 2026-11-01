import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

export interface InvoiceSummary {
  number: string
  property: string
  guest: string
  checkIn: string | null
  checkOut: string | null
  currency: string
  total: number | null
  paid: number | null
  balance: number | null
  test: boolean
  items: Array<{ title: string; amount: number }>
}

export async function invoiceSummaryPdf(summary: InvoiceSummary) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`RestNest booking summary - ${summary.number}`)
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const heading = await pdf.embedFont(StandardFonts.TimesRoman)
  const ink = rgb(.15, .18, .21)
  const gold = rgb(.67, .58, .46)
  let page = pdf.addPage([595.28, 841.89])
  let y = 785
  const clean = (value: string) => value.replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7e\xa0-\xff]/g, '-')
  const line = (value: string, size = 11, font = regular, color = ink) => {
    const draw = (text: string) => {
      if (y < 70) { page = pdf.addPage([595.28, 841.89]); y = 785 }
      page.drawText(text, { x: 50, y, size, font, color })
      y -= size + 7
    }
    const words = clean(value).split(' ')
    let text = ''
    for (const word of words) {
      if (font.widthOfTextAtSize(`${text} ${word}`, size) > 475 && text) {
        draw(text); text = ''
      }
      // Bound individual tokens as well as ordinary wrapped prose.
      for (const character of `${text ? ' ' : ''}${word}`) {
        if (font.widthOfTextAtSize(text + character, size) > 475) {
          draw(text); text = ''
        }
        text += character
      }
    }
    draw(text); y -= 2
  }
  const money = (value: number | null) => value === null ? 'Not available' : new Intl.NumberFormat('en-CA', { style: 'currency', currency: summary.currency }).format(value)
  line('RestNest', 28, heading, gold)
  line('INVOICE SUMMARY', 12, bold)
  if (summary.test) line('TEST BOOKING - No live reservation', 10, bold, gold)
  y -= 15
  line(`Reservation: ${summary.number}`, 11, bold)
  line(`Property: ${summary.property}`)
  line(`Guest: ${summary.guest}`)
  line(`Check-in: ${summary.checkIn ?? 'Not available'}`)
  line(`Check-out: ${summary.checkOut ?? 'Not available'}`)
  y -= 15
  line(`PRICE DETAILS (${summary.currency})`, 11, bold, gold)
  if (!summary.items.length) line('Itemized pricing is not available for this reservation.')
  for (const item of summary.items) line(`${item.title}: ${money(item.amount)}`)
  y -= 15
  line(`Total: ${money(summary.total)}`, 13, bold)
  line(`Paid to date: ${money(summary.paid)}`, 12)
  line(`Remaining balance: ${money(summary.balance)}`, 12, bold)
  y -= 20
  line('This document is a booking summary, not a tax invoice or payment receipt.', 9)
  line('Amounts reflect the reservation data available when downloaded.', 9)
  pdf.getPages().forEach((sheet, index) => {
    sheet.drawLine({ start: { x: 50, y: 48 }, end: { x: 545, y: 48 }, color: gold, thickness: .5 })
    sheet.drawText(`RestNest Hospitality | ${index + 1} / ${pdf.getPageCount()}`, { x: 50, y: 32, font: regular, size: 9, color: ink })
  })
  return pdf.save()
}
