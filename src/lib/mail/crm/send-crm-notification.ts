import {
  CrmNotificationEmail,
  type CrmNotificationEmailProps,
} from '@/components/emails/crm/crm-notification'
import { sendEmail } from '../send'

/** E-mail channel of the CRM notification catalog; `sendEmail` honors `MAIL_DRY_RUN`. */
export async function sendCrmNotificationEmail(
  props: CrmNotificationEmailProps & {
    to: string
    /** One e-mail per notice, even when the delivery is retried. */
    idempotencyKey?: string
  },
) {
  const { to, idempotencyKey, ...emailProps } = props
  return sendEmail(
    {
      to: [to],
      subject: emailProps.title,
      react: CrmNotificationEmail(emailProps),
      tags: [{ name: 'kind', value: 'crm-notification' }],
    },
    idempotencyKey ? { idempotencyKey } : {},
  )
}
