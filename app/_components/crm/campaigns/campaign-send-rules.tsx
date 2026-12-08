'use client'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import type { CrmCampaignOptionsDTO } from '@/types/crm-campaign'
import type { CampaignDraft } from './campaign-draft'

const NONE = '__none__'

function numberOrNull(value: string, max: number): number | null {
  const n = Number(value)
  return Number.isFinite(n) && n >= 1 ? Math.min(max, Math.floor(n)) : null
}

export function CampaignSendRules({
  draft,
  onChange,
  options,
}: {
  draft: CampaignDraft
  onChange: (patch: Partial<CampaignDraft>) => void
  options: CrmCampaignOptionsDTO
}) {
  const bothChannels = draft.emailEnabled && draft.whatsappEnabled
  const sales = draft.purpose === 'SALES'

  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-col gap-1.5'>
        <Label htmlFor='campaign-purpose'>Tipo de campanha</Label>
        <Select
          value={draft.purpose}
          onValueChange={(value) =>
            onChange({ purpose: value === 'SALES' ? 'SALES' : 'RELATIONSHIP' })
          }
        >
          <SelectTrigger id='campaign-purpose' className='w-full'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value='SALES'>Vendas</SelectItem>
            <SelectItem value='RELATIONSHIP'>Relacionamento</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {sales ? (
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='campaign-product'>Produto da campanha</Label>
          <Select
            value={draft.productId ?? NONE}
            onValueChange={(value) =>
              onChange({ productId: value === NONE ? null : value })
            }
          >
            <SelectTrigger id='campaign-product' className='w-full'>
              <SelectValue placeholder='Sem produto' />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Sem produto</SelectItem>
              {options.products.map((product) => (
                <SelectItem key={product.id} value={product.id}>
                  {product.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className='text-muted-foreground text-xs'>
            Quem está negociando este produto não recebe a campanha.
          </p>
        </div>
      ) : null}

      {bothChannels ? (
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='campaign-first-channel'>Canal que sai primeiro</Label>
          <Select
            value={draft.firstChannel}
            onValueChange={(value) =>
              onChange({
                firstChannel: value === 'WHATSAPP' ? 'WHATSAPP' : 'EMAIL',
              })
            }
          >
            <SelectTrigger id='campaign-first-channel' className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='EMAIL'>E-mail</SelectItem>
              <SelectItem value='WHATSAPP'>WhatsApp</SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div className='flex flex-col gap-1.5'>
        <Label htmlFor='campaign-max-attempts'>
          Máximo de tentativas por contato (30 dias)
        </Label>
        <Input
          id='campaign-max-attempts'
          type='number'
          min={1}
          max={50}
          className='w-32'
          placeholder='Sem limite'
          value={draft.maxAttemptsPerLead ?? ''}
          onChange={(e) =>
            onChange({ maxAttemptsPerLead: numberOrNull(e.target.value, 50) })
          }
        />
      </div>

      <Label className='flex items-center justify-between gap-4 font-normal'>
        <span>
          <span className='block font-medium'>Parar quando responder</span>
          <span className='text-muted-foreground text-xs'>
            Quem responde no WhatsApp não recebe os próximos envios.
          </span>
        </span>
        <Switch
          checked={draft.stopOnReply}
          onCheckedChange={(checked) => onChange({ stopOnReply: checked })}
        />
      </Label>

      <div className='flex flex-col gap-1.5'>
        <Label htmlFor='campaign-fallback'>
          Quem não responder vai para a campanha de relacionamento
        </Label>
        <Select
          value={draft.fallbackCampaignId ?? NONE}
          onValueChange={(value) =>
            onChange({
              fallbackCampaignId: value === NONE ? null : value,
              fallbackAfterDays:
                value === NONE ? null : (draft.fallbackAfterDays ?? 7),
            })
          }
        >
          <SelectTrigger id='campaign-fallback' className='w-full'>
            <SelectValue placeholder='Nenhuma' />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Nenhuma</SelectItem>
            {options.relationshipCampaigns.map((campaign) => (
              <SelectItem key={campaign.id} value={campaign.id}>
                {campaign.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {draft.fallbackCampaignId ? (
          <div className='flex items-center gap-2 text-sm'>
            Depois de
            <Input
              aria-label='Dias sem resposta'
              type='number'
              min={1}
              max={365}
              className='w-20'
              value={draft.fallbackAfterDays ?? 7}
              onChange={(e) =>
                onChange({
                  fallbackAfterDays: numberOrNull(e.target.value, 365) ?? 7,
                })
              }
            />
            dias sem resposta
          </div>
        ) : null}
      </div>
    </div>
  )
}
