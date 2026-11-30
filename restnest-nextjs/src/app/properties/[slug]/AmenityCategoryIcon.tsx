const categoryIcons = new Map([
  ['outdoor & views', 'M2 19l6-10 4 6 3-4 7 8H2zM16 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0z'],
  ['indoor comfort', 'M5 12V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M5 18v2m14-2v2M5 12a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2a2 2 0 0 0-4 0v1H7v-1a2 2 0 0 0-2-2z'],
  ['location & access', 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0zM14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'],
  ['outdoor & recreation', 'M12 21V9m0 7-4-3m4 1 4-3M7 17a4 4 0 0 1-2.5-7.1 4 4 0 0 1 3.4-5.2 4.3 4.3 0 0 1 8.2 0 4 4 0 0 1 3.4 5.2A4 4 0 0 1 17 17H7z'],
  ['kitchen', 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M19 21V3c-3 2-4 5-4 10h4'],
  ['safety', 'M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10zm-3-10 2 2 4-4'],
  ['parking', 'M3 16v-4l2-5a2 2 0 0 1 2-1h10a2 2 0 0 1 2 1l2 5v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zm0-4h18M5 17v2m14-2v2M7 14.5h.01m10 0h.01'],
  ['bathroom amenities', 'M3 12h18v2a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-2zm3 6-1 2m13-2 1 2M6 12V6a2 2 0 0 1 4 0v1'],
  ['laundry', 'M4 3h16v18H4zM4 8h16M7 5.5h.01m3 0h.01M16 14.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0z'],
  ['entertainment', 'M3 6h18v12H3zm5 15h8m-4-3v3m-2-12 5 3-5 3V9z'],
  ['technology', 'M2 11 12 3l10 8M5 10v10h14V10M8.5 13.5a6 6 0 0 1 7 0M10 16a3.5 3.5 0 0 1 4 0m-2 2h.01'],
])

const defaultIcon = 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'

export default function AmenityCategoryIcon({ category }: { category: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-5">
      <path strokeLinecap="round" strokeLinejoin="round" d={categoryIcons.get(category.toLowerCase()) ?? defaultIcon} />
    </svg>
  )
}
