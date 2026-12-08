'use client'

import { AiMagicIcon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
import { BUY_INTENT_LABELS } from '@/src/lib/whatsapp/conversation-insights'
import type { WhatsAppConversationDTO } from '@/types/whatsapp-conversation'

const SECTIONS = [
  ['needs', 'Necessidades'],
  ['questions', 'Dúvidas'],
  ['objections', 'Objeções'],
] as const

/**
 * Strip above the messages with the AI reading of the attendance and the
 * lead/campaign the conversation came from. Renders nothing while there is
 * neither a reading nor a link.
 */
export function WhatsappInsightsBanner({
  conversation,
}: {
  conversation: Pick<
    WhatsAppConversationDTO,
    'lead' | 'crmCampaign' | 'aiInsights'
  >
}) {
  const params = useParams<{ 'workspace-slug'?: string }>()
  const slug = params?.['workspace-slug']
  const { lead, crmCampaign, aiInsights } = conversation
  if (!lead && !crmCampaign && !aiInsights) return null

  return (
    <div
      className='flex items-start gap-2 border-b bg-muted px-4 py-2 text-sm'
      data-testid='whatsapp-insights-banner'
    >
      <SteelIcon
        icon={AiMagicIcon}
        className='mt-0.5 size-4 shrink-0 text-muted-foreground'
      />
      <div className='min-w-0 space-y-1'>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
          {lead ? (
            <span>
              Lead:{' '}
              {slug ? (
                <Link
                  href={`/${slug}/crm/leads`}
                  className='font-medium underline underline-offset-2'
                >
                  {lead.name}
                </Link>
              ) : (
                <span className='font-medium'>{lead.name}</span>
              )}
            </span>
          ) : null}
          {crmCampaign ? (
            <span>
              Campanha: <span className='font-medium'>{crmCampaign.name}</span>
            </span>
          ) : null}
          {aiInsights?.interestProduct ? (
            <span>
              Produto:{' '}
              <span className='font-medium'>{aiInsights.interestProduct}</span>
            </span>
          ) : null}
          {aiInsights ? (
            <Badge variant='outline'>
              Intenção de compra: {BUY_INTENT_LABELS[aiInsights.buyIntent]}
            </Badge>
          ) : null}
        </div>
        {aiInsights
          ? SECTIONS.map(([key, label]) =>
              aiInsights[key].length > 0 ? (
                <p key={key} className='text-muted-foreground text-xs'>
                  <span className='font-medium text-foreground'>{label}:</span>{' '}
                  {aiInsights[key].join('; ')}
                </p>
              ) : null,
            )
          : null}
      </div>
    </div>
  )
}
