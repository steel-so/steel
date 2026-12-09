import type {
  WhatsAppBroadcastStatus,
  WhatsAppConversationStatus,
} from '@prisma/client'

export const WA_CONVERSATION_STATUS_LABELS: Record<
  WhatsAppConversationStatus,
  string
> = {
  NEW: 'Nova',
  IN_PROGRESS: 'Em atendimento',
  CLOSED: 'Encerrada',
}

export const WA_BROADCAST_STATUS_LABELS: Record<
  WhatsAppBroadcastStatus,
  string
> = {
  DRAFT: 'Rascunho',
  QUEUED: 'Agendada',
  RUNNING: 'Enviando',
  PAUSED: 'Pausada',
  DONE: 'Concluída',
  FAILED: 'Falhou',
}
