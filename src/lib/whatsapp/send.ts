import 'server-only'
import type { WhatsAppConnection } from '@prisma/client'
import { whatsappProviderError } from '@/src/errors'
import { aiToolNotAllowed } from '@/src/errors/app-error'
import { decryptConnectionSecret } from '@/src/lib/crypto'
import { tenantScope } from '@/src/lib/db-scope'
import { consume, whatsappSendLimiter } from '@/src/lib/rate-limit'
import { err, ok, type Result } from '@/src/lib/result'
import { AiPendingActionRepository } from '@/src/repositories/ai-pending-action.repository'
import { WhatsAppContactBlockService } from '@/src/services/whatsapp-contact-block.service'
import { WhatsAppCostService } from '@/src/services/whatsapp-cost.service'
import {
  type SpendCapCheck,
  WhatsAppSpendCapService,
} from '@/src/services/whatsapp-spend-cap.service'
import { WhatsAppUsageService } from '@/src/services/whatsapp-usage.service'
import { withCredentials } from './connection-credentials'
import { readWorkspaceMedia } from './media'
import { createMetaClient } from './meta-client'
import { whatsappProviderMessage } from './provider-errors'
import type {
  WhatsAppCostContext,
  WhatsAppOutboundButtons,
  WhatsAppOutboundContact,
  WhatsAppOutboundEdit,
  WhatsAppOutboundFlow,
  WhatsAppOutboundList,
  WhatsAppOutboundMedia,
  WhatsAppOutboundReaction,
  WhatsAppOutboundTemplate,
  WhatsAppOutboundText,
  WhatsAppProviderClient,
  WhatsAppSendResult,
} from './types'
import { createWidgetClient } from './widget-client'
import { createZapiClient } from './zapi-client'

async function resolveClient(
  line: WhatsAppConnection,
): Promise<WhatsAppProviderClient> {
  const connection = await withCredentials(line)
  if (connection.provider === 'ZAPI') {
    if (!connection.zapiInstanceId || !connection.encryptedZapiToken) {
      throw new Error('Conexão Z-API sem credenciais configuradas')
    }
    const token = await decryptConnectionSecret(connection.encryptedZapiToken)
    const clientToken = connection.encryptedZapiClientToken
      ? await decryptConnectionSecret(connection.encryptedZapiClientToken)
      : undefined
    return createZapiClient({
      instanceId: connection.zapiInstanceId,
      token,
      clientToken,
    })
  }

  if (connection.provider === 'WIDGET') return createWidgetClient()

  if (
    !connection.metaPhoneNumberId ||
    !connection.metaWabaId ||
    !connection.encryptedMetaAccessToken
  ) {
    throw new Error('Conexão Meta sem credenciais configuradas')
  }
  const accessToken = await decryptConnectionSecret(
    connection.encryptedMetaAccessToken,
  )
  return createMetaClient({
    phoneNumberId: connection.metaPhoneNumberId,
    wabaId: connection.metaWabaId,
    accessToken,
  })
}

export interface WhatsAppSendOptions {
  /**
   * Skip the monthly Comunicação message limit (not checked, not counted).
   * Only for compliance replies such as the LGPD opt-out confirmation.
   */
  unmetered?: boolean
  /**
   * Why the message is sent (broadcast, agent, AI reply...) for the cost
   * analysis. Optional: a send without it is recorded as `OTHER`.
   */
  cost?: WhatsAppCostContext
}

/** Provider id of an accepted send, or null (reactions return nothing). */
function acceptedId(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null
  const id = (result as { providerMessageId?: unknown }).providerMessageId
  return typeof id === 'string' && id.length > 0 ? id : null
}

async function withProvider<T>(
  connection: WhatsAppConnection,
  op: (client: WhatsAppProviderClient) => Promise<T>,
  options: {
    metered: boolean
    /** Billing kind to record; omitted = nothing recorded (reactions). */
    costKind?: 'TEMPLATE' | 'SERVICE'
    to?: string
    cost?: WhatsAppCostContext
  },
): Promise<Result<T>> {
  // A tool of the AI sends only what a person confirmed (ADR 0104). Checked
  // here because the message leaves before the database sees its record.
  const tool = tenantScope()
  if (tool) {
    const confirmed = await AiPendingActionRepository.isConfirmed(
      tool.actionId,
      tool.workspaceId,
    )
    if (!confirmed.ok) return confirmed
    if (!confirmed.value) return err(aiToolNotAllowed())
  }

  // A contact blocked on this number never gets anything, whatever the path
  // (inbox, template, broadcast, campaign, chatbot, AI) — zap-block-contacts.
  if (options.to) {
    const allowed = await WhatsAppContactBlockService.assertCanSend(
      connection,
      options.to,
    )
    if (!allowed.ok) return allowed
  }

  const limit = await consume(whatsappSendLimiter, connection.id)
  if (!limit.ok) return limit

  // Monthly limits apply to the Comunicação module only (ServiceDesk
  // WhatsApp is a separate product line).
  const metered = options.metered && connection.module === 'COMMUNICATION'
  if (metered) {
    const allowed = await WhatsAppUsageService.assertCanSend(
      connection.workspaceId,
      'messages',
    )
    if (!allowed.ok) return allowed
  }

  // Monthly spending cap of the number (ADR 0064): only paid sends — Meta
  // templates of the Comunicação line. Service replies are never blocked.
  let capCheck: SpendCapCheck | null = null
  if (
    options.costKind === 'TEMPLATE' &&
    options.to &&
    connection.provider === 'META' &&
    connection.module === 'COMMUNICATION'
  ) {
    const checked = await WhatsAppSpendCapService.checkSend(connection, {
      to: options.to,
      templateCategory: options.cost?.templateCategory,
      lite: options.cost?.viaMarketingLite,
    })
    if (!checked.ok) return checked
    capCheck = checked.value
  }

  try {
    const client = await resolveClient(connection)
    const result = await op(client)
    if (metered) {
      await WhatsAppUsageService.record(connection.workspaceId, 'messages')
    }
    // Only a message the provider accepted (it returned an id) is recorded.
    const providerMessageId = acceptedId(result)
    if (options.costKind && options.to && providerMessageId) {
      // Never fails the send: the cost service swallows and logs its errors.
      await WhatsAppCostService.record({
        connection,
        kind: options.costKind,
        to: options.to,
        context: options.cost,
        providerMessageId,
      })
      if (capCheck) await WhatsAppSpendCapService.afterSend(capCheck)
    }
    return ok(result)
  } catch (error) {
    return err(whatsappProviderError(whatsappProviderMessage(error)))
  }
}

/**
 * Meta recommends uploading the file over sending a link, and a refused voice
 * note then fails right away, with a reason, instead of minutes later.
 */
async function readVoiceNote(
  connection: WhatsAppConnection,
  { type, mediaUrl }: WhatsAppOutboundMedia,
): Promise<Buffer | undefined> {
  if (connection.provider !== 'META' || type !== 'audio') return undefined
  const stored = await readWorkspaceMedia(connection.workspaceId, mediaUrl)
  if (!stored.ok) return undefined
  const { body } = stored.value
  return body.toString('latin1', 0, 4) === 'OggS' ? body : undefined
}

export const WhatsAppSend = {
  text(
    connection: WhatsAppConnection,
    input: WhatsAppOutboundText,
    options?: WhatsAppSendOptions,
  ): Promise<Result<WhatsAppSendResult>> {
    return withProvider(connection, (client) => client.sendText(input), {
      metered: !options?.unmetered,
      costKind: 'SERVICE',
      to: input.to,
      cost: options?.cost,
    })
  },

  media(
    connection: WhatsAppConnection,
    input: WhatsAppOutboundMedia,
    options?: WhatsAppSendOptions,
  ): Promise<Result<WhatsAppSendResult>> {
    return withProvider(
      connection,
      async (client) =>
        client.sendMedia({
          ...input,
          voiceNote: await readVoiceNote(connection, input),
        }),
      {
        metered: !options?.unmetered,
        costKind: 'SERVICE',
        to: input.to,
        cost: options?.cost,
      },
    )
  },

  template(
    connection: WhatsAppConnection,
    input: WhatsAppOutboundTemplate,
    options?: WhatsAppSendOptions,
  ): Promise<Result<WhatsAppSendResult>> {
    return withProvider(connection, (client) => client.sendTemplate(input), {
      metered: !options?.unmetered,
      costKind: 'TEMPLATE',
      to: input.to,
      cost: options?.cost,
    })
  },

  contact(
    connection: WhatsAppConnection,
    input: WhatsAppOutboundContact,
    options?: WhatsAppSendOptions,
  ): Promise<Result<WhatsAppSendResult>> {
    return withProvider(connection, (client) => client.sendContact(input), {
      metered: !options?.unmetered,
      costKind: 'SERVICE',
      to: input.to,
      cost: options?.cost,
    })
  },

  buttons(
    connection: WhatsAppConnection,
    input: WhatsAppOutboundButtons,
    options?: WhatsAppSendOptions,
  ): Promise<Result<WhatsAppSendResult>> {
    return withProvider(connection, (client) => client.sendButtons(input), {
      metered: !options?.unmetered,
      costKind: 'SERVICE',
      to: input.to,
      cost: options?.cost,
    })
  },

  list(
    connection: WhatsAppConnection,
    input: WhatsAppOutboundList,
    options?: WhatsAppSendOptions,
  ): Promise<Result<WhatsAppSendResult>> {
    return withProvider(
      connection,
      (client) => {
        if (!client.sendList) {
          throw new Error(
            'Listas interativas só funcionam em conexões da API oficial da Meta',
          )
        }
        return client.sendList(input)
      },
      {
        metered: !options?.unmetered,
        costKind: 'SERVICE',
        to: input.to,
        cost: options?.cost,
      },
    )
  },

  flow(
    connection: WhatsAppConnection,
    input: WhatsAppOutboundFlow,
    options?: WhatsAppSendOptions,
  ): Promise<Result<WhatsAppSendResult>> {
    return withProvider(
      connection,
      (client) => {
        if (!client.sendFlow) {
          throw new Error(
            'WhatsApp Flows só funcionam em conexões da API oficial da Meta',
          )
        }
        return client.sendFlow(input)
      },
      {
        metered: !options?.unmetered,
        costKind: 'SERVICE',
        to: input.to,
        cost: options?.cost,
      },
    )
  },

  reaction(
    connection: WhatsAppConnection,
    input: WhatsAppOutboundReaction,
  ): Promise<Result<void>> {
    // Reactions are not messages: never metered.
    return withProvider(connection, (client) => client.sendReaction(input), {
      metered: false,
      to: input.to,
    })
  },

  edit(
    connection: WhatsAppConnection,
    input: WhatsAppOutboundEdit,
  ): Promise<Result<void>> {
    // The message was already counted when it was sent: never metered.
    return withProvider(
      connection,
      async (client) => {
        if (!client.editText) {
          throw new Error('Este número não permite editar mensagens enviadas')
        }
        await client.editText(input)
      },
      { metered: false, to: input.to },
    )
  },
}
