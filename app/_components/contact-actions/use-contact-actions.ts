'use client'

import { useMutation } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useWebPhone } from '@/app/_components/webphone/webphone-context'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { notify } from '@/lib/notify'
import { apiFetch, isApiErrorCode } from '@/src/hooks/_fetch'
import { useSteelAiCapabilities } from '@/src/hooks/use-steel-ai'
import { useUser } from '@/src/hooks/use-user'
import { useWhatsAppConnections } from '@/src/hooks/use-whatsapp-connections'
import { useStartWhatsAppPhoneCall } from '@/src/hooks/use-whatsapp-conversations'
import {
  type ActionAvailability,
  buildOpenRequest,
  type CallSetupInput,
  type ContactOpenOptions,
  type ContactTarget,
  callSetupHint,
  connectedConnections,
  conversationHref,
  NO_CONNECTION_MESSAGE,
  OPTED_OUT_MESSAGE,
  type OpenedContactConversation,
  whatsappAvailability,
} from '@/src/lib/contact-actions'
import { toStoredPhone } from '@/src/lib/phone-br'
import type { WhatsAppConnectionDTO } from '@/types/whatsapp-connection'

/**
 * What decides whether the "WhatsApp" and "Ligar" buttons work: the module,
 * the permission to start conversations, the record having a phone and a
 * connected number. `pending` is true until the workspace capabilities are
 * known, so a button never flashes enabled and then turns off.
 */
export function useContactAvailability(
  workspaceId: string,
  options: { hasPhone?: boolean } = {},
): {
  pending: boolean
  availability: ActionAvailability
  connections: WhatsAppConnectionDTO[]
} {
  const capabilities = useSteelAiCapabilities(workspaceId)
  const canCreate = useCan('conversations', 'CREATE')
  const modules = capabilities.data?.modules ?? []
  const hasModule = modules.includes('COMMUNICATION')
  const connections = useWhatsAppConnections(workspaceId, {
    enabled: hasModule && canCreate,
  })

  return {
    pending: capabilities.isPending,
    availability: whatsappAvailability({
      modules,
      canCreateConversations: canCreate,
      hasPhone: options.hasPhone ?? true,
      connections: connections.data,
    }),
    connections: connectedConnections(connections.data),
  }
}

function useOpenContactConversation(workspaceId: string) {
  return useMutation({
    mutationFn: (input: {
      target: ContactTarget
      options?: ContactOpenOptions
    }) => {
      const request = buildOpenRequest(
        workspaceId,
        input.target,
        input.options,
      )
      return apiFetch<OpenedContactConversation>(
        request.url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request.body),
        },
        'Não foi possível abrir a conversa no WhatsApp',
      )
    },
  })
}

function reportFailure(error: unknown, fallback: string) {
  if (isApiErrorCode(error, 'WHATSAPP_CONNECTION_NOT_FOUND')) {
    notify.error(NO_CONNECTION_MESSAGE)
    return
  }
  notify.error(error, fallback)
}

/**
 * Starts a chat from a record: opens (or reuses) the conversation with the
 * contact in the workspace's own WhatsApp and goes to the platform inbox.
 * `connectionId` is the number picked in the chooser, when there are several.
 */
export function useStartWhatsAppConversation(
  workspaceId: string,
  slug: string,
) {
  const router = useRouter()
  const open = useOpenContactConversation(workspaceId)

  function start(
    target: ContactTarget,
    options: Omit<ContactOpenOptions, 'intent'> = {},
  ) {
    open.mutate(
      { target, options: { ...options, intent: 'whatsapp' } },
      {
        onSuccess: (opened) => {
          if (opened.optedOut) notify.info(OPTED_OUT_MESSAGE)
          router.push(conversationHref(slug, opened.conversationId))
        },
        onError: (error) =>
          reportFailure(
            error,
            'Não foi possível abrir a conversa no WhatsApp.',
          ),
      },
    )
  }

  return { start, pending: open.isPending }
}

/** What the call button needs to know about the way the user places calls. */
export function useCallSetup(): CallSetupInput {
  const webPhone = useWebPhone()
  const currentUser = useUser()
  return {
    webPhoneEnabled: webPhone.enabled,
    hasPabxExtension: Boolean(
      currentUser.data?.pabxExtension && currentUser.data?.pabxDeviceId,
    ),
  }
}

/**
 * Starts a call from a record through the platform's own calling system: the
 * conversation with the contact is opened first, which links the call to the
 * record and its history (and puts it on the CRM timeline), then the call is
 * placed by the browser phone, or by the PABX extension of the user.
 */
export function useStartCall(workspaceId: string) {
  const open = useOpenContactConversation(workspaceId)
  const startPabxCall = useStartWhatsAppPhoneCall(workspaceId)
  const webPhone = useWebPhone()
  const setup = useCallSetup()

  async function call(
    target: ContactTarget,
    options: Pick<ContactOpenOptions, 'phone'> = {},
  ) {
    const hint = callSetupHint(setup)
    if (hint) {
      notify.error(`${hint}.`)
      return
    }
    if (webPhone.enabled) {
      if (webPhone.call && webPhone.call.state !== 'ended') {
        notify.error('Já existe uma ligação em andamento.')
        return
      }
      if (webPhone.status !== 'online') {
        notify.error(
          webPhone.status === 'other-tab'
            ? 'O telefone web está aberto em outra aba.'
            : webPhone.status === 'connecting'
              ? 'O telefone web ainda está conectando. Tente em instantes.'
              : (webPhone.error ?? 'O telefone web está sem conexão.'),
        )
        return
      }
    }
    try {
      const opened = await open.mutateAsync({
        target,
        options: { ...options, intent: 'call' },
      })
      if (webPhone.enabled) {
        await webPhone.dial(toStoredPhone(opened.phone) ?? opened.phone, null, {
          conversationId: opened.conversationId,
        })
        return
      }
      const placed = await startPabxCall.mutateAsync(opened.conversationId)
      notify.success(
        `Atenda o ramal ${placed.extension} para falar com o contato.`,
      )
    } catch (error) {
      reportFailure(error, 'Não foi possível iniciar a ligação.')
    }
  }

  return {
    call,
    pending: open.isPending || startPabxCall.isPending,
    setupHint: callSetupHint(setup),
  }
}
