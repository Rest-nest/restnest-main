export function dueNowCents({ totalCents, balanceDueDate }: { totalCents: number; balanceDueDate?: string }) {
  return balanceDueDate ? Math.ceil(totalCents / 2) : totalCents
}
