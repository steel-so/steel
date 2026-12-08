/** Line item total: quantity x unit price, minus the percentage discount. */
export function computeLineItemTotal(
  quantity: number,
  unitPrice: number,
  discountPct: number,
): number {
  return quantity * unitPrice * (1 - discountPct / 100)
}

type SummarizableItem = {
  quantity: number
  unitPrice: number
  discountPct: number
  billingType: 'ONE_TIME' | 'MONTHLY' | 'YEARLY'
}

export interface LineItemsSummary {
  /** Sum of quantity x unit price, before discounts. */
  subtotal: number
  discountTotal: number
  total: number
  /** Recurring revenue normalised to one month (yearly items / 12). */
  monthlyRecurring: number
  oneTime: number
}

const round2 = (value: number) => Math.round(value * 100) / 100

/** Totals shown on the opportunity: gross, discounts, net and recurring split. */
export function summarizeLineItems(
  items: SummarizableItem[],
): LineItemsSummary {
  let subtotal = 0
  let total = 0
  let monthlyRecurring = 0
  let oneTime = 0
  for (const item of items) {
    const net = computeLineItemTotal(
      item.quantity,
      item.unitPrice,
      item.discountPct,
    )
    subtotal += item.quantity * item.unitPrice
    total += net
    if (item.billingType === 'MONTHLY') monthlyRecurring += net
    else if (item.billingType === 'YEARLY') monthlyRecurring += net / 12
    else oneTime += net
  }
  return {
    subtotal: round2(subtotal),
    discountTotal: round2(subtotal - total),
    total: round2(total),
    monthlyRecurring: round2(monthlyRecurring),
    oneTime: round2(oneTime),
  }
}
