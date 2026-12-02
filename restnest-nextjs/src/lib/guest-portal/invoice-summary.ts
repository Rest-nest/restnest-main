import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

export interface InvoiceSummary {
  number: string
  property: string
  guest: string
  guestEmail?: string | null
  guestPhone?: string | null
  checkIn: string | null
  checkOut: string | null
  currency: string
  total: number | null
  paid: number | null
  balance: number | null
  test: boolean
  items: Array<{ title: string; amount: number }>
  address?: string | null
  guests?: number | null
  adults?: number | null
  children?: number | null
  hostName?: string | null
  hostPhone?: string | null
  hostEmail?: string | null
  cancellationPolicy?: string | null
  chargesAvailable?: boolean
  charges?: Array<{ title: string; type: string; amount: number; currency: string; status: string; date: string | null }>
}


let logoBytes: Promise<Buffer> | undefined
const logo = () => logoBytes ??= readFile(path.join(process.cwd(), 'public/assets/Restnest-gold.svg'))
  .then(svg => sharp(svg, { density: 600 }).png().toBuffer())
  .catch(error => { logoBytes = undefined; throw error })

export async function invoiceSummaryPdf(summary: InvoiceSummary) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`RestNest booking summary - ${summary.number}`)
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const heading = await pdf.embedFont(StandardFonts.TimesRoman)
  const image = await pdf.embedPng(await logo())
  const ink = rgb(.17,.18,.19), gold = rgb(.675,.584,.463), muted = rgb(.46,.45,.43)
  const surface = rgb(.975,.967,.95), rule = rgb(.89,.87,.83)
  const clean = (value: string) => value.replace(/[\r\n\t]+/g,' ').replace(/[^\x20-\x7e\xa0-\xff]/g,'-')
  const wrap = (value: string, width: number, size = 9.5, font = regular) => {
    const lines: string[] = []
    let current = ''
    for (const word of clean(value).split(' ')) {
      if (current && font.widthOfTextAtSize(current+' '+word,size)>width) { lines.push(current); current='' }
      for (const char of (current?' ':'')+word) {
        if (font.widthOfTextAtSize(current+char,size)>width) { lines.push(current); current='' }
        current+=char
      }
    }
    if(current) lines.push(current)
    return lines.length?lines:['']
  }
  const currency = /^[A-Z]{3}$/.test(summary.currency) ? summary.currency : 'CAD'
  const money = (value: number | null, code = currency) => value == null ? 'Not available' : new Intl.NumberFormat('en-CA',{style:'currency',currency:code,currencyDisplay:'code'}).format(value)
  const date = (value: string | null) => {
    const parsed = value ? new Date(value.slice(0,10)+'T12:00:00Z') : null
    return !parsed || Number.isNaN(parsed.getTime()) ? 'To be confirmed' : new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(parsed)
  }
  const issued = new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'short',day:'numeric',timeZone:'America/Vancouver'}).format(new Date())
  let page = pdf.addPage([595.28,841.89])
  const text = (value: string, x: number, y: number, size = 9.5, font = regular, color = ink) => page.drawText(clean(value),{x,y,size,font,color})
  const right = (value: string, edge: number, y: number, size = 9.5, font = regular, color = ink) => text(value,edge-font.widthOfTextAtSize(clean(value),size),y,size,font,color)
  const line = (y: number, x = 46, width = 503) => page.drawLine({start:{x,y},end:{x:x+width,y},color:rule,thickness:.6})
  const header = (continued = false) => {
    page.drawImage(image,{x:46,y:755,width:40,height:40})
    text('RestNest',98,772,24,heading)
    const referenceX = 549 - Math.max(
      bold.widthOfTextAtSize('INVOICE SUMMARY',9),
      regular.widthOfTextAtSize(clean(summary.number),9),
      regular.widthOfTextAtSize('Issued '+issued,8),
    )
    text('INVOICE SUMMARY',referenceX,783,9,bold,gold)
    text(summary.number,referenceX,766,9,regular)
    text('Issued '+issued,referenceX,749,8,regular,muted)
    line(733)
    if(continued) text('Booking details, continued',46,707,18,heading)
  }
  header()
  let y = 708
  // Keep all booking metadata together above the two financial columns.
  for(const row of wrap(summary.property,503,20,heading)){text(row,46,y,20,heading);y-=23}
  if(summary.address) for(const row of wrap(summary.address,503,9.5)){text(row,46,y,9.5,regular,muted);y-=14}
  y-=12
  text('YOUR STAY',46,y,8,bold,gold)
  text('GUEST DETAILS',311,y,8,bold,gold)
  y-=20
  const nights = summary.checkIn && summary.checkOut ? Math.round((Date.parse(summary.checkOut.slice(0,10)+'T12:00:00Z')-Date.parse(summary.checkIn.slice(0,10)+'T12:00:00Z'))/86400000) : null
  const guests = summary.adults != null && summary.adults > 0
    ? `${summary.adults} ${summary.adults === 1 ? 'adult' : 'adults'}${summary.children ? `, ${summary.children} children` : ''}`
    : summary.guests != null && summary.guests > 0 ? `${summary.guests} ${summary.guests === 1 ? 'guest' : 'guests'}` : null
  const bookingRows = [
    'Check-in: '+date(summary.checkIn), 'Check-out: '+date(summary.checkOut),
    [nights != null && nights > 0 ? `${nights} ${nights === 1 ? 'night' : 'nights'}` : null,guests].filter(Boolean).join(' | '),
  ].filter(Boolean).flatMap(value=>wrap(value,238))
  const contactRows = ['Name: '+summary.guest,summary.guestEmail ? 'Email: '+summary.guestEmail : null,summary.guestPhone ? 'Phone: '+summary.guestPhone : null]
    .filter((value): value is string=>Boolean(value)).flatMap(value=>wrap(value,238))
  const metadataRows = Math.max(bookingRows.length,contactRows.length)
  for(let index=0; index<metadataRows; index++){
    if(y<120){page=pdf.addPage([595.28,841.89]);header(true);y=677}
    if(bookingRows[index]) text(bookingRows[index],46,y)
    if(contactRows[index]) text(contactRows[index],311,y)
    y-=17
  }
  y-=8;line(y);y-=30
  const firstFinancialPage = pdf.getPageCount()-1
  const firstFinancialY = y
  // Each column flows independently onto continuation pages, never into the footer.
  const column = (x: number) => {
    let pageIndex = firstFinancialPage
    let top = firstFinancialY
    const activate = () => { page=pdf.getPage(pageIndex) }
    const ensure = (height: number) => {
      if(top-height<100){
        pageIndex++
        if(pageIndex>=pdf.getPageCount()){page=pdf.addPage([595.28,841.89]);header(true)}
        top=675
      }
      activate()
    }
    return {
      title(value: string){ensure(42);text(value,x,top,18,heading);top-=28},
      paragraph(value: string){for(const row of wrap(value,238)){ensure(15);text(row,x,top,9.5,regular,muted);top-=15}},
      pair(label: string,value: string,emphasis = false){
        const rows=wrap(label,125,9.5,emphasis?bold:regular)
        const values=wrap(value,105,emphasis?11:9.5,emphasis?bold:regular)
        const height=Math.max(rows.length,values.length)*14+13
        ensure(height)
        rows.forEach((row,index)=>text(row,x,top-index*14,9.5,emphasis?bold:regular,emphasis?ink:muted))
        values.forEach((row,index)=>right(row,x+238,top-index*14,emphasis?11:9.5,emphasis?bold:regular))
        top-=height;line(top+14,x,238)
      },
      charge(charge: NonNullable<InvoiceSummary['charges']>[number]){
        const title=wrap(charge.title||charge.type,238,9)
        const status=wrap(charge.status.replace(/[_-]+/g,' '),116,9)
        ensure(23+(title.length+status.length)*13)
        text(date(charge.date),x,top,9,regular,muted)
        const code=/^[A-Z]{3}$/.test(charge.currency)?charge.currency:currency
        right(money(charge.amount,code),x+238,top,9,bold);top-=15
        for(const row of status){text(row,x,top,9,bold);top-=13}
        for(const row of title){text(row,x,top,9,regular,muted);top-=13}
        top-=8;line(top+2,x,238);top-=12
      },
      gap(size = 14){top-=size},
      position(){return {pageIndex,top}},
    }
  }
  const costs=column(46)
  costs.title('Price breakdown')
  if(!summary.items.length) costs.paragraph('Itemized pricing is not available for this reservation.')
  for(const item of summary.items) costs.pair(item.title,money(item.amount))
  costs.gap(8)
  costs.pair('Total price',money(summary.total),true)
  const payments=column(311)
  payments.title('Payment status')
  const status=summary.balance==null||summary.paid==null ? 'Not available' : summary.balance<=0 ? 'Paid in full' : summary.paid>0 ? 'Partially paid' : 'Payment outstanding'
  payments.paragraph(status);payments.gap()
  payments.pair('Total paid',money(summary.paid))
  payments.pair('Balance due',money(summary.balance),true)
  if(summary.charges?.length || summary.chargesAvailable===false){
    payments.gap(10);payments.title('Charges & payments')
    if(summary.chargesAvailable===false) payments.paragraph('Payment activity is temporarily unavailable. Totals reflect the available booking data.')
    else for(const charge of summary.charges??[]) payments.charge(charge)
  }
  if(summary.cancellationPolicy?.trim()){
    payments.gap(12);payments.title('Cancellation policy');payments.paragraph(summary.cancellationPolicy)
  }
  const ends=[costs.position(),payments.position()]
  const lastPage=Math.max(...ends.map(end=>end.pageIndex))
  page=pdf.getPage(lastPage)
  y=Math.min(...ends.filter(end=>end.pageIndex===lastPage).map(end=>end.top))-28
  const hostContact=[summary.hostName,summary.hostPhone,summary.hostEmail].filter(Boolean).join(' | ')
  const hostLines=hostContact ? wrap(hostContact,503,8) : []
  if(y-40-hostLines.length*12<90){page=pdf.addPage([595.28,841.89]);header(true);y=675}
  line(y+13)
  if(hostLines.length){
    text('RESTNEST CONTACT',46,y,7,bold,gold);y-=15
    for(const row of hostLines){text(row,46,y,8,regular,muted);y-=12}
    y-=10
  }
  text('A booking summary, not a tax invoice or payment receipt.',46,y,8,regular,muted)
  text('Amounts reflect your reservation at the time of download.',46,y-13,8,regular,muted)
  pdf.getPages().forEach((sheet,index)=>{
    sheet.drawLine({start:{x:46,y:57},end:{x:549,y:57},color:gold,thickness:.6})
    sheet.drawText('RESTNEST HOSPITALITY',{x:46,y:39,font:regular,size:7,color:muted})
    sheet.drawText('info@restnest.ca',{x:252,y:39,font:regular,size:8,color:muted})
    sheet.drawText(`${index+1} / ${pdf.getPageCount()}`,{x:526,y:39,font:regular,size:8,color:muted})
  })
  return pdf.save()
}
