import type { ListingFeeSetting } from '../guest-portal/hostaway'
import { CheckoutError, type CheckoutAddOn, type CheckoutAddOnSelection } from './domain.ts'

export const hostawayFlag = (value: unknown) => value === 1 || value === true || value === '1' || value === 'true'

export function hostawayMoneyCents(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null
  const cents = Math.round(Number(value) * 100)
  return Number.isSafeInteger(cents) ? cents : null
}

const feeUnits: Record<string, string> = {
  reservation: 'per stay',
  stay: 'per stay',
  night: 'per night',
  guest: 'per guest',
  person: 'per guest',
}

export function readCheckoutAddOns(settings: ListingFeeSetting[], includedIds: ReadonlySet<number>): CheckoutAddOn[] {
  return settings.flatMap(fee => {
    const id = Number(fee?.id)
    if (!Number.isSafeInteger(id) || id < 1 || includedIds.has(id) || hostawayFlag(fee.isMandatory)
      || !Array.isArray(fee.appearsIn) || !fee.appearsIn.includes('bookingEngine') || !fee.feeType
      || fee.feeType === 'creditCardFee') return []
    const amount = hostawayMoneyCents(fee.amount)
    const amountType = fee.amountType?.toLowerCase()
    if (amount === null || amount < 0 || (amountType !== 'percent' && amountType !== 'flat')) return []
    const unit = fee.feeAppliedPer?.toLowerCase()
    return [{
      id,
      name: fee.feeType,
      title: fee.feeTitle?.trim() || fee.feeType.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, letter => letter.toUpperCase()),
      description: fee.feeDescription?.trim() || undefined,
      amount,
      amountType,
      unit: unit && Object.hasOwn(feeUnits, unit) ? feeUnits[unit] : undefined,
      maxQuantity: hostawayFlag(fee.isQuantitySelectable) ? maxAddOnQuantity : 1,
    }]
  })
}

export const maxAddOnQuantity = 10

export function requestedAddOns(value: unknown): CheckoutAddOnSelection[] {
  if (!Array.isArray(value) || value.length > 100) throw new CheckoutError('Invalid add-on selection.')
  const selections = value.map(entry => {
    if (!entry || typeof entry !== 'object') throw new CheckoutError('Invalid add-on selection.')
    const { id, quantity } = entry
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > maxAddOnQuantity) {
      throw new CheckoutError('Invalid add-on selection.')
    }
    return { id: id as number, quantity: quantity as number }
  })
  if (new Set(selections.map(({ id }) => id)).size !== selections.length) throw new CheckoutError('Invalid add-on selection.')
  return selections
}

export function selectCheckoutAddOns(options: CheckoutAddOn[], selections: CheckoutAddOnSelection[]) {
  return selections.map(({ id, quantity }) => {
    const option = options.find(item => item.id === id)
    if (!option || quantity > option.maxQuantity) {
      throw new CheckoutError('An add-on is no longer available with the selected quantity.', 409)
    }
    return { listingFeeSettingId: id, name: option.name, ...(option.maxQuantity > 1 ? { quantity } : {}) }
  })
}
