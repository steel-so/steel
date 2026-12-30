import { z } from 'zod'
import {
  AiCampaignActionSchema,
  AiCampaignVariablesSchema,
} from '@/src/schemas/whatsapp-ai-campaign.schema'
import { WhatsAppButtonSchema } from '@/src/schemas/whatsapp-button.schema'
import {
  CHATBOT_STATUSES,
  CHATBOT_TRIGGERS,
  ChatbotFlowSchema,
} from '@/src/schemas/whatsapp-chatbot.schema'
import { dto } from '../common'

/**
 * Schemas de resposta (DTOs) da Comunicação (WhatsApp). Os DTOs só existem
 * como `interface` em `types/whatsapp-*.d.ts`; aqui ficam as versões Zod,
 * usadas apenas para a documentação. Mantenha-as alinhadas aos mappers
 * (`src/mappers/whatsapp-*.mapper.ts`).
 */

const id = (example: string) => z.string().meta({ example })
const dateTime = () => z.iso.datetime()
const nullableDateTime = () => z.iso.datetime().nullable()
const waId = () =>
  z.string().meta({
    description: 'Número do WhatsApp só com dígitos (DDI + DDD + número).',
    example: '5511987654321',
  })

/* --------------------------------- botões -------------------------------- */

/** Botão de template/mensagem pronta, com as ações do clique. */
export const WhatsAppButtonDTO = dto(
  'WhatsAppButton',
  WhatsAppButtonSchema.meta({
    description:
      'Até 2 por template/mensagem pronta. `REPLY` dispara as `actions` (em ordem; uma ação que falha é registrada e a próxima roda) quando o contato clica; `URL` só abre o link (os provedores não avisam o clique). O clique volta com o payload `stl:<t|q>:<idDaOrigem>:<id>`.',
  }),
)

/** Botão como enviado numa mensagem — sem as ações. */
const WhatsAppMessageButtonDTO = z.discriminatedUnion('type', [
  z.object({ id: z.string(), type: z.literal('REPLY'), label: z.string() }),
  z.object({
    id: z.string(),
    type: z.literal('URL'),
    label: z.string(),
    url: z.string(),
  }),
])

/* -------------------------------- conexões ------------------------------- */

export const WhatsAppConnectionDTO = dto(
  'WhatsAppConnection',
  z
    .object({
      id: id('ckv9x2p0h0000wc7d3k1e5abc'),
      workspaceId: z.string(),
      provider: z.enum(['ZAPI', 'META']).meta({
        description:
          '`ZAPI` (Z-API, sessão do WhatsApp Web) ou `META` (WhatsApp Cloud API oficial).',
      }),
      label: z.string().meta({ example: 'Atendimento' }),
      phoneNumber: waId(),
      status: z.enum(['CONNECTING', 'CONNECTED', 'DISCONNECTED', 'ERROR']),
      statusError: z.string().nullable(),
      zapiInstanceId: z.string().nullable(),
      metaPhoneNumberId: z.string().nullable(),
      metaWabaId: z.string().nullable(),
      createdById: z.string(),
      createdAt: dateTime(),
      updatedAt: dateTime(),
    })
    .meta({
      description:
        'Conexão com um provedor do WhatsApp. Tokens (Z-API, Meta) ficam cifrados com `CONNECTION_SECRETS` e nunca são devolvidos.',
    }),
)

export const WhatsAppConnectionCreatedDTO = dto(
  'WhatsAppConnectionCreated',
  WhatsAppConnectionDTO.extend({
    webhookSecret: z.string().meta({
      description:
        'Segredo do webhook desta conexão — devolvido **só na criação**. Para Z-API, entra na URL do webhook (`/api/whatsapp/webhook/zapi?secret=...`).',
    }),
  }),
)

export const WhatsAppQrCodeDTO = dto(
  'WhatsAppQrCode',
  z.object({
    status: z.enum(['connected', 'awaiting_scan']).meta({
      description:
        '`connected` quando a instância já está pareada; `awaiting_scan` traz o QR code.',
    }),
    qrCodeBase64: z.string().optional().meta({
      description:
        'Imagem do QR code (data URL base64), presente em `awaiting_scan`.',
    }),
  }),
)

/* ------------------------------- conversas ------------------------------- */

export const WhatsAppConversationDTO = dto(
  'WhatsAppConversation',
  z.object({
    id: id('ckv9x2p0h0000cv7d3k1e5abc'),
    workspaceId: z.string(),
    connectionId: z.string(),
    contactId: z.string(),
    contactName: z.string().nullable(),
    contactWaId: waId(),
    contactUsername: z.string().nullable(),
    contactHasPhone: z.boolean().meta({
      description:
        'Falso quando só o BSUID do contato é conhecido (usuário com username): `contactWaId` traz então o BSUID, sem ligação e sem telefone.',
    }),
    contactAvatarUrl: z.string().nullable(),
    status: z.enum(['NEW', 'IN_PROGRESS', 'CLOSED']),
    assignedUserId: z.string().nullable(),
    teamId: z.string().nullable().meta({
      description:
        'Equipe da conversa. Sem responsável, a conversa fica na fila dessa equipe.',
    }),
    team: z
      .object({ id: z.string(), name: z.string() })
      .nullable()
      .meta({ description: 'Equipe (id e nome), ou `null`.' }),
    aiActive: z.boolean().meta({
      description:
        'A IA está atendendo — envios manuais são bloqueados até removê-la (`PATCH .../ai`).',
    }),
    aiHandoff: z.boolean().meta({
      description: 'A conversa foi transferida da IA para um humano.',
    }),
    unreadCount: z.number().int(),
    avgSentimentScore: z.number().nullable().meta({
      description: 'Média de sentimento das mensagens (-1 a 1).',
    }),
    lead: z
      .object({ id: z.string(), name: z.string() })
      .nullable()
      .meta({ description: 'Lead do CRM vinculado à conversa, ou `null`.' }),
    crmCampaign: z
      .object({ id: z.string(), name: z.string() })
      .nullable()
      .meta({
        description: 'Campanha do CRM de origem da conversa, ou `null`.',
      }),
    aiInsights: z
      .object({
        needs: z.array(z.string()),
        questions: z.array(z.string()),
        objections: z.array(z.string()),
        buyIntent: z.enum(['HIGH', 'MEDIUM', 'LOW', 'NONE']),
        interestProduct: z.string().nullable(),
        interestProductId: z.string().nullable(),
      })
      .nullable()
      .meta({
        description:
          'Leitura da IA: necessidades, dúvidas, objeções, intenção de compra e produto de interesse.',
      }),
    aiInsightsAt: nullableDateTime(),
    lastMessageAt: nullableDateTime(),
    lastInboundAt: nullableDateTime().meta({
      description:
        'Última mensagem recebida do contato. Em conexões Meta, a janela de 24h para texto livre conta daqui.',
    }),
    lastMessagePreview: z.string().nullable(),
    pinned: z.boolean(),
    archived: z.boolean(),
    closedAt: nullableDateTime(),
    closeReason: z.string().nullable(),
    closeOutcome: z.enum(['SUCCESS', 'FAILURE']).nullable().meta({
      description:
        'Resultado do fechamento: `FAILURE` se algum status escolhido é de insucesso; `null` se aberta ou fechada sem status.',
    }),
    closeStatusIds: z.array(z.string()).meta({
      description: 'Status de fechamento escolhidos (vazio se nenhum).',
    }),
    closeStatusLabels: z.array(z.string()).meta({
      description: 'Rótulos dos status escolhidos, copiados no fechamento.',
    }),
    contactSince: dateTime(),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const WhatsAppConversationEventDTO = dto(
  'WhatsAppConversationEvent',
  z
    .object({
      id: z.string(),
      conversationId: z.string(),
      kind: z.enum([
        'CLOSED',
        'REOPENED',
        'SENTIMENT_ALERT',
        'ASSIGNED',
        'TEAM_CHANGED',
        'AI_GUARDRAIL_HANDOFF',
        'AI_ACTION',
        'SLA_BREACHED',
        'PIX_PAID',
        'CHATBOT_HANDOFF',
        'TRANSFER_SUMMARY',
        'AI_UNAVAILABLE',
      ]),
      source: z.enum([
        'AGENT',
        'CONTACT',
        'INACTIVITY',
        'SENTIMENT',
        'AI_GUARDRAIL',
        'AUTO_OUTREACH',
        'AI_CAMPAIGN',
        'DISTRIBUTION',
        'SLA',
        'PIX',
        'CHATBOT',
        'COPILOT',
        'AI_REPLY',
      ]),
      actorUserId: z.string().nullable().meta({
        description: '`null` quando foi o sistema.',
      }),
      actorName: z.string().nullable(),
      reason: z.string().nullable(),
      closeOutcome: z.enum(['SUCCESS', 'FAILURE']).nullable().meta({
        description: 'Só em `CLOSED`: resultado da classificação.',
      }),
      closeStatusLabels: z.array(z.string()).meta({
        description: 'Só em `CLOSED`: status escolhidos no fechamento.',
      }),
      createdAt: dateTime(),
    })
    .meta({ description: 'Evento da linha do tempo da conversa.' }),
)

export const WhatsAppAssignableMemberDTO = dto(
  'WhatsAppAssignableMember',
  z.object({
    id: z.string(),
    name: z.string(),
    email: z.email(),
    image: z.string().nullable(),
  }),
)

/* ------------------------------- mensagens ------------------------------- */

const MESSAGE_TYPES = [
  'TEXT',
  'IMAGE',
  'AUDIO',
  'VIDEO',
  'DOCUMENT',
  'STICKER',
  'LOCATION',
  'TEMPLATE',
  'BUTTON',
  'CONTACT',
] as const

const MESSAGE_STATUSES = [
  'PENDING',
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
] as const

export const WhatsAppMessageDTO = dto(
  'WhatsAppMessage',
  z.object({
    id: id('ckv9x2p0h0000ms7d3k1e5abc'),
    workspaceId: z.string(),
    conversationId: z.string(),
    direction: z.enum(['IN', 'OUT']),
    type: z.enum(MESSAGE_TYPES),
    text: z.string().nullable(),
    mediaUrl: z.string().nullable(),
    status: z.enum(MESSAGE_STATUSES),
    senderUserId: z.string().nullable(),
    sentByAi: z.boolean(),
    replyToMessageId: z.string().nullable(),
    reactionEmoji: z.string().nullable(),
    reactedByContact: z.boolean().nullable().meta({
      description:
        '`true` = reação do contato; `false` = do atendente; `null` = sem reação.',
    }),
    contactPayload: z
      .object({ name: z.string(), waId: waId() })
      .nullable()
      .meta({ description: 'Cartão de contato (mensagens `CONTACT`).' }),
    buttons: z.array(WhatsAppMessageButtonDTO).nullable().meta({
      description:
        'Botões enviados com a mensagem (OUT: template ou mensagem pronta), sem as ações.',
    }),
    buttonPayload: z.string().nullable().meta({
      description:
        'Clique recebido (IN, tipo `BUTTON`): payload do botão (`stl:t:<templateId>:<botão>` ou `stl:q:<respostaId>:<botão>`) ou o id cru de um botão de fora do Steel.',
    }),
    failureReason: z.string().nullable().optional().meta({
      description:
        'Motivo da falha informado pelo provedor (status `FAILED`), no formato `código: texto`.',
    }),
    transcript: z.string().nullable().optional().meta({
      description: 'O que é dito no áudio (transcrição automática).',
    }),
    transcriptStatus: z
      .enum(['PENDING', 'DONE', 'EMPTY', 'FAILED'])
      .nullable()
      .optional()
      .meta({
        description:
          'Situação da transcrição do áudio: em andamento, pronta, sem fala ou falhou. `null` = ainda não transcrito.',
      }),
    editedAt: dateTime().nullable().optional().meta({
      description:
        'Última edição do texto depois do envio. `null` = nunca editada.',
    }),
    createdAt: dateTime(),
  }),
)

/* ------------------------------- contatos -------------------------------- */

export const WhatsAppContactDTO = dto(
  'WhatsAppContact',
  z.object({
    id: id('ckv9x2p0h0000ct7d3k1e5abc'),
    workspaceId: z.string(),
    waId: waId(),
    username: z.string().nullable(),
    hasPhone: z.boolean().meta({
      description:
        'Falso quando só o BSUID é conhecido (usuário com username): `waId` traz então o BSUID.',
    }),
    name: z.string().nullable(),
    avatarUrl: z.string().nullable(),
    description: z.string().nullable(),
    broadcastOptedOutAt: nullableDateTime().meta({
      description:
        'Opt-out LGPD de transmissões: data do descadastro, `null` se inscrito.',
    }),
    broadcastOptOutSource: z.enum(['KEYWORD', 'ADMIN', 'AI']).nullable().meta({
      description:
        '`KEYWORD` = o contato respondeu uma palavra de descadastro; `ADMIN` = marcado no cadastro; `AI` = registrado pela IA de uma campanha de IA.',
    }),
    hasWhatsapp: z.boolean().nullable().meta({
      description:
        'Resultado da checagem "tem WhatsApp?" (Z-API): `true`/`false`, ou `null` se o número ainda não foi verificado.',
    }),
    whatsappCheckedAt: nullableDateTime().meta({
      description: 'Quando a checagem "tem WhatsApp?" foi feita.',
    }),
    conversationCount: z.number().int(),
    importedAt: nullableDateTime().optional().meta({
      description:
        'Última importação de planilha que inseriu ou reimportou o contato; `null` se nunca foi importado.',
    }),
    customFields: z
      .record(
        z.string(),
        z.union([z.string(), z.number(), z.boolean(), z.null()]),
      )
      .optional()
      .meta({
        description:
          'Campos extras do contato (`idDoCampo` → valor), definidos em `/whatsapp/contact-fields`. CPF, CNPJ, CEP e telefone voltam só com dígitos.',
      }),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const WhatsAppContactFieldDTO = dto(
  'WhatsAppContactField',
  z.object({
    id: id('ckv9x2p0h0000cf7d3k1e5abc'),
    key: z.string().meta({ example: 'cpf' }),
    label: z.string().meta({ example: 'CPF' }),
    type: z
      .enum([
        'TEXT',
        'NUMBER',
        'DATE',
        'BOOLEAN',
        'SELECT',
        'CPF',
        'CNPJ',
        'EMAIL',
        'PHONE',
        'URL',
        'CEP',
      ])
      .meta({
        description:
          '`CPF` e `CNPJ` são conferidos pelos dígitos verificadores; CPF, CNPJ, CEP e telefone são guardados só com dígitos.',
      }),
    options: z.array(z.string()),
    required: z.boolean(),
    position: z.number().int(),
  }),
)

/* -------------------------------- grupos --------------------------------- */

export const WhatsAppGroupDTO = dto(
  'WhatsAppGroup',
  z.object({
    id: id('ckv9x2p0h0000gr7d3k1e5abc'),
    workspaceId: z.string(),
    connectionId: z.string(),
    groupJid: z.string().meta({ example: '120363025246125888-group' }),
    name: z.string(),
    imageUrl: z.string().nullable(),
    description: z.string().nullable(),
    inviteLink: z.string().nullable(),
    archived: z.boolean(),
    lastMessageAt: nullableDateTime(),
    lastMessagePreview: z.string().nullable(),
    participants: z.array(
      z.object({
        waId: waId(),
        name: z.string().nullable(),
        role: z.enum(['MEMBER', 'ADMIN']),
      }),
    ),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const WhatsAppGroupMessageDTO = dto(
  'WhatsAppGroupMessage',
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    groupId: z.string(),
    direction: z.enum(['IN', 'OUT']),
    type: z.enum(MESSAGE_TYPES),
    text: z.string().nullable(),
    mediaUrl: z.string().nullable(),
    status: z.enum(MESSAGE_STATUSES),
    senderUserId: z.string().nullable(),
    senderWaId: z.string().nullable(),
    senderName: z.string().nullable(),
    createdAt: dateTime(),
  }),
)

export const NumberValidationAvailabilityDTO = dto(
  'NumberValidationAvailability',
  z.object({
    available: z.boolean(),
    source: z.enum(['PLATFORM']).nullable().meta({
      description:
        '`PLATFORM`: a linha de verificação da plataforma (gerida no admin) responde; `null`: indisponível (desconectada ou sem configurar).',
    }),
  }),
)

export const WhatsAppNumberValidationDTO = dto(
  'WhatsAppNumberValidation',
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    connectionId: z.string().meta({
      description:
        'Sempre `platform`: a linha de verificação da plataforma respondeu (não há conexão do workspace envolvida).',
    }),
    scope: z.enum(['CONTACTS', 'BROADCAST', 'AI_CAMPAIGN', 'IMPORT']),
    scopeId: z.string().nullable().meta({
      description: 'Lista de transmissão ou campanha de origem, se houver.',
    }),
    status: z
      .enum(['QUEUED', 'RUNNING', 'DONE', 'FAILED'])
      .meta({ description: 'Listas de até 200 contatos terminam na hora.' }),
    total: z.number().int(),
    processed: z.number().int(),
    withWhatsapp: z.number().int(),
    withoutWhatsapp: z.number().int(),
    failed: z.number().int().meta({
      description:
        'Contatos que a Z-API não conseguiu checar (tentar de novo).',
    }),
    cached: z.number().int().meta({
      description: 'Contatos com resultado recente (TTL), não consultados.',
    }),
    errorMessage: z.string().nullable(),
    startedAt: nullableDateTime(),
    finishedAt: nullableDateTime(),
    createdAt: dateTime(),
  }),
)

/* ----------------------------- transmissões ------------------------------ */

const BroadcastBase = z.object({
  id: id('ckv9x2p0h0000bc7d3k1e5abc'),
  workspaceId: z.string(),
  connectionId: z.string(),
  name: z.string(),
  messageBody: z.string(),
  mediaUrl: z.string().nullable(),
  mediaType: z.enum(['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT']).nullable(),
  mediaFileName: z.string().nullable(),
  status: z.enum(['DRAFT', 'QUEUED', 'RUNNING', 'PAUSED', 'DONE', 'FAILED']),
  scheduledAt: nullableDateTime().meta({
    description:
      'Envio agendado (listas importadas por CSV); o worker dispara no tick de 5 min.',
  }),
  createdById: z.string(),
  recipientCount: z.number().int(),
  sentCount: z.number().int(),
  failedCount: z.number().int(),
  skippedCount: z.number().int().meta({
    description:
      'Contatos descadastrados (opt-out LGPD) no momento do disparo.',
  }),
  noWhatsappCount: z.number().int().meta({
    description:
      'Números pulados (`SKIPPED_NO_WHATSAPP`) por estarem sem WhatsApp na checagem "tem WhatsApp?".',
  }),
  skipNoWhatsapp: z.boolean().meta({
    description:
      'Lista com "pular números sem WhatsApp" ligado. Só pula quem já foi verificado.',
  }),
  failureReason: z.string().nullable().meta({
    description:
      'Motivo da primeira falha de envio (ex.: limite de gasto atingido), quando houver.',
  }),
  pausedReason: z.string().nullable().meta({
    description:
      'Por que a lista está `PAUSED` (qualidade Baixa na Meta; começa com "Envios bloqueados pela qualidade:"), `null` nos demais casos.',
  }),
  createdAt: dateTime(),
  updatedAt: dateTime(),
})

export const WhatsAppBroadcastDTO = dto('WhatsAppBroadcast', BroadcastBase)

export const WhatsAppBroadcastMarketingMetricsDTO = dto(
  'WhatsAppBroadcastMarketingMetrics',
  z.object({
    enabled: z.boolean().meta({
      description: 'A Marketing Messages Lite está ligada no workspace agora.',
    }),
    viaMarketingLiteCount: z.number().int().meta({
      description: 'Destinatários enviados pela API Lite.',
    }),
    analytics: z
      .object({
        sent: z.number().int(),
        delivered: z.number().int(),
        read: z.number().int(),
        clicked: z.number().int().meta({
          description: 'Cliques em botões (URL e resposta rápida).',
        }),
      })
      .nullable()
      .meta({
        description:
          'Totais da Meta para o template no período da transmissão; `null` quando a transmissão não usou a Lite ou a Meta não respondeu.',
      }),
    unavailableReason: z.string().nullable().meta({
      description: 'Motivo (pt-BR) de `analytics` ser nulo.',
    }),
  }),
)

export const WhatsAppBroadcastDetailDTO = dto(
  'WhatsAppBroadcastDetail',
  BroadcastBase.extend({
    recipients: z.array(
      z.object({
        id: z.string(),
        contactId: z.string(),
        contactName: z.string().nullable(),
        contactWaId: waId(),
        contactHasWhatsapp: z.boolean().nullable().meta({
          description:
            'Checagem "tem WhatsApp?" do contato: `true`/`false`, ou `null` se não verificado.',
        }),
        status: z.enum([
          'PENDING',
          'SENT',
          'FAILED',
          'SKIPPED',
          'SKIPPED_NO_WHATSAPP',
        ]),
        errorMessage: z.string().nullable(),
        sentAt: nullableDateTime(),
      }),
    ),
  }),
)

export const WhatsAppBroadcastImportResultDTO = dto(
  'WhatsAppBroadcastImportResult',
  z.object({
    broadcastList: WhatsAppBroadcastDTO.nullable().meta({
      description: '`null` quando nenhuma linha do CSV foi aceita.',
    }),
    createdCount: z.number().int(),
    validCount: z.number().int().optional().meta({
      description: 'Só em `dryRun`: quantas linhas seriam agendadas.',
    }),
    preview: z
      .array(
        z.object({
          rowNumber: z.number().int(),
          phone: z.string(),
          contactName: z.string().nullable(),
          scheduledAt: dateTime(),
          appointmentAt: dateTime(),
        }),
      )
      .optional()
      .meta({
        description:
          'Só em `dryRun`: as primeiras linhas com a data de envio calculada.',
      }),
    rejectedRows: z.array(
      z.object({
        rowNumber: z.number().int().meta({ example: 3 }),
        reason: z.string().meta({ example: 'Telefone inválido' }),
      }),
    ),
    validation: WhatsAppNumberValidationDTO.nullable().optional().meta({
      description:
        'Presente quando o passo "validar se tem WhatsApp" foi pedido e rodou.',
    }),
    validationUnavailable: z.string().nullable().optional().meta({
      description:
        'Presente quando o passo foi pedido mas não rodou (ex.: sem conexão Z-API); a importação em si concluiu.',
    }),
  }),
)

/* -------------------------- templates e respostas ------------------------ */

export const WhatsAppTemplateDTO = dto(
  'WhatsAppTemplate',
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    connectionId: z.string(),
    name: z.string().meta({ example: 'lembrete_consulta' }),
    language: z.string().meta({ example: 'pt_BR' }),
    category: z.string().meta({ example: 'UTILITY' }),
    status: z.enum(['APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'DISABLED']),
    components: z.array(z.unknown()).meta({
      description:
        'Componentes do template como a Graph API da Meta os devolve (`HEADER`, `BODY`, `FOOTER`, `BUTTONS`).',
    }),
    quality: z.enum(['GREEN', 'YELLOW', 'RED', 'UNKNOWN']).meta({
      description:
        'Qualidade exibida: a pior entre a do template (`templateQuality`) e a do número de envio (`numberQuality`). `YELLOW` = caindo, `RED` = risco de pausa/desativação.',
    }),
    qualitySource: z.enum(['TEMPLATE', 'NUMBER']).meta({
      description:
        'De onde vem `quality`: `NUMBER` quando a avaliação do número é pior que a do template.',
    }),
    templateQuality: z.enum(['GREEN', 'YELLOW', 'RED', 'UNKNOWN']).meta({
      description:
        'Qualidade do próprio template (`quality_score` da Meta). Atualizada na sincronização e pelo webhook `message_template_quality_update`.',
    }),
    numberQuality: z.enum(['GREEN', 'YELLOW', 'RED', 'UNKNOWN']).meta({
      description:
        'Avaliação da Meta (`quality_rating`) do número que envia o template, lida na Graph API e guardada por 30 minutos. `UNKNOWN` quando a conexão não é Meta ou a consulta falha.',
    }),
    qualityUpdatedAt: nullableDateTime(),
    statusReason: z.string().nullable().meta({
      description: 'Motivo da reprovação/pausa informado pela Meta.',
    }),
    headerFormat: z.enum(['TEXT', 'IMAGE', 'VIDEO', 'DOCUMENT']).nullable(),
    headerMediaUrl: z.string().nullable().meta({
      description:
        'Cópia da mídia do cabeçalho no storage do Steel — enviada como parâmetro do cabeçalho a cada disparo.',
    }),
    buttons: z.array(WhatsAppButtonDTO).meta({
      description:
        'Botões com as ações; em templates sincronizados da Meta sem ações configuradas, derivados de `components` (ids `b1`, `b2`…).',
    }),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const WhatsAppQuickReplyDTO = dto(
  'WhatsAppQuickReply',
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    shortcut: z.string().meta({ example: 'saudacao' }),
    title: z.string(),
    body: z.string(),
    mediaUrl: z.string().nullable(),
    buttons: z.array(WhatsAppButtonDTO),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

/* ----------------------------------- IA ---------------------------------- */

export const WhatsAppAiConfigDTO = dto(
  'WhatsAppAiConfig',
  z
    .object({
      id: z.string(),
      workspaceId: z.string(),
      model: z.string().meta({ example: 'gpt-6-luna' }),
      systemPrompt: z.string(),
      active: z.boolean(),
      readMedia: z.boolean().meta({
        description: 'A IA transcreve/descreve áudio e imagem recebidos.',
      }),
      hasApiKey: z.boolean().meta({
        description:
          'Há chave da OpenAI salva (a chave, cifrada, nunca é devolvida).',
      }),
      createdAt: dateTime(),
      updatedAt: dateTime(),
    })
    .meta({ description: 'Configuração do atendimento automático por IA.' }),
)

export const WhatsAppAiKnowledgeDocumentDTO = dto(
  'WhatsAppAiKnowledgeDocument',
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    filename: z.string().meta({ example: 'politica-de-trocas.pdf' }),
    contentType: z.string().meta({ example: 'application/pdf' }),
    sizeBytes: z.number().int(),
    status: z.enum(['PROCESSING', 'READY', 'FAILED']),
    errorMessage: z.string().nullable(),
    createdById: z.string(),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const WhatsAppAiMediaDTO = dto(
  'WhatsAppAiMedia',
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    key: z.string().meta({
      example: 'print_do_painel',
      description:
        'Identificador que a IA usa para escolher o arquivo (snake_case do nome).',
    }),
    name: z.string().meta({ example: 'Print do painel' }),
    whenToSend: z.string().meta({
      description: 'Regra em texto livre: quando a IA deve enviar o arquivo.',
    }),
    mediaUrl: z.string(),
    mediaType: z.enum(['IMAGE', 'VIDEO']),
    mimeType: z.string().meta({ example: 'image/png' }),
    fileName: z.string(),
    sizeBytes: z.number().int(),
    active: z.boolean(),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

/* ----------------------------- configurações ----------------------------- */

export const WhatsAppSettingsDTO = dto(
  'WhatsAppSettings',
  z.object({
    workspaceId: z.string(),
    autoCloseAfterHours: z.number().int().meta({
      description:
        'Fecha conversas sem mensagem após N horas (0 = desligado; padrão 24).',
    }),
    sentimentAlertEnabled: z.boolean(),
    sentimentAlertThreshold: z.number().meta({
      description:
        'Média da conversa (-1 a 0) a partir da qual o alerta dispara.',
    }),
    sentimentAlertNotifyInApp: z.boolean(),
    sentimentAlertNotifyEmail: z.boolean(),
    sentimentAlertRecipientIds: z.array(z.string()).meta({
      description: 'Vazio = todos os OWNER/ADMIN.',
    }),
    sentimentAlertAssignToId: z.string().nullable(),
    sentimentAlertCooldownHours: z.number().int(),
    callRecordingEnabled: z.boolean().meta({
      description:
        'Gravar as ligações do "Ligar" pelo PABX (padrão: desligado; ADR 0043).',
    }),
    callRecordingNotice: z.string().meta({
      description:
        'Aviso que o atendente lê ao contato durante a ligação gravada (o salvo ou o padrão).',
    }),
    callRecordingRetentionDays: z.number().int().meta({
      description:
        'Dias que o áudio fica guardado (1 a 1.825; padrão 90). Transcrição e resumo ficam.',
    }),
    callTranscriptionEnabled: z.boolean().meta({
      description:
        'Transcrever e resumir as gravações com o Steel AI (padrão: ligado).',
    }),
    audioTranscriptionEnabled: z.boolean().meta({
      description:
        'Transcrever os áudios enviados e recebidos nas conversas (padrão: ligado; exige o Steel AI ligado e consome a cota de IA do workspace).',
    }),
    closeStatusMinSelections: z.number().int().meta({
      description:
        'Mínimo de status de fechamento escolhidos ao fechar (0 = opcional; padrão 0).',
    }),
    closeStatusMaxSelections: z.number().int().meta({
      description:
        'Máximo de status de fechamento escolhidos ao fechar (1 a 10; padrão 1).',
    }),
    businessHoursEnabled: z.boolean().meta({
      description:
        'Horário de atendimento ligado: fora dele os envios de atendentes, da IA e do disparo automático ficam travados (padrão: desligado).',
    }),
    businessHoursStart: z.string().meta({
      description: 'Início, `HH:mm` em America/Sao_Paulo (padrão 08:00).',
      example: '08:00',
    }),
    businessHoursEnd: z.string().meta({
      description:
        'Fim (exclusivo), `HH:mm`; antes do início = janela que vira a noite (padrão 18:00).',
      example: '18:00',
    }),
    businessHoursDays: z.array(z.number().int()).meta({
      description:
        'Dias de atendimento, 0 = domingo … 6 = sábado (padrão seg–sex).',
    }),
    unassignedAlertNotifyInApp: z.boolean().meta({
      description:
        'Avisar no app os supervisores quando uma conversa fica sem atendente (padrão: ligado; ADR 0047).',
    }),
    unassignedAlertNotifyEmail: z.boolean().meta({
      description:
        'Avisar os supervisores por e-mail quando uma conversa fica sem atendente (padrão: desligado).',
    }),
    unassignedReminderMinutes: z.number().int().meta({
      description:
        'Minutos sem atendente até um lembrete aos supervisores e líderes (0 = sem lembrete; padrão 10). Um lembrete por conversa a cada vez que ela volta a ficar sem atendente.',
    }),
    distributionMode: z.enum(['OFF', 'ROUND_ROBIN', 'LEAST_LOADED']).meta({
      description:
        'Distribuição automática da fila: `OFF` (manual, padrão), `ROUND_ROBIN` (rodízio) ou `LEAST_LOADED` (quem tem menos conversas abertas).',
    }),
    distributionMaxOpenPerAgent: z.number().int().nullable().meta({
      description:
        'Máximo de conversas abertas por atendente (1 a 500); `null` = sem limite.',
    }),
    distributionOnlyAvailable: z.boolean().meta({
      description:
        'Só distribui para atendentes com presença Disponível (padrão: ligado).',
    }),
    distributionRespectBusinessHours: z.boolean().meta({
      description:
        'Fora do horário de atendimento a conversa espera na fila (padrão: ligado).',
    }),
    whatsappCheckTtlDays: z.number().int().meta({
      description:
        'Dias até a checagem "tem WhatsApp?" de um contato valer de novo (1 a 365; padrão 30).',
    }),
    marketingLiteEnabled: z.boolean().meta({
      description:
        'Envia templates de marketing das conexões Meta pela Marketing Messages Lite API (padrão: desligado).',
    }),
    marketingLiteCloudFallback: z.boolean().meta({
      description:
        'Permite que a Meta use a Cloud API comum quando a Lite não consegue entregar (padrão: ligado).',
    }),
    copilotSummaryOnTransfer: z.boolean().meta({
      description:
        'Ao transferir a conversa para outro atendente ou equipe, o copiloto escreve um resumo na linha do tempo (padrão: desligado; consome a cota de IA do workspace).',
    }),
  }),
)

export const WhatsAppBusinessHoursStatusDTO = dto(
  'WhatsAppBusinessHoursStatus',
  z.object({
    enabled: z.boolean(),
    start: z.string().meta({ example: '08:00' }),
    end: z.string().meta({ example: '18:00' }),
    days: z.array(z.number().int()),
    open: z.boolean().meta({ description: 'Envios liberados agora.' }),
    nextOpeningAt: nullableDateTime().meta({
      description: 'Próxima abertura quando fechado.',
    }),
  }),
)

const AiCampaignStatus = z.enum([
  'DRAFT',
  'RUNNING',
  'PAUSED',
  'DONE',
  'ARCHIVED',
])
const AiCampaignRecipientStatus = z.enum([
  'PENDING',
  'SENT',
  'FAILED',
  'SKIPPED',
])

export const WhatsAppAiCampaignStatsDTO = dto(
  'WhatsAppAiCampaignStats',
  z
    .object({
      total: z.number().int(),
      pending: z.number().int(),
      sent: z.number().int(),
      failed: z.number().int(),
      skipped: z.number().int().meta({
        description: 'Descadastrados ou sem valor para alguma variável.',
      }),
      replied: z
        .number()
        .int()
        .meta({ description: 'Enviados que responderam.' }),
      success: z.number().int().meta({
        description: 'Conversas da campanha fechadas como "deu certo".',
      }),
      failure: z.number().int().meta({
        description: 'Conversas da campanha fechadas como "não deu certo".',
      }),
      closedWithoutOutcome: z.number().int().meta({
        description:
          'Fechadas sem classificação (ex.: inatividade = sem resposta).',
      }),
      open: z.number().int().meta({ description: 'Conversas ainda abertas.' }),
    })
    .meta({ description: 'Funil da campanha.' }),
)

export const WhatsAppAiCampaignDTO = dto(
  'WhatsAppAiCampaign',
  z
    .object({
      id: z.string(),
      name: z.string().meta({ example: 'Cobrança outubro' }),
      objective: z.string().nullable(),
      connectionId: z.string().nullable(),
      templateId: z.string().nullable(),
      template: z
        .object({
          id: z.string(),
          name: z.string(),
          language: z.string(),
          status: z.string(),
        })
        .nullable(),
      variables: AiCampaignVariablesSchema.meta({
        description:
          'De onde vem cada variável: `header`/`body` pelo número (`{{1}}` = "1"), `buttons` pelo índice do botão de link dinâmico.',
      }),
      headerMediaUrl: z.string().nullable(),
      instructions: z.string(),
      actions: z.array(AiCampaignActionSchema),
      intervalSeconds: z.number().int().meta({
        description:
          'Nível de agressividade: segundos entre dois envios (20 a 60).',
      }),
      skipNoWhatsapp: z.boolean().meta({
        description:
          'Confere cada número antes do envio e pula (`SKIPPED`) quem não tem WhatsApp. Se a checagem estiver indisponível, o contato recebe normalmente. Padrão: ligado.',
      }),
      teamId: z.string().nullable().meta({
        description:
          'Equipe das conversas que a campanha abre. Conversas com atendente não mudam.',
      }),
      aiReplies: z.boolean().meta({
        description: 'A IA responde quem voltar a escrever.',
      }),
      status: AiCampaignStatus,
      lastSentAt: nullableDateTime(),
      lastError: z.string().nullable().meta({
        description: 'Motivo da última pausa automática.',
      }),
      startedAt: nullableDateTime(),
      finishedAt: nullableDateTime(),
      createdAt: dateTime(),
      updatedAt: dateTime(),
      stats: WhatsAppAiCampaignStatsDTO,
      problems: z.array(z.string()).meta({
        description: 'O que falta para iniciar (vazio = pronta).',
      }),
    })
    .meta({ description: 'Campanha de IA.' }),
)

export const WhatsAppAiCampaignRecipientPageDTO = dto(
  'WhatsAppAiCampaignRecipientPage',
  z.object({
    items: z.array(
      z.object({
        id: z.string(),
        contactId: z.string(),
        contactName: z.string().nullable(),
        waId: waId(),
        contactCreatedAt: dateTime().meta({
          description: 'Quando o contato foi inserido no workspace.',
        }),
        status: AiCampaignRecipientStatus,
        errorMessage: z.string().nullable(),
        values: z.record(z.string(), z.string()).meta({
          description: 'Colunas da planilha importada.',
        }),
        sentAt: nullableDateTime(),
        repliedAt: nullableDateTime(),
        conversationId: z.string().nullable(),
        conversationStatus: z.enum(['NEW', 'IN_PROGRESS', 'CLOSED']).nullable(),
        closeOutcome: z.enum(['SUCCESS', 'FAILURE']).nullable(),
      }),
    ),
    nextCursor: z.string().nullable(),
  }),
)

export const WhatsAppAiCampaignActionRunDTO = dto(
  'WhatsAppAiCampaignActionRun',
  z.object({
    id: z.string(),
    conversationId: z.string().nullable(),
    contactName: z.string().nullable(),
    actionId: z.string(),
    kind: z.string(),
    label: z.string(),
    reason: z.string().nullable().meta({
      description: 'Por que a IA executou (escrito por ela).',
    }),
    status: z.enum(['SUCCESS', 'FAILED']),
    error: z.string().nullable(),
    createdAt: dateTime(),
  }),
)

export const WhatsAppCloseStatusDTO = dto(
  'WhatsAppCloseStatus',
  z
    .object({
      id: z.string(),
      label: z.string().meta({ example: 'Venda realizada' }),
      outcome: z.enum(['SUCCESS', 'FAILURE']).meta({
        description: 'Se o status conta como sucesso ou insucesso.',
      }),
      position: z.number().int(),
    })
    .meta({ description: 'Opção de classificação do fechamento.' }),
)

export const WhatsAppCloseStatusOptionsDTO = dto(
  'WhatsAppCloseStatusOptions',
  z.object({
    statuses: z.array(WhatsAppCloseStatusDTO),
    minSelections: z.number().int().meta({
      description:
        '0 = classificação opcional. Ignorado sem status cadastrados.',
    }),
    maxSelections: z.number().int(),
  }),
)

const WhatsAppUsageMetricDTO = z.object({
  used: z.number().int(),
  limit: z.number().int().nullable().meta({ description: 'null = ilimitado.' }),
  percent: z.number().int().nullable().meta({
    description: '0–100 (arredondado para baixo); null quando ilimitado.',
  }),
  reached: z.boolean().meta({
    description: 'No limite ou acima: esse tipo de envio é recusado.',
  }),
})

export const WhatsAppUsageDTO = dto(
  'WhatsAppUsage',
  z.object({
    workspaceId: z.string(),
    period: z.string().meta({
      description: 'Mês de consumo `YYYY-MM` (America/Sao_Paulo).',
      example: '2026-10',
    }),
    canManage: z.boolean().meta({
      description: 'OWNER/ADMIN — pode alterar os limites.',
    }),
    conversations: WhatsAppUsageMetricDTO.meta({
      description:
        'Conversas abertas ou reabertas no mês (recebidas e iniciadas).',
    }),
    messages: WhatsAppUsageMetricDTO.meta({
      description: 'Mensagens enviadas no mês (reações não contam).',
    }),
  }),
)

export const DeletedIdDTO = dto(
  'WhatsAppDeletedId',
  z.object({ id: z.string() }).meta({ description: 'Id do recurso removido.' }),
)

/* ------------------------- dashboards e relatórios ------------------------ */
// Dashboards e relatórios da Comunicação reusam o motor do CRM
// (`CrmDashboardService`/`CrmReportService`, `module: COMMUNICATION`).

const MODULE = z.enum(['SERVICE_DESK', 'CRM', 'COMMUNICATION'])

export const WhatsAppDashboardDTO = dto(
  'WhatsAppDashboard',
  z.object({
    id: z.string(),
    title: z.string().meta({ example: 'Atendimento' }),
    workspaceId: z.string(),
    module: MODULE,
    createdById: z.string(),
    updatedById: z.string().nullable(),
    position: z.number().int(),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const WhatsAppDashboardWidgetDTO = dto(
  'WhatsAppDashboardWidget',
  z.object({
    id: z.string(),
    dashboardId: z.string(),
    type: z.enum(['CHART', 'VIEW', 'IFRAME', 'RICH_TEXT']),
    x: z.number().int(),
    y: z.number().int(),
    w: z.number().int().meta({ description: 'Largura em colunas (1–12).' }),
    h: z.number().int(),
    config: z.record(z.string(), z.unknown()).meta({
      description:
        'Configuração do tipo do widget (chart, view, iframe ou rich text) — mesmo formato do `config` na criação.',
    }),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const WhatsAppReportDTO = dto(
  'WhatsAppReport',
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    module: MODULE,
    name: z.string(),
    source: z.string().meta({ example: 'whatsapp_conversation' }),
    columns: z.array(z.string()),
    filters: z.array(
      z.object({
        field: z.string(),
        operator: z.enum([
          'contains',
          'equals',
          'not_equals',
          'is_empty',
          'is_not_empty',
        ]),
        value: z.string(),
      }),
    ),
    groupBy: z.string().nullable(),
    sort: z
      .object({ field: z.string(), direction: z.enum(['asc', 'desc']) })
      .nullable(),
    query: z.record(z.string(), z.unknown()).meta({
      description:
        'Query normalizada (`mode: join | union`, datasets, colunas, agrupamento) — sempre presente, sintetizada dos campos legados quando não foi salva.',
    }),
    position: z.number().int(),
    createdById: z.string(),
    updatedById: z.string().nullable(),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const WhatsAppReportDataDTO = dto(
  'WhatsAppReportData',
  z.object({
    columns: z.array(z.object({ key: z.string(), label: z.string() })),
    rows: z.array(z.record(z.string(), z.unknown())).meta({
      description: 'Linhas indexadas por `columns[].key`.',
    }),
    grouped: z.boolean(),
    total: z.number(),
  }),
)

/* -------------------------------- equipes -------------------------------- */

export const WhatsAppTeamDTO = dto(
  'WhatsAppTeam',
  z.object({
    id: id('ckv9x2p0h0000tm7d3k1e5abc'),
    workspaceId: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    members: z
      .array(
        z.object({
          userId: z.string(),
          name: z.string(),
          email: z.string(),
          image: z.string().nullable(),
          role: z.enum(['LEADER', 'AGENT']).meta({
            description:
              '`LEADER` vê as conversas dos agentes e da fila da equipe e atribui dentro dela; `AGENT` atende.',
          }),
        }),
      )
      .meta({ description: 'Líderes primeiro, depois agentes, por nome.' }),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const WhatsAppConversationScopeDTO = dto(
  'WhatsAppConversationScope',
  z.object({
    mode: z.enum(['ALL', 'SCOPED']).meta({
      description:
        '`ALL` = vê todas as conversas (OWNER, ou ADMIN fora de equipe); `SCOPED` = vê as próprias, as das equipes que lidera e a fila.',
    }),
    leadsTeamIds: z.array(z.string()),
    memberTeamIds: z.array(z.string()),
  }),
)

export const WhatsAppPresenceDTO = dto(
  'WhatsAppPresence',
  z.object({
    userId: z.string(),
    status: z.enum(['AVAILABLE', 'AWAY']).meta({
      description:
        '`AVAILABLE` (Disponível) recebe conversas da distribuição automática; `AWAY` (Ausente) é pulado.',
    }),
    updatedAt: dateTime().nullable().meta({
      description: '`null` enquanto a pessoa nunca mexeu (vale Disponível).',
    }),
  }),
)

export const WhatsAppContactSyncResultDTO = dto(
  'WhatsAppContactSyncResult',
  z.object({
    created: z.number().int(),
    updated: z.number().int(),
    skipped: z.number().int().meta({
      description:
        'Entradas sem número válido (grupos, duplicadas) ou que falharam.',
    }),
  }),
)

export const WhatsAppContactImportResultDTO = dto(
  'WhatsAppContactImportResult',
  z.object({
    created: z.number().int(),
    updated: z.number().int(),
    skipped: z.number().int(),
    rejected: z.array(
      z.object({
        line: z.number().int().meta({ example: 3 }),
        message: z.string().meta({ example: 'Telefone em branco.' }),
      }),
    ),
    validation: WhatsAppNumberValidationDTO.nullable().optional().meta({
      description:
        'Presente quando o passo "validar se tem WhatsApp" foi pedido e rodou.',
    }),
    validationUnavailable: z.string().nullable().optional().meta({
      description:
        'Presente quando o passo foi pedido mas não rodou (ex.: sem conexão Z-API); a importação em si concluiu.',
    }),
  }),
)

/* ----------------------------------- SLA ---------------------------------- */

export const WhatsAppSlaPolicyDTO = dto(
  'WhatsAppSlaPolicy',
  z
    .object({
      id: z.string(),
      teamId: z.string().nullable().meta({
        description: '`null` = política padrão do workspace.',
      }),
      teamName: z.string().nullable(),
      enabled: z.boolean().meta({
        description: 'Desligada por padrão: nada é medido até ligar.',
      }),
      firstResponseMinutes: z.number().int().meta({
        description: 'Minutos até a primeira resposta humana.',
        example: 15,
      }),
      resolutionMinutes: z.number().int().nullable().meta({
        description: 'Minutos até o fechamento. `null` = não medido.',
      }),
      businessHoursOnly: z.boolean().meta({
        description:
          'O relógio só corre dentro do horário de atendimento. Sem efeito enquanto o horário de atendimento do workspace estiver desligado.',
      }),
      warnAtPercent: z.number().int().meta({
        description: 'Percentual do prazo em que sai o aviso de risco.',
        example: 80,
      }),
      countAiAsResponse: z.boolean().meta({
        description: 'Resposta da IA conta como primeira resposta.',
      }),
      notifyAssignee: z.boolean(),
      notifyTeamLeaders: z.boolean(),
      notifySupervisors: z.boolean(),
      supervisorIds: z.array(z.string()).meta({
        description: 'Vazio = todos os OWNER/ADMIN.',
      }),
      notifyInApp: z.boolean(),
      notifyEmail: z.boolean(),
      createdAt: dateTime(),
      updatedAt: dateTime(),
    })
    .meta({ description: 'Política de SLA do atendimento.' }),
)

const WhatsAppSlaState = z.enum(['OK', 'AT_RISK', 'BREACHED'])

const WhatsAppSlaTargetDTO = z.object({
  dueAt: dateTime(),
  warnAt: dateTime(),
  doneAt: nullableDateTime().meta({
    description: 'Só na primeira resposta: quando aconteceu.',
  }),
  state: WhatsAppSlaState,
})

export const WhatsAppSlaOpenCycleDTO = dto(
  'WhatsAppSlaOpenCycle',
  z
    .object({
      cycleId: z.string(),
      conversationId: z.string(),
      startedAt: dateTime(),
      firstResponse: WhatsAppSlaTargetDTO,
      resolution: WhatsAppSlaTargetDTO.nullable().meta({
        description: '`null` quando a política não mede a resolução.',
      }),
      state: WhatsAppSlaState.meta({
        description: 'Pior estado entre os prazos ainda em andamento.',
      }),
    })
    .meta({ description: 'Ciclo de SLA aberto de uma conversa.' }),
)

const WhatsAppSlaBreakdownRowDTO = z.object({
  id: z.string().nullable(),
  label: z.string(),
  cycles: z.number().int(),
  breaches: z.number().int(),
})

export const WhatsAppSlaReportDTO = dto(
  'WhatsAppSlaReport',
  z
    .object({
      from: dateTime(),
      to: dateTime(),
      timeZone: z.string().meta({ example: 'America/Sao_Paulo' }),
      teamId: z.string().nullable(),
      firstResponse: z.object({
        evaluated: z.number().int(),
        withinTarget: z.number().int(),
        withinPercent: z.number().nullable(),
        averageSeconds: z.number().int().nullable(),
        p90Seconds: z.number().int().nullable(),
      }),
      resolution: z.object({
        evaluated: z.number().int(),
        withinTarget: z.number().int(),
        withinPercent: z.number().nullable(),
      }),
      byAgent: z.array(WhatsAppSlaBreakdownRowDTO),
      byTeam: z.array(WhatsAppSlaBreakdownRowDTO),
    })
    .meta({ description: 'Relatório de SLA do período.' }),
)

// ─── Custos (ADR 0050) ───────────────────────────────────────────────────────

const CostProviderEnum = z.enum(['META', 'ZAPI'])

export const WhatsAppPriceDTO = dto(
  'WhatsAppPrice',
  z.object({
    id: z.string(),
    category: z.enum(['MARKETING', 'UTILITY', 'AUTHENTICATION']),
    country: z
      .string()
      .meta({ description: 'País (ISO de 2 letras).', example: 'BR' }),
    currency: z.string().meta({ example: 'BRL' }),
    unitPrice: z.number().meta({
      description: 'Preço por mensagem de template, na moeda.',
      example: 0.3625,
    }),
    liteUnitPrice: z.number().nullable().meta({
      description:
        'Preço de uma mensagem enviada pela Marketing Messages Lite (só Marketing); `null` = igual a `unitPrice`.',
    }),
    validFrom: z.string().meta({
      description: 'Vale para envios a partir deste instante (ISO 8601).',
    }),
    reference: z.boolean().meta({
      description:
        'Valor de referência semeado pelo Steel — confira na sua conta Meta.',
    }),
  }),
)

export const WhatsAppCostSettingsDTO = dto(
  'WhatsAppCostSettings',
  z.object({
    monthlyCostBudget: z.number().nullable().meta({
      description:
        'Orçamento mensal em R$; `null` = sem orçamento (sem alertas).',
    }),
    connections: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        provider: CostProviderEnum,
        monthlyFee: z.number().nullable().meta({
          description:
            'Mensalidade fixa da linha em R$ (ex.: instância Z-API).',
        }),
      }),
    ),
  }),
)

const CostBreakdownRow = z.object({
  key: z.string(),
  label: z.string(),
  messages: z.number().int(),
  cost: z.number().meta({ description: 'Custo estimado em R$.' }),
})

const CostConnectionRow = z.object({
  connectionId: z.string(),
  label: z.string(),
  provider: CostProviderEnum,
  messages: z.number().int(),
  conversations: z.number().int(),
  variableCost: z.number(),
  fee: z.number().meta({ description: 'Mensalidade proporcional ao período.' }),
  totalCost: z.number(),
  costPerMessage: z.number(),
  costPerConversation: z.number(),
})

export const WhatsAppCostReportDTO = dto(
  'WhatsAppCostReport',
  z.object({
    workspaceId: z.string(),
    currency: z.string().meta({ example: 'BRL' }),
    from: z.string(),
    to: z.string(),
    connectionId: z.string().nullable(),
    totals: z.object({
      messages: z.number().int(),
      templateMessages: z.number().int(),
      serviceMessages: z.number().int(),
      variableCost: z.number().meta({ description: 'Meta estimado.' }),
      fees: z.number().meta({ description: 'Mensalidades proporcionais.' }),
      totalCost: z.number(),
      conversations: z.number().int(),
      resolvedConversations: z.number().int(),
      costPerConversation: z.number(),
      costPerResolvedConversation: z.number(),
    }),
    trend: z.array(
      z.object({
        date: z.string(),
        cost: z.number(),
        messages: z.number().int(),
      }),
    ),
    byConnection: z.array(CostConnectionRow),
    byProvider: z.array(
      CostConnectionRow.omit({ connectionId: true, label: true }).extend({
        connections: z.number().int(),
      }),
    ),
    byCategory: z.array(CostBreakdownRow),
    byBroadcast: z.array(CostBreakdownRow),
    byAiCampaign: z.array(CostBreakdownRow),
    byAgent: z.array(CostBreakdownRow),
    bySource: z.array(CostBreakdownRow),
    projection: z.object({
      period: z.string(),
      monthCost: z.number().meta({
        description:
          'Custo variável do ritmo atual projetado para o mês + mensalidades.',
      }),
      variableToDate: z.number(),
      fees: z.number(),
      daysElapsed: z.number().int(),
      daysInMonth: z.number().int(),
    }),
    budget: z.object({
      monthlyCostBudget: z.number().nullable(),
      spent: z
        .number()
        .meta({ description: 'Mês corrente: Meta estimado + mensalidades.' }),
      percent: z.number().int().nullable(),
      level: z.union([z.literal(80), z.literal(100)]).nullable(),
    }),
  }),
)

/* ------------- anúncios Click-to-WhatsApp com atribuição (Z4) ------------- */

export const WhatsAppAdSettingsDTO = dto(
  'WhatsAppAdSettings',
  z.object({
    enabled: z.boolean().meta({
      description:
        'Chave geral (desligada por padrão): desligada, o webhook ignora o bloco `referral` do anúncio.',
    }),
    createLeads: z.boolean().meta({
      description: 'Abre um lead no CRM quando o contato chega de um anúncio.',
    }),
    leadOwnerId: z.string().nullable().meta({
      description:
        'Responsável pelos leads abertos; `null` = só as regras de roteamento.',
    }),
    leadSource: z.string().meta({
      description:
        'Texto base da origem do lead; o título do anúncio é anexado a ele.',
      example: 'Anúncio Click-to-WhatsApp',
    }),
  }),
)

export const WhatsAppAdReferralDTO = dto(
  'WhatsAppAdReferral',
  z.object({
    id: id('ckadref1'),
    conversationId: id('ckconv1'),
    sourceType: z
      .string()
      .meta({ example: 'ad', description: '`ad` ou `post`.' }),
    sourceId: z.string().meta({
      description: 'Id do anúncio (ou da publicação) na Meta.',
      example: '120210000000000',
    }),
    sourceUrl: z.string().nullable(),
    headline: z.string().nullable().meta({ description: 'Título do anúncio.' }),
    body: z.string().nullable().meta({ description: 'Texto do anúncio.' }),
    mediaType: z.string().nullable(),
    mediaUrl: z.string().nullable(),
    leadId: z.string().nullable().meta({
      description: 'Lead do CRM atribuído a este anúncio, quando existir.',
    }),
    receivedAt: dateTime(),
  }),
)

export const WhatsAppAdSpendDTO = dto(
  'WhatsAppAdSpend',
  z.object({
    id: id('ckadspend1'),
    sourceId: z.string(),
    label: z.string().nullable(),
    periodStart: z.string().meta({ example: '2026-10-01' }),
    periodEnd: z.string().meta({ example: '2026-10-31' }),
    amount: z.number().meta({ description: 'Gasto em R$ no período todo.' }),
    note: z.string().nullable(),
    createdAt: dateTime(),
  }),
)

const AdMetrics = z.object({
  clicks: z.number().int().meta({
    description: 'Mensagens que chegaram com o bloco `referral`.',
  }),
  conversations: z.number().int(),
  contacts: z.number().int(),
  leads: z.number().int(),
  leadsWon: z.number().int(),
  revenue: z.number().meta({
    description: 'Soma do valor fechado dos leads ganhos, em R$.',
  }),
  spend: z.number().meta({
    description: 'Gasto digitado, proporcional aos dias dentro do período.',
  }),
  costPerConversation: z.number().nullable(),
  costPerLead: z.number().nullable(),
  roi: z.number().nullable().meta({
    description: '(receita - gasto) / gasto; `null` sem gasto.',
  }),
})

export const WhatsAppAdReportDTO = dto(
  'WhatsAppAdReport',
  z.object({
    from: z.string(),
    to: z.string(),
    totals: AdMetrics,
    rows: z.array(
      AdMetrics.extend({
        sourceId: z.string(),
        sourceType: z.string(),
        name: z.string().nullable().meta({
          description: 'Último título visto do anúncio ou o rótulo do gasto.',
        }),
        sourceUrl: z.string().nullable(),
      }),
    ),
  }),
)

/* --------------------------------- chatbots ------------------------------ */

const ChatbotStats = z.object({
  sessions: z
    .number()
    .int()
    .meta({ description: 'Sessões dos últimos 30 dias.' }),
  running: z.number().int(),
  completed: z.number().int(),
  handedOffHuman: z.number().int(),
  handedOffAi: z.number().int(),
  expired: z.number().int(),
  cancelled: z.number().int(),
  failed: z.number().int(),
})

const ChatbotBase = z.object({
  id: id('cm0chatbot'),
  workspaceId: z.string(),
  connectionId: z
    .string()
    .nullable()
    .meta({ description: 'Conexão do bot; `null` = todas as do workspace.' }),
  name: z.string(),
  description: z.string().nullable(),
  status: z.enum(CHATBOT_STATUSES),
  triggerKind: z.enum(CHATBOT_TRIGGERS),
  keywords: z.array(z.string()),
  sessionTtlMinutes: z.number().int(),
  publishedVersion: z
    .number()
    .int()
    .meta({ description: '0 = nunca publicado.' }),
  publishedAt: nullableDateTime(),
  hasUnpublishedChanges: z.boolean(),
  createdAt: dateTime(),
  updatedAt: dateTime(),
})

export const WhatsAppChatbotDTO = dto(
  'WhatsAppChatbot',
  ChatbotBase.extend({
    flow: ChatbotFlowSchema.meta({
      description:
        'Rascunho do fluxo (grafo `nodes` + `edges` no formato do React Flow). O fluxo publicado é uma cópia congelada dele.',
    }),
  }),
)

export const WhatsAppChatbotListItemDTO = dto(
  'WhatsAppChatbotListItem',
  ChatbotBase.extend({
    nodeCount: z.number().int(),
    stats: ChatbotStats,
  }),
)

export const WhatsAppChatbotFlowIssueDTO = dto(
  'WhatsAppChatbotFlowIssue',
  z.object({
    severity: z.enum(['error', 'warning']),
    nodeId: z.string().optional(),
    message: z.string(),
  }),
)

export const WhatsAppChatbotPublishDTO = dto(
  'WhatsAppChatbotPublish',
  z.object({
    chatbot: WhatsAppChatbotDTO,
    issues: z.array(WhatsAppChatbotFlowIssueDTO).meta({
      description: 'Avisos que não impedem a publicação.',
    }),
  }),
)

export const WhatsAppChatbotNodeStatsDTO = dto(
  'WhatsAppChatbotNodeStats',
  z.object({
    days: z
      .number()
      .int()
      .meta({ description: 'Janela das métricas, em dias.' }),
    nodes: z.array(
      z.object({
        nodeId: z.string(),
        entries: z.number().int().meta({
          description: 'Vezes em que uma conversa chegou ao bloco.',
        }),
        exits: z.number().int().meta({
          description:
            'Vezes em que seguiu adiante (resposta válida ou bloco seguinte).',
        }),
      }),
    ),
  }),
)

export const WhatsAppChatbotSessionDTO = dto(
  'WhatsAppChatbotSession',
  z.object({
    id: z.string(),
    chatbotId: z.string(),
    conversationId: z.string(),
    contactName: z.string().nullable(),
    contactPhone: z.string().nullable(),
    status: z.enum([
      'RUNNING',
      'HANDED_OFF_HUMAN',
      'HANDED_OFF_AI',
      'COMPLETED',
      'EXPIRED',
      'CANCELLED',
      'FAILED',
    ]),
    botVersion: z.number().int(),
    endReason: z.string().nullable(),
    variables: z.record(z.string(), z.string()),
    startedAt: dateTime(),
    lastActivityAt: dateTime(),
    endedAt: nullableDateTime(),
  }),
)

export const WhatsAppChatbotSimulationDTO = dto(
  'WhatsAppChatbotSimulation',
  z.object({
    state: z
      .unknown()
      .meta({ description: 'Estado opaco: devolva-o no próximo passo.' }),
    outputs: z.array(
      z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('text'), text: z.string() }),
        z.object({
          kind: z.literal('form'),
          nodeId: z.string(),
          flowId: z.string(),
          bodyText: z.string().optional(),
          ctaLabel: z.string().optional(),
          fallbackText: z.string().optional(),
        }),
        z.object({
          kind: z.literal('menu'),
          nodeId: z.string(),
          text: z.string(),
          buttons: z
            .array(z.object({ id: z.string(), label: z.string() }))
            .nullable(),
          list: z
            .object({
              buttonLabel: z.string(),
              rows: z.array(z.object({ id: z.string(), label: z.string() })),
            })
            .nullable(),
          numbered: z.string(),
        }),
      ]),
    ),
    status: z.enum([
      'WAITING',
      'COMPLETED',
      'HANDED_OFF_HUMAN',
      'HANDED_OFF_AI',
      'FAILED',
    ]),
    handoff: z
      .object({
        teamId: z.string().optional(),
        userId: z.string().optional(),
        instruction: z.string().optional(),
        reason: z.string().optional(),
      })
      .nullable(),
    closeConversation: z.boolean(),
  }),
)

/* ---------------------------------- Pix ---------------------------------- */

export const WhatsAppPixChargeDTO = dto(
  'WhatsAppPixCharge',
  z.object({
    id: id('ckv9x2p0h0000ms7d3k1e5abc'),
    conversationId: z.string(),
    opportunityId: z.string().nullable().meta({
      description: 'Oportunidade do CRM que recebe a anotação do pagamento.',
    }),
    createdById: z.string().nullable().meta({
      description: 'Atendente que enviou; `null` quando foi a IA.',
    }),
    createdByAi: z.boolean(),
    provider: z.string().meta({
      description: 'PSP que emitiu a cobrança (`mock` enquanto não há um).',
      example: 'mock',
    }),
    amount: z.number().meta({ description: 'Valor em reais.', example: 150 }),
    description: z.string(),
    brCode: z.string().meta({ description: 'Pix "copia e cola" (BR Code).' }),
    status: z.enum(['PENDING', 'PAID', 'EXPIRED', 'CANCELED']).meta({
      description:
        '`EXPIRED` é derivado: cobrança `PENDING` depois do `expiresAt`. Um pagamento que chega depois do vencimento ou do cancelamento ainda a marca como `PAID`.',
    }),
    expiresAt: dateTime(),
    paidAt: nullableDateTime(),
    paidAmount: z.number().nullable(),
    payerName: z.string().nullable(),
    canceledAt: nullableDateTime(),
    createdAt: dateTime(),
  }),
)

export const WhatsAppPixSettingsDTO = dto(
  'WhatsAppPixSettings',
  z.object({
    workspaceId: z.string(),
    enabled: z.boolean().meta({
      description:
        'Pix na conversa ligado neste workspace (padrão: desligado).',
    }),
    defaultExpiresMinutes: z.number().int().meta({
      description: 'Validade padrão de uma cobrança, em minutos (padrão: 60).',
    }),
    provider: z.string(),
    isTestProvider: z.boolean().meta({
      description:
        '`true` enquanto o provedor é o `mock`: as cobranças não movimentam dinheiro de verdade.',
    }),
  }),
)

export const WhatsAppBoletoChargeDTO = dto(
  'WhatsAppBoletoCharge',
  z.object({
    id: id('ckv9x2p0h0000ms7d3k1e5abc'),
    conversationId: z.string(),
    opportunityId: z.string().nullable().meta({
      description: 'Oportunidade do CRM que recebe a anotação do pagamento.',
    }),
    createdById: z.string().nullable().meta({
      description: 'Atendente que enviou.',
    }),
    provider: z.string().meta({
      description: 'PSP que emitiu o boleto (`mock` enquanto não há um).',
      example: 'mock',
    }),
    amount: z.number().meta({ description: 'Valor em reais.', example: 150 }),
    description: z.string(),
    payerName: z.string(),
    barCode: z.string().meta({ description: 'Linha digitável do boleto.' }),
    url: z.string().nullable().meta({
      description: 'Link do PSP para ver ou imprimir o boleto.',
    }),
    dueAt: dateTime(),
    status: z
      .enum(['PENDING', 'PAID', 'EXPIRED', 'CANCELED', 'REFUNDED'])
      .meta({
        description:
          '`EXPIRED` é derivado: boleto `PENDING` depois do `dueAt`. Um pagamento que chega depois do vencimento ou do cancelamento ainda o marca como `PAID`.',
      }),
    paidAt: nullableDateTime(),
    paidAmount: z.number().nullable(),
    canceledAt: nullableDateTime(),
    createdAt: dateTime(),
  }),
)

export const WhatsAppBoletoSettingsDTO = dto(
  'WhatsAppBoletoSettings',
  z.object({
    workspaceId: z.string(),
    enabled: z.boolean().meta({
      description:
        'Boleto na conversa ligado neste workspace (padrão: desligado).',
    }),
    provider: z.string(),
    isTestProvider: z.boolean().meta({
      description:
        '`true` enquanto o provedor é o `mock`: os boletos não movimentam dinheiro de verdade.',
    }),
  }),
)

/* ----------------------------- chat do site (E1) ---------------------------- */

export const WhatsAppWidgetSettingsDTO = dto(
  'WhatsAppWidgetSettings',
  z.object({
    workspaceId: z.string(),
    enabled: z.boolean().meta({
      description: 'Chat do site ligado neste workspace (padrão: desligado).',
    }),
    publicKey: z.string().meta({
      description:
        'Chave pública do trecho de código (`stw_...`). Vazia até a primeira gravação.',
    }),
    allowedOrigins: z.array(z.string()).meta({
      description:
        'Sites autorizados (`https://site.com.br`, `https://*.site.com.br`).',
    }),
    title: z.string(),
    welcomeMessage: z.string(),
    accentColor: z.string().meta({ example: '#2563eb' }),
    position: z.enum(['RIGHT', 'LEFT']),
    preChatEnabled: z.boolean(),
    preChatAskEmail: z.boolean(),
    preChatAskPhone: z.boolean(),
    offlineEnabled: z.boolean(),
    offlineMessage: z.string(),
    teamId: z.string().nullable().meta({
      description: 'Equipe que recebe as conversas novas; nulo = fila geral.',
    }),
    showPortal: z.boolean(),
    showSurvey: z.boolean(),
    snippet: z.string().meta({
      description:
        '`<script>` para colar no site (vazio até a primeira gravação).',
    }),
    portalUrl: z.string(),
  }),
)

export const WidgetPublicConfigDTO = dto(
  'WidgetPublicConfig',
  z.object({
    title: z.string(),
    welcomeMessage: z.string(),
    accentColor: z.string(),
    position: z.enum(['RIGHT', 'LEFT']),
    preChatEnabled: z.boolean(),
    preChatAskEmail: z.boolean(),
    preChatAskPhone: z.boolean(),
    online: z.boolean().meta({
      description: 'Dentro do horário de atendimento da Comunicação.',
    }),
    offlineMessage: z.string().nullable(),
    portalUrl: z.string().nullable(),
  }),
)

export const WidgetMessagesDTO = dto(
  'WidgetMessages',
  z.object({
    messages: z.array(
      z.object({
        id: z.string(),
        from: z.enum(['visitor', 'agent', 'ai']),
        text: z.string(),
        createdAt: dateTime(),
      }),
    ),
    conversation: z.enum(['NONE', 'OPEN', 'CLOSED']),
    survey: z
      .object({
        kind: z.enum(['NPS', 'CSAT', 'CES']),
        question: z.string(),
        scaleMin: z.number().int(),
        scaleMax: z.number().int(),
      })
      .nullable(),
  }),
)

export const WidgetSendResultDTO = dto(
  'WidgetSendResult',
  z.object({
    token: z.string().nullable().meta({
      description:
        'Token do visitante, só na primeira mensagem: o script guarda num cookie do próprio site.',
    }),
  }),
)

export const WhatsAppDashboardRowDTO = dto(
  'WhatsAppDashboardRow',
  z.record(z.string(), z.unknown()).meta({
    description:
      'Linha achatada da fonte, com rótulos em pt-BR e campos derivados, sem nome nem telefone do contato, exceto em `whatsapp-attendances` (só nos dashboards logados). `whatsapp-ai-campaign-recipients` (um destinatário de campanha de IA por linha): `campaign`, `campaignStatus`, `sendStatus` (Enviado, Falhou, Pendente, Ignorado), `isSent`, `delivery` (Lida, Entregue, Enviada, Não entregue), `isDelivered`, `response` (Sim, Não, texto de outro botão, Outra resposta, Sem retorno), `replied`, `transferred`, `stage` (Sem retorno, Aguardando atendimento, Em atendimento, Encerrada), `isWaiting`, `attendant`, `team`, `outcome` (Deu certo, Não deu), `closeStatus` e datas. A resposta de um celular brasileiro que chega sem o nono dígito conta para o mesmo destinatário. `whatsapp-attendances` (uma conversa por linha): `contactName` e `contactPhone` (só nos dashboards logados), `status` (Nova, Em atendimento, Encerrada), `isOpen`, `connection`, `provider`, `team`, `attendant`, `isUnassigned`, `aiCampaign`, `aiActive`, `aiHandoff`, `unreadCount`, `isWaiting` (aberta, sem IA respondendo e sem resposta humana ou com mensagens não lidas), `firstResponseMinutes`, `durationMinutes` (só encerradas), `openMinutes` (idade da conversa aberta), `waitingMinutes` (há quanto tempo o contato espera uma pessoa), `avgResponseMinutes` (média entre cada mensagem do contato e a próxima resposta humana), `outcome`, `closeStatus`, `closeReason`, `sentimentScore`, `sentimentLabel` (Positivo, Neutro, Negativo, Sem classificação), `archived` e datas. `whatsapp-conversation-events` (um evento da linha do tempo por linha): `kind`, `source`, `actor`, `reason` (só quando é estruturado; nunca o resumo da conversa), `outcome`, `closeStatus`, `team`, `attendant`, `aiCampaign`, `connection` e `createdAt`. `whatsapp-sla-cycles` (um ciclo de SLA por linha): `policy`, `team`, `attendant`, `firstResponseState` e `resolutionState` (No prazo, Em risco, Estourado, Cumprido, Não avaliado, Sem meta), `firstResponseBreached`, `resolutionBreached`, `slaBreached`, `slaAtRisk`, `firstResponseMetPct` e `resolutionMetPct` (0 ou 100: a média é a taxa), metas e tempos em minutos e datas. `whatsapp-team-members` (um atendente por equipe por linha, estado atual): `team`, `attendant`, `role` (Líder, Agente), `presence` (Disponível, Ausente), `isOnline`, `openConversations` e datas. `whatsapp-messages` (uma mensagem por linha, sem o texto): direção, tipo, status, autor (Contato, IA, Atendente, Sistema), `deliveredPct`/`readPct`/`failedPct` e motivo da falha. `whatsapp-broadcast-recipients`: transmissão, envio, entrega e motivo da falha. `whatsapp-templates` (estado atual): categoria, status, qualidade e botões. `whatsapp-costs`: categoria, origem, `amount` (custo estimado, zerado quando estornado) e quantidade. `whatsapp-ai-campaign-actions`: ações executadas pela IA nas campanhas, com `isSuccess`. `whatsapp-calls`: direção, status, `answeredPct`, duração e atendente. `whatsapp-charges` (Pix e boleto): `method`, status, `amount`, `paidAmount` e `paidPct`. `whatsapp-appointments`: serviço, profissional, status, `noShowPct` e data. `whatsapp-chatbot-sessions`: chatbot, status, `finishedPct` e duração. `whatsapp-flow-responses`: flow, categoria, `completedPct` (nunca as respostas). `whatsapp-ad-referrals` e `whatsapp-ad-spends`: origem das conversas por anúncio e investimento por período. `whatsapp-contacts` (sem identificação): `hasWhatsapp`, descadastro, bloqueio e vínculo com o CRM.',
    example: {
      id: 'ckr1',
      campaign: 'Santander',
      campaignStatus: 'Concluída',
      sendStatus: 'Enviado',
      isSent: true,
      delivery: 'Lida',
      isDelivered: true,
      response: 'Sim',
      replied: true,
      transferred: true,
      stage: 'Em atendimento',
      isWaiting: false,
      attendant: 'Ana',
      team: 'Retenção',
      outcome: null,
      closeStatus: [],
      sentAt: '2026-11-17T18:20:00.000Z',
      repliedAt: '2026-11-17T18:28:15.000Z',
      closedAt: null,
      createdAt: '2026-11-17T18:00:00.000Z',
    },
  }),
)
