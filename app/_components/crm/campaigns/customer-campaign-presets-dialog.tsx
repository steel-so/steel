'use client'

import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  useCreateCrmCampaignFromPreset,
  useCrmCustomerCampaignPresets,
} from '@/src/hooks/use-crm-customer-campaigns'
import type { CrmCustomerCampaignPresetDTO } from '@/types/crm-customer-campaign'

/**
 * Ready-made campaigns for customers (recovery of inactive customers, expired
 * contracts, active customers at risk). Picking one creates a DRAFT and opens
 * it in the wizard: nothing is sent before the manager reviews and launches.
 */
export function CustomerCampaignPresetsDialog({
  workspaceId,
  slug,
  open,
  onOpenChange,
}: {
  workspaceId: string
  slug: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const presets = useCrmCustomerCampaignPresets(workspaceId, open)
  const create = useCreateCrmCampaignFromPreset(workspaceId)

  function choose(preset: CrmCustomerCampaignPresetDTO) {
    create.mutate(
      { presetId: preset.id },
      {
        onSuccess: (campaign) => {
          onOpenChange(false)
          if (!campaign.whatsappEnabled) {
            notify.info(
              'Rascunho criado só com e-mail: ligue o WhatsApp no passo Conteúdo se tiver uma conexão.',
            )
          }
          router.push(`/${slug}/crm/campaigns/${campaign.id}`)
        },
        onError: (error) => notify.error(error, 'Erro ao criar a campanha'),
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Campanhas para clientes</DialogTitle>
          <DialogDescription>
            Escolha um modelo: criamos o rascunho com o público, as mensagens e
            a sequência. Nada é enviado até você revisar e lançar.
          </DialogDescription>
        </DialogHeader>
        {presets.isLoading ? (
          <div className='flex flex-col gap-2'>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className='h-20 rounded-lg' />
            ))}
          </div>
        ) : (
          <ul className='flex flex-col gap-2'>
            {(presets.data ?? []).map((preset) => (
              <li
                key={preset.id}
                className='flex items-start justify-between gap-3 rounded-lg border p-3'
              >
                <div className='min-w-0'>
                  <p className='font-medium text-sm'>{preset.name}</p>
                  <p className='text-muted-foreground text-xs'>
                    {preset.description}
                  </p>
                </div>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  disabled={create.isPending}
                  aria-label={`Usar ${preset.name}`}
                  onClick={() => choose(preset)}
                >
                  Usar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
