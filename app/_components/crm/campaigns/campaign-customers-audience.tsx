'use client'

import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useCrmMembers } from '@/src/hooks/use-crm-members'
import type { CrmCampaignOptionsDTO } from '@/types/crm-campaign'
import type { CrmCampaignCustomerFiltersDTO } from '@/types/crm-customer-campaign'
import type { CampaignDraft, DraftChange } from './campaign-draft'

const EMPTY_FILTERS: CrmCampaignCustomerFiltersDTO = {
  statuses: [],
  productIds: [],
  accountOwnerIds: [],
}

const STATUS_ITEMS = [
  { value: 'ACTIVE', label: 'Ativos' },
  { value: 'INACTIVE', label: 'Inativos' },
] as const

function toggled<T>(list: T[], value: T, checked: boolean): T[] {
  return checked ? [...list, value] : list.filter((item) => item !== value)
}

function positiveInt(value: string, max: number): number | undefined {
  const n = Number(value)
  return Number.isFinite(n) && n >= 1 ? Math.min(max, Math.floor(n)) : undefined
}

/** Members as account owners; loaded only once the source is on. */
function AccountOwnerFilter({
  workspaceId,
  selected,
  onChange,
}: {
  workspaceId: string
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const members = useCrmMembers(workspaceId)
  if ((members.data ?? []).length === 0) return null
  return (
    <fieldset className='flex flex-col gap-2'>
      <legend className='mb-1 text-sm'>Responsável pela conta</legend>
      {(members.data ?? []).map((member) => (
        <Label key={member.id} className='flex items-center gap-2 font-normal'>
          <Checkbox
            checked={selected.includes(member.id)}
            onCheckedChange={(checked) =>
              onChange(toggled(selected, member.id, checked === true))
            }
          />
          {member.name}
        </Label>
      ))}
    </fieldset>
  )
}

/**
 * "Clientes" source of the audience: the customers (CRM > Clientes) that match
 * the filters, reached through their person or company contacts. Turning it on
 * makes the campaign a relationship one unless a sales product was chosen.
 */
export function CampaignCustomersAudience({
  workspaceId,
  draft,
  onChange,
  options,
}: {
  workspaceId: string
  draft: CampaignDraft
  onChange: DraftChange
  options: CrmCampaignOptionsDTO
}) {
  const { audience } = draft
  const filters = audience.customers

  function setFilters(next: CrmCampaignCustomerFiltersDTO | undefined) {
    const { customers: _removed, ...rest } = audience
    onChange({ audience: next ? { ...rest, customers: next } : rest })
  }

  function patch(partial: Partial<CrmCampaignCustomerFiltersDTO>) {
    setFilters({ ...(filters ?? EMPTY_FILTERS), ...partial })
  }

  function toggleSource(on: boolean) {
    if (!on) return setFilters(undefined)
    const { customers: _removed, ...rest } = audience
    onChange({
      audience: { ...rest, customers: EMPTY_FILTERS },
      ...(draft.purpose === 'SALES' && !draft.productId
        ? { purpose: 'RELATIONSHIP' as const }
        : {}),
    })
  }

  return (
    <fieldset
      className='flex flex-col gap-4 rounded-xl border p-4'
      data-tour='campaign-customers-audience'
    >
      <legend className='px-1 font-medium text-sm'>Clientes</legend>
      <Label className='flex items-center justify-between gap-4 font-normal'>
        <span>
          <span className='block font-medium'>Falar com clientes</span>
          <span className='text-muted-foreground text-xs'>
            Os clientes do CRM, pelos contatos da pessoa ou da empresa. A
            campanha vira de relacionamento.
          </span>
        </span>
        <Switch
          aria-label='Falar com clientes'
          checked={Boolean(filters)}
          onCheckedChange={toggleSource}
        />
      </Label>

      {filters ? (
        <div className='flex flex-col gap-4'>
          <fieldset className='flex flex-col gap-2'>
            <legend className='mb-1 text-sm'>Situação</legend>
            <div className='flex flex-wrap gap-4'>
              {STATUS_ITEMS.map((item) => (
                <Label
                  key={item.value}
                  className='flex items-center gap-2 font-normal'
                >
                  <Checkbox
                    checked={filters.statuses.includes(item.value)}
                    onCheckedChange={(checked) =>
                      patch({
                        statuses: toggled(
                          filters.statuses,
                          item.value,
                          checked === true,
                        ),
                      })
                    }
                  />
                  {item.label}
                </Label>
              ))}
            </div>
            <p className='text-muted-foreground text-xs'>
              Sem nenhuma marcada, vale para ativos e inativos.
            </p>
          </fieldset>

          {options.products.length > 0 ? (
            <fieldset className='flex flex-col gap-2'>
              <legend className='mb-1 text-sm'>Produto contratado</legend>
              {options.products.map((product) => (
                <Label
                  key={product.id}
                  className='flex items-center gap-2 font-normal'
                >
                  <Checkbox
                    checked={filters.productIds.includes(product.id)}
                    onCheckedChange={(checked) =>
                      patch({
                        productIds: toggled(
                          filters.productIds,
                          product.id,
                          checked === true,
                        ),
                      })
                    }
                  />
                  {product.name}
                </Label>
              ))}
            </fieldset>
          ) : null}

          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor='customers-expiring'>
                Contrato vence em até (dias)
              </Label>
              <Input
                id='customers-expiring'
                type='number'
                min={1}
                max={730}
                placeholder='Qualquer'
                value={filters.contractExpiringInDays ?? ''}
                onChange={(e) =>
                  patch({
                    contractExpiringInDays: positiveInt(e.target.value, 730),
                  })
                }
              />
            </div>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor='customers-no-activity'>
                Sem atividade há (dias)
              </Label>
              <Input
                id='customers-no-activity'
                type='number'
                min={1}
                max={3650}
                placeholder='Qualquer'
                value={filters.noActivityDays ?? ''}
                onChange={(e) =>
                  patch({
                    noActivityDays: positiveInt(e.target.value, 3650),
                  })
                }
              />
            </div>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor='customers-since-from'>Cliente desde</Label>
              <Input
                id='customers-since-from'
                type='date'
                value={filters.customerSinceFrom ?? ''}
                onChange={(e) =>
                  patch({ customerSinceFrom: e.target.value || undefined })
                }
              />
            </div>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor='customers-since-to'>Cliente até</Label>
              <Input
                id='customers-since-to'
                type='date'
                value={filters.customerSinceTo ?? ''}
                onChange={(e) =>
                  patch({ customerSinceTo: e.target.value || undefined })
                }
              />
            </div>
          </div>

          <Label className='flex items-center justify-between gap-4 font-normal'>
            <span>
              <span className='block font-medium'>Contrato vencido</span>
              <span className='text-muted-foreground text-xs'>
                Tem contrato vencido e nenhum ativo.
              </span>
            </span>
            <Switch
              aria-label='Contrato vencido'
              checked={filters.contractExpired === true}
              onCheckedChange={(checked) =>
                patch({ contractExpired: checked || undefined })
              }
            />
          </Label>

          <Label className='flex items-center justify-between gap-4 font-normal'>
            <span>
              <span className='block font-medium'>Ativos em risco</span>
              <span className='text-muted-foreground text-xs'>
                Ativos sem atividade no prazo acima (60 dias, se vazio) ou com
                contrato vencido.
              </span>
            </span>
            <Switch
              aria-label='Ativos em risco'
              checked={filters.atRisk === true}
              onCheckedChange={(checked) =>
                patch({ atRisk: checked || undefined })
              }
            />
          </Label>

          <AccountOwnerFilter
            workspaceId={workspaceId}
            selected={filters.accountOwnerIds}
            onChange={(accountOwnerIds) => patch({ accountOwnerIds })}
          />
        </div>
      ) : null}
    </fieldset>
  )
}
