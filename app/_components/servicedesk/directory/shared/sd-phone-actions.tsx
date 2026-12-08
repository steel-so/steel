'use client'

import {
  CallButton,
  WhatsAppButton,
} from '@/app/_components/contact-actions/contact-buttons'
import { formatPhone } from '@/src/lib/servicedesk/document'

/**
 * A directory phone with the platform's own "Ligar" and "WhatsApp" buttons:
 * the number never leaves the app (no external phone or chat link). The
 * contact is found or created from the number, so a customer with no CRM
 * record works.
 */
export function SdPhoneActions({
  workspaceId,
  slug,
  phone,
  name,
  whatsapp = true,
}: {
  workspaceId: string
  slug: string
  phone: string
  name: string
  /** Offer the chat too; a landline-only field passes `false`. */
  whatsapp?: boolean
}) {
  const target = { phone, name }
  return (
    <span className='inline-flex items-center gap-1.5'>
      <span className='whitespace-nowrap font-medium'>
        {formatPhone(phone)}
      </span>
      <CallButton
        workspaceId={workspaceId}
        slug={slug}
        target={target}
        variant='icon'
        size='xs'
        label={`Ligar para ${name}`}
      />
      {whatsapp ? (
        <WhatsAppButton
          workspaceId={workspaceId}
          slug={slug}
          target={target}
          variant='icon'
          size='xs'
          label={`Abrir conversa no WhatsApp com ${name}`}
        />
      ) : null}
    </span>
  )
}
