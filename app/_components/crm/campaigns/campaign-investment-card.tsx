'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { notify } from '@/lib/notify'
import { useUpdateCrmCampaign } from '@/src/hooks/use-crm-campaigns'
import type { CrmCampaignDetailDTO } from '@/types/crm-campaign'
import { CampaignInvestmentField } from './campaign-investment-field'

/** Investment of a campaign that already left the wizard (still editable). */
export function CampaignInvestmentCard({
  workspaceId,
  campaign,
}: {
  workspaceId: string
  campaign: CrmCampaignDetailDTO
}) {
  const update = useUpdateCrmCampaign(workspaceId, campaign.id)
  const [value, setValue] = useState<number | null>(campaign.investmentAmount)
  const dirty = value !== campaign.investmentAmount

  return (
    <section
      aria-label='Investimento'
      className='flex min-w-0 flex-col gap-3 rounded-xl border p-4'
    >
      <CampaignInvestmentField
        id='campaign-dashboard-investment'
        value={campaign.investmentAmount}
        onChange={setValue}
      />
      <div>
        <Button
          size='sm'
          disabled={!dirty || update.isPending}
          onClick={() =>
            update.mutate(
              { investmentAmount: value },
              {
                onSuccess: () => notify.success('Investimento salvo'),
                onError: (error) =>
                  notify.error(error, 'Erro ao salvar o investimento'),
              },
            )
          }
        >
          Salvar investimento
        </Button>
      </div>
    </section>
  )
}
