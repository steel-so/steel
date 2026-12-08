'use client'

import { Add01Icon, Delete02Icon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import * as React from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { notify } from '@/lib/notify'
import {
  createCrmOpportunityLineItem,
  deleteCrmOpportunityLineItem,
  updateCrmOpportunityLineItem,
  useCrmOpportunityLineItems,
} from '@/src/hooks/use-crm-opportunity-line-item'
import {
  resolveCrmPrices,
  useCrmPriceLists,
} from '@/src/hooks/use-crm-price-lists'
import type { Option } from '@/src/hooks/use-crm-workspace-lookups'
import { summarizeLineItems } from '@/src/lib/crm-line-item-total'
import type { CrmOpportunityLineItemDTO } from '@/types/crm-opportunity'
import type { CrmProductDTO } from '@/types/crm-product'
import { ProductServicePicker } from './product-service-picker'

const moneyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 2,
})

const NONE = '__none__'
const NO_LIST = '__catalog__'

const BILLING_SUFFIX = {
  ONE_TIME: '',
  MONTHLY: '/mês',
  YEARLY: '/ano',
} as const

/**
 * Itens de uma oportunidade. Cada mutação chama a API (que recalcula o
 * `total`) e dá refetch; `onChanged` avisa a grade para resync do valor.
 */
export function CrmOpportunityLineItems({
  workspaceId,
  opportunityId,
  productOptions,
  catalog,
  slug,
  onChanged,
}: {
  workspaceId: string
  /** Workspace slug, used to link to the products catalog when it is empty. */
  slug?: string
  opportunityId: string
  productOptions: Option[]
  /** Active products and services; enables the multi-select picker. */
  catalog?: CrmProductDTO[]
  onChanged?: () => void
}) {
  const { items, isLoading, refetch } = useCrmOpportunityLineItems(
    workspaceId,
    opportunityId,
  )
  const [busy, setBusy] = React.useState(false)
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [pending, setPending] = React.useState<string[]>([])
  const hasCatalog = (catalog?.length ?? 0) > 0
  const priceLists = useCrmPriceLists(workspaceId, hasCatalog)
  const activeLists = priceLists.lists.filter((list) => list.active)
  const [priceListId, setPriceListId] = React.useState(NO_LIST)

  const summary = summarizeLineItems(items)

  async function afterMutation(result: { ok: boolean; message?: string }) {
    setBusy(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível salvar o item.')
      return
    }
    await refetch()
    onChanged?.()
  }

  async function handleAdd() {
    setBusy(true)
    await afterMutation(
      await createCrmOpportunityLineItem(workspaceId, opportunityId, {
        name: 'Novo item',
        quantity: 1,
      }),
    )
  }

  function togglePending(id: string) {
    setPending((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
    )
  }

  /** Links every selected catalog item as its own line item (snapshot). */
  async function handleLinkSelected() {
    const chosen = (catalog ?? []).filter((p) => pending.includes(p.id))
    if (chosen.length === 0) return
    setBusy(true)
    // The price list only defaults the price; the line stays editable.
    const resolved = await resolveCrmPrices(
      workspaceId,
      priceListId === NO_LIST ? undefined : priceListId,
      chosen.map((product) => product.id),
    )
    const priceById = new Map(resolved.map((r) => [r.productId, r.unitPrice]))
    for (const product of chosen) {
      const res = await createCrmOpportunityLineItem(
        workspaceId,
        opportunityId,
        {
          productId: product.id,
          name: product.name,
          quantity: 1,
          unitPrice: priceById.get(product.id) ?? product.unitPrice,
          billingType: product.billingType,
        },
      )
      if (!res.ok) {
        await afterMutation(res)
        return
      }
    }
    setPending([])
    setPickerOpen(false)
    await afterMutation({ ok: true })
  }

  async function handleProduct(
    item: CrmOpportunityLineItemDTO,
    productId: string,
  ) {
    if (productId === (item.productId ?? NONE)) return
    setBusy(true)
    // Atualização atômica: a API copia nome/preço do produto escolhido; em
    // "avulso" apenas desvincula, mantendo os valores atuais do item.
    await afterMutation(
      await updateCrmOpportunityLineItem(workspaceId, opportunityId, item.id, {
        productId: productId === NONE ? null : productId,
      }),
    )
  }

  async function handlePatch(
    item: CrmOpportunityLineItemDTO,
    patch: Partial<
      Pick<
        CrmOpportunityLineItemDTO,
        'name' | 'quantity' | 'unitPrice' | 'discountPct'
      >
    >,
  ) {
    setBusy(true)
    await afterMutation(
      await updateCrmOpportunityLineItem(
        workspaceId,
        opportunityId,
        item.id,
        patch,
      ),
    )
  }

  async function handleDelete(item: CrmOpportunityLineItemDTO) {
    setBusy(true)
    await afterMutation(
      await deleteCrmOpportunityLineItem(workspaceId, opportunityId, item.id),
    )
  }

  return (
    <div className='flex flex-col gap-3'>
      <div className='flex items-center justify-between'>
        <div className='flex flex-col'>
          <span className='font-medium text-sm'>Produtos e serviços</span>
          <span className='text-muted-foreground text-xs'>
            O total dos itens é uma referência: o valor da oportunidade continua
            sendo o campo Valor.
          </span>
        </div>
        <div className='flex items-center gap-1'>
          {activeLists.length > 0 ? (
            <Select
              value={priceListId}
              onValueChange={(v) => setPriceListId((v as string) ?? NO_LIST)}
            >
              <SelectTrigger size='sm' aria-label='Tabela de preços'>
                <span className='truncate'>
                  {activeLists.find((list) => list.id === priceListId)?.name ??
                    'Preço do catálogo'}
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_LIST}>Preço do catálogo</SelectItem>
                {activeLists.map((list) => (
                  <SelectItem key={list.id} value={list.id}>
                    {list.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {hasCatalog ? (
            <ProductServicePicker
              items={catalog ?? []}
              selectedIds={pending}
              onToggle={togglePending}
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              trigger={
                <Button size='sm' variant='outline' disabled={busy}>
                  <SteelIcon
                    icon={Add01Icon}
                    strokeWidth={2}
                    className='size-4'
                  />
                  Vincular
                </Button>
              }
              footer={
                <Button
                  size='sm'
                  disabled={busy || pending.length === 0}
                  onClick={() => void handleLinkSelected()}
                >
                  {pending.length > 0
                    ? `Adicionar ${pending.length} selecionado${pending.length > 1 ? 's' : ''}`
                    : 'Selecione itens'}
                </Button>
              }
            />
          ) : null}
          <Button
            size='sm'
            variant='outline'
            onClick={handleAdd}
            disabled={busy}
          >
            {hasCatalog ? 'Item avulso' : 'Adicionar'}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className='text-muted-foreground text-sm'>Carregando…</p>
      ) : items.length === 0 ? (
        <div className='flex flex-col gap-1 text-muted-foreground text-sm'>
          <p>Sem itens. O valor da oportunidade é editável manualmente.</p>
          {productOptions.length === 0 && slug ? (
            <p>
              Ainda não há produtos ou serviços cadastrados.{' '}
              <Link
                href={`/${slug}/crm/products`}
                className='text-foreground underline underline-offset-2'
              >
                Cadastre produtos e serviços
              </Link>{' '}
              para vinculá-los aqui.
            </p>
          ) : null}
        </div>
      ) : (
        <div className='flex flex-col gap-2'>
          {items.map((item) => (
            <div
              // updatedAt na chave remonta os inputs não controlados quando a
              // API muda valores (ex.: preço copiado ao trocar o produto).
              key={`${item.id}:${item.updatedAt}`}
              className='flex flex-col gap-2 rounded-lg border p-2.5'
            >
              <div className='flex items-center gap-2'>
                {productOptions.length > 0 ? (
                  <Select
                    value={item.productId ?? NONE}
                    onValueChange={(v) =>
                      handleProduct(item, (v as string) ?? NONE)
                    }
                  >
                    <SelectTrigger size='sm' className='flex-1'>
                      <span className='truncate'>{item.name}</span>
                    </SelectTrigger>
                    <SelectContent className='max-h-72'>
                      <SelectItem value={NONE}>— avulso —</SelectItem>
                      {productOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    defaultValue={item.name}
                    className='h-8 flex-1'
                    onBlur={(e) => {
                      if (e.target.value !== item.name) {
                        handlePatch(item, { name: e.target.value })
                      }
                    }}
                    aria-label='Nome do item'
                  />
                )}
                <ConfirmAction
                  trigger={
                    <Button
                      variant='ghost'
                      size='icon-sm'
                      disabled={busy}
                      aria-label='Remover item'
                    >
                      <SteelIcon
                        icon={Delete02Icon}
                        strokeWidth={2}
                        className='size-4'
                      />
                    </Button>
                  }
                  title='Remover este item?'
                  description={`"${item.name}" sai da oportunidade. Não é possível desfazer.`}
                  confirmLabel='Remover'
                  onConfirm={() => handleDelete(item)}
                />
              </div>

              <div className='flex items-center gap-2 text-sm'>
                <span className='flex items-center gap-1'>
                  <span className='text-muted-foreground text-xs'>Qtd</span>
                  <Input
                    type='number'
                    min={1}
                    defaultValue={item.quantity}
                    className='h-8 w-16'
                    onBlur={(e) => {
                      const q = Math.max(1, Number(e.target.value) || 1)
                      if (q !== item.quantity)
                        handlePatch(item, { quantity: q })
                    }}
                    aria-label='Quantidade'
                  />
                </span>
                <span className='flex items-center gap-1'>
                  <span className='text-muted-foreground text-xs'>Preço</span>
                  <Input
                    type='number'
                    min={0}
                    step='0.01'
                    defaultValue={item.unitPrice}
                    className='h-8 w-24'
                    onBlur={(e) => {
                      const p = Math.max(0, Number(e.target.value) || 0)
                      if (p !== item.unitPrice)
                        handlePatch(item, { unitPrice: p })
                    }}
                    aria-label='Preço unitário'
                  />
                </span>
                <span className='flex items-center gap-1'>
                  <span className='text-muted-foreground text-xs'>Desc%</span>
                  <Input
                    type='number'
                    min={0}
                    max={100}
                    defaultValue={item.discountPct}
                    className='h-8 w-16'
                    onBlur={(e) => {
                      const d = Math.min(
                        100,
                        Math.max(0, Number(e.target.value) || 0),
                      )
                      if (d !== item.discountPct)
                        handlePatch(item, { discountPct: d })
                    }}
                    aria-label='Desconto percentual'
                  />
                </span>
                <span className='ml-auto font-medium tabular-nums'>
                  {moneyFmt.format(item.total)}
                  {BILLING_SUFFIX[item.billingType]}
                </span>
              </div>
            </div>
          ))}

          <div className='flex flex-col gap-1 border-t pt-2 text-sm'>
            {summary.discountTotal > 0 ? (
              <>
                <div className='flex items-center justify-between text-muted-foreground'>
                  <span>Subtotal</span>
                  <span className='tabular-nums'>
                    {moneyFmt.format(summary.subtotal)}
                  </span>
                </div>
                <div className='flex items-center justify-between text-muted-foreground'>
                  <span>Descontos</span>
                  <span className='tabular-nums'>
                    −{moneyFmt.format(summary.discountTotal)}
                  </span>
                </div>
              </>
            ) : null}
            <div className='flex items-center justify-between'>
              <span className='text-muted-foreground'>Total</span>
              <span className='font-semibold tabular-nums'>
                {moneyFmt.format(summary.total)}
              </span>
            </div>
            {summary.monthlyRecurring > 0 ? (
              <div className='flex items-center justify-between text-muted-foreground'>
                <span>Recorrência mensal</span>
                <span className='tabular-nums'>
                  {moneyFmt.format(summary.monthlyRecurring)}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
