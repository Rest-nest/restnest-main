import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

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
  const ink = rgb(.17,.18,.19), gold = rgb(.675,.584,.463), muted = rgb(.46,.45,.43), surface = rgb(.975,.967,.95), rule = rgb(.89,.87,.83)
  let page = pdf.addPage([595.28,841.89])
  let y = 0
  const clean = (value: string) => value.replace(/[\r\n\t]+/g,' ').replace(/[^\x20-\x7e\xa0-\xff]/g,'-')
  const text = (value: string, x: number, top: number, size = 10, font = regular, color = ink) => page.drawText(clean(value),{x,y:top,size,font,color})
  const right = (value: string, top: number, size = 10, font = regular, color = ink) => text(value,535-font.widthOfTextAtSize(clean(value),size),top,size,font,color)
  const wrap = (value: string, width: number, size = 10, font = regular) => {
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
  const line = (top: number) => page.drawLine({start:{x:46,y:top},end:{x:549,y:top},color:rule,thickness:.6})
  const header = (continued = false) => {
    page.drawImage(image,{x:46,y:752,width:42,height:42})
    text('RestNest',100,772,25,heading)
    right('BOOKING DOCUMENT',779,8,bold,gold)
    right(summary.number,760,9,regular,muted)
    line(733)
    text(continued?'Price details, continued':'Invoice summary',46,691,32,heading)
    text(continued?'Your reservation breakdown':'Your stay, clearly detailed.',46,668,10,regular,muted)
    y=635
  }
  const ensure = (height: number) => { if(y-height<92) { page=pdf.addPage([595.28,841.89]); header(true) } }
  const money = (value: number | null) => value==null?'Not available':new Intl.NumberFormat('en-CA',{style:'currency',currency:summary.currency}).format(value)
  const date = (value: string | null) => {
    const parsed = value ? new Date(value.slice(0,10)+'T12:00:00Z') : null
    return !parsed || Number.isNaN(parsed.getTime())?'To be confirmed':new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(parsed)
  }
  header()
  const property = wrap(summary.property,455,20,heading)
  const guest = wrap('Prepared for '+summary.guest,455)
  const boxHeight=108+property.length*23+guest.length*14
  page.drawRectangle({x:46,y:y-boxHeight,width:503,height:boxHeight,color:surface})
  text('YOUR RESERVATION',66,y-22,8,bold,gold)
  let boxY=y-48
  property.forEach(value=>{text(value,66,boxY,20,heading);boxY-=23})
  guest.forEach(value=>{text(value,66,boxY,10,regular,muted);boxY-=14})
  const dateY=y-boxHeight+44
  ;[['CHECK-IN',date(summary.checkIn)],['CHECK-OUT',date(summary.checkOut)],['CURRENCY',summary.currency]].forEach((item,index)=>{
    text(item[0],66+index*171,dateY,8,bold,gold)
    text(item[1],66+index*171,dateY-19)
  })
  y-=boxHeight+32
  text('Cost of your stay',46,y,21,heading);y-=28
  page.drawRectangle({x:46,y:y-12,width:503,height:29,color:surface})
  text('DESCRIPTION',58,y,8,bold,muted);right('AMOUNT ('+summary.currency+')',y,8,bold,muted);y-=32
  if(!summary.items.length){text('Itemized pricing is not available for this reservation.',58,y,10,regular,muted);y-=29}
  for(const item of summary.items){
    let first=true
    for(const value of wrap(item.title,340)){
      ensure(26);text(value,58,y,10,regular,muted)
      if(first){right(money(item.amount),y);first=false}
      y-=15
    }
    y-=9;line(y);y-=19
  }
  ensure(174)
  text('Total '+summary.currency,58,y,11,bold);right(money(summary.total),y,17,bold);y-=31
  text('Paid to date',58,y,10,regular,muted);right(money(summary.paid),y);y-=20
  page.drawRectangle({x:46,y:y-43,width:503,height:43,color:ink})
  text('Remaining balance',60,y-27,11,bold,rgb(1,1,1));right(money(summary.balance),y-27,16,bold,rgb(1,1,1));y-=65
  text('ABOUT THIS DOCUMENT',46,y,7,bold,gold);y-=16
  text('A booking summary, not a tax invoice or payment receipt.',46,y,9,regular,muted);y-=14
  text('Amounts reflect your reservation at the time of download.',46,y,9,regular,muted)
  pdf.getPages().forEach((sheet,index)=>{
    sheet.drawLine({start:{x:46,y:57},end:{x:549,y:57},color:gold,thickness:.6})
    sheet.drawText('RESTNEST HOSPITALITY',{x:46,y:39,font:regular,size:7,color:muted})
    sheet.drawText('info@restnest.ca',{x:252,y:39,font:regular,size:8,color:muted})
    sheet.drawText(`${index+1} / ${pdf.getPageCount()}`,{x:526,y:39,font:regular,size:8,color:muted})
  })
  return pdf.save()
}
