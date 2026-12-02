import { maximumStayRedemptionPoints, validRedemptionPoints } from '../guest-portal/reward-policy.ts'

type PricedQuote = { totalCents: number; components: readonly { cents: number; kind: string }[] }

export function liveCreditLimit(quote: PricedQuote, balance: number) {
  const accommodation = quote.components.reduce((sum, item) =>
    item.kind === 'accommodation' || item.kind === 'discount' ? sum + item.cents : sum, 0)
  return Math.max(0, Math.min(maximumStayRedemptionPoints(accommodation), Math.floor(balance / 100) * 100,
    Math.floor((quote.totalCents - 1) / 100) * 100))
}

export function validLiveCredit(points: unknown, maximum: number): points is number {
  return points === 0 || (typeof points === 'number' && validRedemptionPoints(points) && points <= maximum)
}

export function hostawayCreditComponent(points: number) {
  return {
    type: 'discount', name: 'restnestRewardsCredit', alias: 'restnestRewardsCredit', title: 'RestNest Rewards credit',
    value: -points / 100, total: -points / 100, isIncludedInTotalPrice: 1, isOverriddenByUser: 1, isMandatory: 0, isDeleted: 0,
  }
}
