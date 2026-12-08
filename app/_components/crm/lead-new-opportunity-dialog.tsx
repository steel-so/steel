'use client'

import { useState } from 'react'
import { useCatalogItems } from '@/app/_components/crm/product-service-picker'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { notify } from '@/lib/notify'
import { isApiErrorCode } from '@/src/hooks/_fetch'
import { useCreateLeadOpportunity } from '@/src/hooks/use-crm-opportunity-actions'

/**
 * "Nova oportunidade" from a lead: name, optional primary product and value.
 * A lead holds many opportunities; a second open one for the same product is
 * refused until the user confirms.
 */
export function LeadNewOpportunityDialog({
  workspaceId,
  leadId,
  defaultName,
  open,
  onOpenChange,
}: {
  workspaceId: string
  leadId: string
  defaultName?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [name, setName] = useState(defaultName ?? '')
  const [productId, setProductId] = useState('')
  const [amount, setAmount] = useState('')
  const [duplicate, setDuplicate] = useState(false)
  const { items: catalog } = useCatalogItems(workspaceId)
  const create = useCreateLeadOpportunity(workspaceId)

  function submit(allowDuplicateProduct: boolean) {
    create.mutate(
      {
        name: name.trim(),
        leadId,
        ...(productId ? { productId } : {}),
        ...(amount ? { amount: Number(amount) } : {}),
        ...(allowDuplicateProduct ? { allowDuplicateProduct } : {}),
      },
      {
        onSuccess: () => {
          notify.success('Oportunidade criada')
          setName('')
          setProductId('')
          setAmount('')
          setDuplicate(false)
          onOpenChange(false)
        },
        onError: (error) => {
          if (isApiErrorCode(error, 'CRM_OPPORTUNITY_DUPLICATE_PRODUCT')) {
            setDuplicate(true)
            return
          }
          notify.error(error, 'Erro ao criar a oportunidade')
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova oportunidade</DialogTitle>
          <DialogDescription>
            Cada produto negociado com o lead pode ter a sua própria
            oportunidade.
          </DialogDescription>
        </DialogHeader>
        <div className='grid gap-4'>
          <div className='grid gap-1.5'>
            <Label htmlFor='new-opportunity-name'>Nome</Label>
            <Input
              id='new-opportunity-name'
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setDuplicate(false)
              }}
            />
          </div>
          <div className='grid gap-1.5'>
            <Label htmlFor='new-opportunity-product'>Produto</Label>
            <select
              id='new-opportunity-product'
              value={productId}
              onChange={(event) => {
                setProductId(event.target.value)
                setDuplicate(false)
              }}
              className='h-9 rounded-md border bg-background px-3 text-sm'
            >
              <option value=''>Sem produto</option>
              {catalog.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </div>
          <div className='grid gap-1.5'>
            <Label htmlFor='new-opportunity-amount'>Valor (opcional)</Label>
            <Input
              id='new-opportunity-amount'
              type='number'
              min={0}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
        </div>
        {duplicate ? (
          <p role='alert' className='text-sm text-amber-600'>
            Este lead já tem uma oportunidade em aberto para este produto. Criar
            mesmo assim?
          </p>
        ) : null}
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!name.trim() || create.isPending}
            onClick={() => submit(duplicate)}
          >
            {duplicate ? 'Criar mesmo assim' : 'Criar oportunidade'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
