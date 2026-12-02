'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { notify } from '@/lib/notify'
import {
  createCrmOpportunityLineItem,
  deleteCrmOpportunityLineItem,
} from '@/src/hooks/use-crm-opportunity-line-item'
import type { CrmOpportunityLineItemSummaryDTO } from '@/types/crm-opportunity'
import type { CrmProductDTO } from '@/types/crm-product'
import { ProductServicePicker } from './product-service-picker'

export function OpportunityProductsCell({
  workspaceId,
  opportunityId,
  lineItems,
  catalog,
  canEdit,
  onChanged,
}: {
  workspaceId: string
  opportunityId: string
  lineItems: CrmOpportunityLineItemSummaryDTO[]
  catalog: CrmProductDTO[]
  canEdit: boolean
  onChanged: () => void
}) {
  const [busy, setBusy] = React.useState(false)
  const selectedIds = lineItems.flatMap((item) =>
    item.productId ? [item.productId] : [],
  )

  async function toggle(productId: string) {
    if (busy) return
    const existing = lineItems.find((item) => item.productId === productId)
    const product = catalog.find((p) => p.id === productId)
    if (!existing && !product) return
    setBusy(true)
    const result = existing
      ? await deleteCrmOpportunityLineItem(
          workspaceId,
          opportunityId,
          existing.id,
        )
      : await createCrmOpportunityLineItem(workspaceId, opportunityId, {
          productId,
          name: product?.name,
          quantity: 1,
          unitPrice: product?.unitPrice,
        })
    setBusy(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível salvar o item.')
      return
    }
    onChanged()
  }

  const label =
    lineItems.length === 0
      ? 'Vincular…'
      : lineItems.length === 1
        ? lineItems[0].name
        : `${lineItems.length} itens`

  return (
    <ProductServicePicker
      items={catalog}
      selectedIds={selectedIds}
      onToggle={toggle}
      trigger={
        <Button
          type='button'
          variant='ghost'
          size='sm'
          disabled={!canEdit || busy}
          className='h-full w-full justify-start truncate px-2 font-normal'
        >
          {label}
        </Button>
      }
    />
  )
}
