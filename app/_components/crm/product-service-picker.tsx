'use client'

import { Add01Icon, Delete02Icon } from '@hugeicons-pro/core-stroke-rounded'
import * as React from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import type { CrmCatalogItemKindDTO, CrmProductDTO } from '@/types/crm-product'

export const KIND_LABELS: Record<CrmCatalogItemKindDTO, string> = {
  PRODUCT: 'Produto',
  SERVICE: 'Serviço',
  PLAN: 'Plano',
}

const moneyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 2,
})

/** Active catalog items (products and services) of the workspace. */
export function useCatalogItems(workspaceId: string) {
  const { items, isLoading } = useCrmResourceList<CrmProductDTO>(
    workspaceId,
    'products',
  )
  const active = React.useMemo(() => items.filter((p) => p.active), [items])
  return { items: active, isLoading }
}

/**
 * Multi-select popover over the products and services catalog. Controlled:
 * the parent owns the selected ids. `footer` renders under the list (e.g. a
 * confirm button).
 */
export function ProductServicePicker({
  items,
  selectedIds,
  onToggle,
  trigger,
  footer,
  open,
  onOpenChange,
}: {
  items: CrmProductDTO[]
  selectedIds: string[]
  onToggle: (id: string) => void
  trigger: React.ReactElement
  footer?: React.ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const [query, setQuery] = React.useState('')
  const needle = query.trim().toLowerCase()
  const visible = needle
    ? items.filter(
        (p) =>
          p.name.toLowerCase().includes(needle) ||
          (p.sku ?? '').toLowerCase().includes(needle),
      )
    : items

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent align='start' className='w-80 gap-2 p-2'>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='Buscar produtos, planos e serviços…'
          aria-label='Buscar produtos, planos e serviços'
          className='h-8'
        />
        <div className='flex max-h-64 flex-col overflow-y-auto'>
          {visible.length === 0 ? (
            <p className='px-2 py-3 text-muted-foreground text-xs'>
              Nenhum item do catálogo encontrado.
            </p>
          ) : (
            visible.map((item) => (
              <div
                key={item.id}
                className='flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted'
              >
                <Checkbox
                  id={`catalog-${item.id}`}
                  checked={selectedIds.includes(item.id)}
                  onCheckedChange={() => onToggle(item.id)}
                  aria-label={item.name}
                />
                <label
                  htmlFor={`catalog-${item.id}`}
                  className='flex min-w-0 flex-1 cursor-pointer flex-col'
                >
                  <span className='truncate text-sm'>{item.name}</span>
                  <span className='text-muted-foreground text-xs'>
                    {KIND_LABELS[item.kind]} · {moneyFmt.format(item.unitPrice)}
                  </span>
                </label>
              </div>
            ))
          )}
        </div>
        {footer}
      </PopoverContent>
    </Popover>
  )
}

export type LinkedItemDraft = {
  productId: string
  quantity: number
  discountPct: number
}

/**
 * "Produtos e serviços" field of the create-opportunity dialog: pick one or
 * more catalog items, adjust quantity and remove. The value is sent as
 * `lineItems` in the create request.
 */
export function LinkedItemsField({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: string
  value: unknown
  onChange: (next: LinkedItemDraft[]) => void
}) {
  const { items } = useCatalogItems(workspaceId)
  const drafts = Array.isArray(value) ? (value as LinkedItemDraft[]) : []
  const byId = React.useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  )

  function toggle(id: string) {
    if (drafts.some((d) => d.productId === id)) {
      onChange(drafts.filter((d) => d.productId !== id))
    } else {
      onChange([...drafts, { productId: id, quantity: 1, discountPct: 0 }])
    }
  }

  function patch(id: string, next: Partial<LinkedItemDraft>) {
    onChange(drafts.map((d) => (d.productId === id ? { ...d, ...next } : d)))
  }

  const total = drafts.reduce((sum, d) => {
    const item = byId.get(d.productId)
    if (!item) return sum
    return sum + d.quantity * item.unitPrice * (1 - d.discountPct / 100)
  }, 0)

  return (
    <div className='flex flex-col gap-2'>
      {drafts.map((d) => {
        const item = byId.get(d.productId)
        return (
          <div
            key={d.productId}
            className='flex items-center gap-2 rounded-md border p-2'
          >
            <span className='min-w-0 flex-1 truncate text-sm'>
              {item?.name ?? 'Item'}
            </span>
            <Input
              type='number'
              min={1}
              value={d.quantity}
              onChange={(e) =>
                patch(d.productId, {
                  quantity: Math.max(
                    1,
                    Math.floor(Number(e.target.value)) || 1,
                  ),
                })
              }
              className='h-8 w-16'
              aria-label={`Quantidade de ${item?.name ?? 'item'}`}
            />
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              aria-label={`Remover ${item?.name ?? 'item'}`}
              onClick={() => toggle(d.productId)}
            >
              <SteelIcon
                icon={Delete02Icon}
                strokeWidth={2}
                className='size-4'
              />
            </Button>
          </div>
        )
      })}
      <div className='flex items-center justify-between gap-2'>
        <ProductServicePicker
          items={items}
          selectedIds={drafts.map((d) => d.productId)}
          onToggle={toggle}
          trigger={
            <Button type='button' size='sm' variant='outline'>
              <SteelIcon icon={Add01Icon} strokeWidth={2} className='size-4' />
              {drafts.length > 0
                ? 'Editar produtos e serviços'
                : 'Vincular produtos e serviços'}
            </Button>
          }
        />
        {drafts.length > 0 ? (
          <span className='text-muted-foreground text-xs tabular-nums'>
            Total: {moneyFmt.format(total)}
          </span>
        ) : null}
      </div>
    </div>
  )
}
