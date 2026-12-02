export const POINTS_PER_CAD = 2
export const REDEEM_POINTS_PER_CAD = 100
export const STAY_REDEMPTION_PERCENT = 10

export function earnedPoints(eligibleCents: number): number {
  if (!Number.isSafeInteger(eligibleCents) || eligibleCents < 0) return 0
  return Math.floor(eligibleCents * POINTS_PER_CAD / 100)
}

export function maximumStayRedemptionPoints(eligibleCents: number): number {
  if (!Number.isSafeInteger(eligibleCents) || eligibleCents < 0) return 0
  const creditCents = Math.floor(eligibleCents * STAY_REDEMPTION_PERCENT / 100)
  return Math.floor(creditCents / 100) * REDEEM_POINTS_PER_CAD
}

export function validRedemptionPoints(points: number): boolean {
  return Number.isSafeInteger(points) && points >= REDEEM_POINTS_PER_CAD && points % REDEEM_POINTS_PER_CAD === 0
}
