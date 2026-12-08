'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import {
  createCrmPriceList,
  deleteCrmPriceList,
  replaceCrmPriceListItems,
  useCrmPriceLists,
} from '@/src/hooks/use-crm-price-lists'
import type { CrmProductDTO } from '@/types/crm-product'
import { KIND_LABELS, useCatalogItems } from './product-service-picker'

function PriceEditor({
  workspaceId,
  priceListId,
  catalog,
  initial,
  onSaved,
}: {
  workspaceId: string
  priceListId: string
  catalog: CrmProductDTO[]
  initial: Record<string, number>
  onSaved: () => void
}) {
  const [draft, setDraft] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(initial).map(([id, price]) => [id, String(price)]),
    ),
  )
  const [saving, setSaving] = React.useState(false)

  async function save() {
    const items = catalog
      .filter((product) => (draft[product.id] ?? '').trim() !== '')
      .map((product) => ({
        productId: product.id,
        price: Math.max(0, Number(draft[product.id]) || 0),
      }))
    setSaving(true)
    const result = await replaceCrmPriceListItems(
      workspaceId,
      priceListId,
      items,
    )
    setSaving(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível salvar os preços.')
      return
    }
    notify.success('Preços salvos.')
    onSaved()
  }

  return (
    <div className='flex flex-col gap-2'>
      {catalog.map((product) => (
        <label
          key={product.id}
          className='flex items-center gap-2 text-sm'
          htmlFor={`price-${priceListId}-${product.id}`}
        >
          <span className='min-w-0 flex-1 truncate'>
            {product.name}{' '}
            <span className='text-muted-foreground text-xs'>
              {KIND_LABELS[product.kind]}
            </span>
          </span>
          <Input
            id={`price-${priceListId}-${product.id}`}
            type='number'
            min={0}
            step='0.01'
            className='h-8 w-28'
            placeholder={String(product.unitPrice)}
            value={draft[product.id] ?? ''}
            onChange={(e) =>
              setDraft((cur) => ({ ...cur, [product.id]: e.target.value }))
            }
          />
        </label>
      ))}
      <Button size='sm' onClick={save} disabled={saving} className='self-end'>
        Salvar preços
      </Button>
    </div>
  )
}

/** "Tabelas de preços": create lists and set a price per catalog item. */
export function CrmPriceListsPanel({ workspaceId }: { workspaceId: string }) {
  const { lists, refetch } = useCrmPriceLists(workspaceId)
  const { items: catalog } = useCatalogItems(workspaceId)
  const [name, setName] = React.useState('')
  const [openId, setOpenId] = React.useState<string | null>(null)

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    const result = await createCrmPriceList(workspaceId, { name: name.trim() })
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível criar a tabela.')
      return
    }
    setName('')
    await refetch()
  }

  async function handleDelete(priceListId: string) {
    const result = await deleteCrmPriceList(workspaceId, priceListId)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível remover a tabela.')
      return
    }
    await refetch()
  }

  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button size='xs' variant='outline'>
            Tabelas de preços
          </Button>
        }
      />
      <DialogContent className='w-full sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>Tabelas de preços</DialogTitle>
          <DialogDescription>
            O preço da tabela vira o padrão ao vincular itens a uma
            oportunidade. Cada item continua aceitando preço manual.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleCreate} className='flex gap-2'>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder='Nome da nova tabela'
            aria-label='Nome da tabela de preços'
            className='h-8'
          />
          <Button size='sm' type='submit' disabled={!name.trim()}>
            Criar
          </Button>
        </form>
        <div className='flex max-h-96 flex-col gap-2 overflow-y-auto'>
          {lists.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              Nenhuma tabela ainda. Sem tabela, vale o preço do catálogo.
            </p>
          ) : (
            lists.map((list) => (
              <div
                key={list.id}
                className='flex flex-col gap-2 rounded-lg border p-2'
              >
                <div className='flex items-center gap-2'>
                  <button
                    type='button'
                    className='min-w-0 flex-1 truncate text-left font-medium text-sm'
                    onClick={() =>
                      setOpenId((cur) => (cur === list.id ? null : list.id))
                    }
                  >
                    {list.name}
                  </button>
                  <span className='text-muted-foreground text-xs'>
                    {list.currency} · {list.items.length} preço
                    {list.items.length === 1 ? '' : 's'}
                  </span>
                  <ConfirmAction
                    trigger={
                      <Button variant='ghost' size='xs'>
                        Remover
                      </Button>
                    }
                    title='Remover esta tabela?'
                    description={`"${list.name}" deixa de ser opção nas oportunidades.`}
                    confirmLabel='Remover'
                    onConfirm={() => handleDelete(list.id)}
                  />
                </div>
                {openId === list.id ? (
                  <PriceEditor
                    workspaceId={workspaceId}
                    priceListId={list.id}
                    catalog={catalog}
                    initial={Object.fromEntries(
                      list.items.map((item) => [item.productId, item.price]),
                    )}
                    onSaved={refetch}
                  />
                ) : null}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
