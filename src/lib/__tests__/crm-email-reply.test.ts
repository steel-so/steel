import { describe, expect, it } from 'vitest'
import { isAutomatedEmailReply } from '../crm-email-reply'

describe('isAutomatedEmailReply', () => {
  it.each([
    ['MAILER-DAEMON@mail.acme.com', 'Re: proposta'],
    ['postmaster@acme.com', 'Re: proposta'],
    ['no-reply@acme.com', 'Re: proposta'],
    ['noreply@acme.com', undefined],
    ['jane@acme.com', 'Undeliverable: Proposta Steel'],
    ['jane@acme.com', 'Delivery Status Notification (Failure)'],
    ['jane@acme.com', 'Out of office: Proposta'],
    ['jane@acme.com', 'Automatic reply: Proposta'],
    ['jane@acme.com', 'Resposta automática: Proposta'],
    ['jane@acme.com', 'Fora do escritório'],
    ['jane@acme.com', 'Mensagem não entregue'],
  ])('should flag %s / %s as automated', (fromEmail, subject) => {
    expect(isAutomatedEmailReply({ fromEmail, subject })).toBe(true)
  })

  it.each([
    ['jane@acme.com', 'Re: Proposta Steel'],
    ['jane@acme.com', undefined],
    ['jane@acme.com', 'Podemos conversar sobre o escritório novo?'],
    ['noreplyfan@acme.com', 'Oi'],
  ])('should keep %s / %s as a real answer', (fromEmail, subject) => {
    expect(isAutomatedEmailReply({ fromEmail, subject })).toBe(false)
  })
})
