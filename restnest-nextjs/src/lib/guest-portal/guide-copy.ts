// Internal notes previously entered on the dedicated integration listing.
// Match only these known placeholders; preserve actual property instructions.
const internalNotes = [
  'TEST LISTING ONLY. This property is not available for accommodation or public booking.',
  'This listing is used only for RestNest staging and payment integration testing.',
  'Do not publish or connect this listing to external channels.',
]

export function guestGuideCopy(value: string | null | undefined): string {
  let copy = value ?? ''
  for (const note of internalNotes) {
    const escaped = note.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    copy = copy.replace(new RegExp(escaped, 'gi'), '')
  }
  return copy.replace(/\n[ \t]*\n[ \t]*\n/g, '\n\n').trim()
}
