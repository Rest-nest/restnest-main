export const BALANCE_LEAD_DAYS = 45

export function dueNowCents({ totalCents, balanceDueDate }: { totalCents: number; balanceDueDate?: string }) {
  return balanceDueDate ? Math.ceil(totalCents / 2) : totalCents
}
