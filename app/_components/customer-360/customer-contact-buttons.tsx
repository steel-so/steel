'use client'

import {
  CallButton,
  WhatsAppButton,
} from '@/app/_components/contact-actions/contact-buttons'
import type { ContactTarget } from '@/src/lib/contact-actions'

/**
 * "WhatsApp" and "Ligar" for a CRM person, company or deal: the shared
 * platform buttons side by side. `hasPhone` is only passed when the caller
 * already knows the record has no number (a person); companies and deals are
 * resolved by the server.
 */
export function CustomerContactButtons({
  workspaceId,
  slug,
  target,
  hasPhone = true,
  size = 'sm',
}: {
  workspaceId: string
  slug: string
  target: ContactTarget
  hasPhone?: boolean
  size?: 'sm' | 'xs'
}) {
  const props = { workspaceId, slug, target, hasPhone, size }
  return (
    <div className='flex flex-wrap items-center gap-2'>
      <WhatsAppButton {...props} />
      <CallButton {...props} />
    </div>
  )
}
