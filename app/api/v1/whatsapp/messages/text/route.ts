import { apiV1Route } from '@/src/lib/api/v1-route'
import { SendV1WhatsAppTextSchema } from '@/src/schemas/api-v1.schema'
import { ApiV1Service } from '@/src/services/api-v1.service'

/** `steel zap send --text`, to a conversation, a contact or a number. */
export const POST = apiV1Route({
  access: 'write',
  module: 'COMMUNICATION',
  consent: 'POST /api/v1/whatsapp/messages/text',
  body: SendV1WhatsAppTextSchema,
  status: 201,
  handler: ({ session, body }) =>
    ApiV1Service.sendWhatsAppText(session.userId, session.workspaceId, body),
})
