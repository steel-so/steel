import type { WhatsAppMessageDTO } from '@/types/whatsapp-message'

/** WhatsApp itself stops accepting edits 15 minutes after the send. */
export const MESSAGE_EDIT_WINDOW_MS = 15 * 60 * 1000

type EditableFields = Pick<
  WhatsAppMessageDTO,
  'direction' | 'type' | 'status' | 'buttons'
> & { createdAt: string | Date }

/** The Meta Cloud API has no call to edit a message the business sent. */
export function providerEditsMessages(provider: string | undefined): boolean {
  return provider === 'ZAPI'
}

/** Why the message cannot be edited (pt-BR), or null when it can. */
export function messageEditRefusal(
  message: EditableFields,
  now: number,
): string | null {
  if (message.direction !== 'OUT') {
    return 'Só dá para editar mensagens enviadas por você ou pela equipe.'
  }
  if (message.type !== 'TEXT' || message.buttons?.length) {
    return 'Só dá para editar mensagens de texto sem botões.'
  }
  if (message.status === 'FAILED' || message.status === 'PENDING') {
    return 'Esta mensagem ainda não foi enviada ao contato.'
  }
  if (now - new Date(message.createdAt).getTime() > MESSAGE_EDIT_WINDOW_MS) {
    return 'O WhatsApp só permite editar uma mensagem até 15 minutos depois do envio.'
  }
  return null
}
