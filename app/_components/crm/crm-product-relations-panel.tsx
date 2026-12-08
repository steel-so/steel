'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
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
  useCreateCrmProductRelation,
  useCrmProductRelations,
  useDeleteCrmProductRelation,
} from '@/src/hooks/use-crm-product-relations'
import { PRODUCT_RELATION_LABELS } from '@/src/lib/crm-customer-recommendations'
import {
  CRM_PRODUCT_RELATION_KINDS,
  type CrmProductRelationKindValue,
} from '@/src/schemas/crm-product-relation.schema'
import { useCatalogItems } from './product-service-picker'

const selectClass =
  'h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'

function RelationsEditor({
  workspaceId,
  productId,
}: {
  workspaceId: string
  productId: string
}) {
  const { items: catalog } = useCatalogItems(workspaceId)
  const { data: relations = [] } = useCrmProductRelations(
    workspaceId,
    productId,
  )
  const create = useCreateCrmProductRelation(workspaceId, productId)
  const remove = useDeleteCrmProductRelation(workspaceId, productId)
  const [relatedId, setRelatedId] = React.useState('')
  const [relation, setRelation] =
    React.useState<CrmProductRelationKindValue>('COMPLEMENT')
  const [minAge, setMinAge] = React.useState('')
  const [note, setNote] = React.useState('')

  async function add(event: React.FormEvent) {
    event.preventDefault()
    if (!relatedId) return
    try {
      await create.mutateAsync({
        relatedProductId: relatedId,
        relation,
        minContractAgeDays: minAge.trim() ? Number(minAge) : null,
        note: note.trim() || null,
      })
      setRelatedId('')
      setMinAge('')
      setNote('')
      notify.success('Relação adicionada')
    } catch (error) {
      notify.error(error)
    }
  }

  async function drop(relationId: string) {
    try {
      await remove.mutateAsync(relationId)
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <div className='flex flex-col gap-3'>
      {relations.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          Nenhuma relação para este produto.
        </p>
      ) : (
        <ul className='divide-y rounded-lg border'>
          {relations.map((item) => (
            <li
              key={item.id}
              className='flex items-center gap-3 px-3 py-2 text-sm'
            >
              <div className='min-w-0 flex-1'>
                <p className='truncate font-medium'>
                  {PRODUCT_RELATION_LABELS[item.relation]}:{' '}
                  {item.relatedProductName}
                </p>
                <p className='text-muted-foreground text-xs'>
                  {item.minContractAgeDays !== null
                    ? `Após ${item.minContractAgeDays} dias de contrato`
                    : 'Sem tempo mínimo'}
                  {item.note ? ` · ${item.note}` : ''}
                </p>
              </div>
              <Button
                size='xs'
                variant='ghost'
                disabled={remove.isPending}
                onClick={() => void drop(item.id)}
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className='flex flex-col gap-2'>
        <div className='flex gap-2'>
          <select
            aria-label='Produto relacionado'
            className={selectClass}
            value={relatedId}
            onChange={(event) => setRelatedId(event.target.value)}
          >
            <option value=''>Produto relacionado</option>
            {catalog
              .filter((item) => item.id !== productId)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
          <select
            aria-label='Tipo de relação'
            className={selectClass}
            value={relation}
            onChange={(event) =>
              setRelation(event.target.value as CrmProductRelationKindValue)
            }
          >
            {CRM_PRODUCT_RELATION_KINDS.map((value) => (
              <option key={value} value={value}>
                {PRODUCT_RELATION_LABELS[value]}
              </option>
            ))}
          </select>
        </div>
        <div className='flex gap-2'>
          <Input
            type='number'
            min={0}
            aria-label='Tempo mínimo de contrato (dias)'
            placeholder='Tempo mínimo (dias)'
            className='w-48'
            value={minAge}
            onChange={(event) => setMinAge(event.target.value)}
          />
          <Input
            aria-label='Observação'
            placeholder='Observação (opcional)'
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        <Button
          type='submit'
          size='sm'
          className='self-end'
          disabled={create.isPending || !relatedId}
        >
          Adicionar relação
        </Button>
      </form>
    </div>
  )
}

/**
 * "Relações entre produtos": complements, upgrades and cross-sells the manager
 * defines; they feed the expansion suggestions on the customer page.
 */
export function CrmProductRelationsPanel({
  workspaceId,
}: {
  workspaceId: string
}) {
  const { items: catalog } = useCatalogItems(workspaceId)
  const [productId, setProductId] = React.useState('')

  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button size='xs' variant='outline'>
            Relações entre produtos
          </Button>
        }
      />
      <DialogContent className='w-full sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>Relações entre produtos</DialogTitle>
          <DialogDescription>
            Defina o que combina com cada produto. Os clientes que já têm o
            produto veem a sugestão na página deles.
          </DialogDescription>
        </DialogHeader>
        <select
          aria-label='Produto de origem'
          className={selectClass}
          value={productId}
          onChange={(event) => setProductId(event.target.value)}
        >
          <option value=''>Escolha o produto</option>
          {catalog.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        {productId ? (
          <RelationsEditor workspaceId={workspaceId} productId={productId} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
