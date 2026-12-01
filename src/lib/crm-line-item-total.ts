/** Line item total: quantity x unit price, minus the percentage discount. */
export function computeLineItemTotal(
  quantity: number,
  unitPrice: number,
  discountPct: number,
): number {
  return quantity * unitPrice * (1 - discountPct / 100)
}
