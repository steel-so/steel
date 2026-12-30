import {
  AiMagicIcon,
  Archive02Icon,
  BotIcon,
  Call02Icon,
  Clock01Icon,
  ContactBookIcon,
  Invoice01Icon,
  MessageMultiple01Icon,
  UserBlock01Icon,
  WebDesign01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { WhatsappBlockedContactsSettings } from '../contact-block/whatsapp-blocked-contacts-settings'
import { WhatsappSettingsAi } from './whatsapp-settings-ai'
import { WhatsappSettingsAiKnowledge } from './whatsapp-settings-ai-knowledge'
import { WhatsappSettingsAiMedia } from './whatsapp-settings-ai-media'
import { WhatsappSettingsArchive } from './whatsapp-settings-archive'
import { WhatsappSettingsAudioTranscription } from './whatsapp-settings-audio-transcription'
import { WhatsappSettingsBoleto } from './whatsapp-settings-boleto'
import { WhatsappSettingsBusinessHours } from './whatsapp-settings-business-hours'
import { WhatsappSettingsCallRecording } from './whatsapp-settings-call-recording'
import { WhatsappSettingsCloseStatuses } from './whatsapp-settings-close-statuses'
import { WhatsappSettingsContactFields } from './whatsapp-settings-contact-fields'
import { WhatsappSettingsCopilot } from './whatsapp-settings-copilot'
import { WhatsappSettingsDistribution } from './whatsapp-settings-distribution'
import { WhatsappSettingsNumberCheck } from './whatsapp-settings-number-check'
import { WhatsappSettingsPix } from './whatsapp-settings-pix'
import { WhatsappSettingsService } from './whatsapp-settings-service'
import { WhatsappSettingsSla } from './whatsapp-settings-sla'
import { WhatsappSettingsVoiceAgent } from './whatsapp-settings-voice-agent'
import { WhatsappSettingsWidget } from './whatsapp-settings-widget'

type IconType = Parameters<
  typeof import('@/components/icon/icon').SteelIcon
>[0]['icon']

export interface ZapSettingsSection {
  id: string
  label: string
  group: string
  icon: IconType
  description: string
  render: (workspaceId: string) => ReactNode
}

/**
 * Comunicação settings, one route per section (`/zap/configuracoes/<id>`).
 * The WhatsApp connections themselves (Meta Cloud API, Z-API, Meta channels)
 * are an integration and live in Ajustes › Integrações › WhatsApp.
 */
export const ZAP_SETTINGS_SECTIONS: ZapSettingsSection[] = [
  {
    id: 'service',
    label: 'Atendimento',
    group: 'Atendimento',
    icon: MessageMultiple01Icon,
    description: 'Regras gerais do atendimento e distribuição das conversas.',
    render: (id) => (
      <div className='space-y-6'>
        <WhatsappSettingsService workspaceId={id} />
        <WhatsappSettingsDistribution workspaceId={id} />
        <WhatsappSettingsCloseStatuses workspaceId={id} />
      </div>
    ),
  },
  {
    id: 'hours-sla',
    label: 'Horário e SLA',
    group: 'Atendimento',
    icon: Clock01Icon,
    description: 'Horário de atendimento e metas de primeira resposta.',
    render: (id) => (
      <div className='space-y-6'>
        <WhatsappSettingsBusinessHours workspaceId={id} />
        <WhatsappSettingsSla workspaceId={id} />
      </div>
    ),
  },
  {
    id: 'billing',
    label: 'Cobranças',
    group: 'Atendimento',
    icon: Invoice01Icon,
    description: 'Pix e boleto enviados na conversa.',
    render: (id) => (
      <div className='space-y-6'>
        <WhatsappSettingsPix workspaceId={id} />
        <WhatsappSettingsBoleto workspaceId={id} />
      </div>
    ),
  },
  {
    id: 'contact-fields',
    label: 'Campos dos contatos',
    group: 'Atendimento',
    icon: ContactBookIcon,
    description: 'Campos próprios dos contatos, como CPF e CNPJ.',
    render: (id) => <WhatsappSettingsContactFields workspaceId={id} />,
  },
  {
    id: 'contacts',
    label: 'Contatos e arquivo',
    group: 'Atendimento',
    icon: Archive02Icon,
    description: 'Verificação de números e arquivamento de conversas.',
    render: (id) => (
      <div className='space-y-6'>
        <WhatsappSettingsNumberCheck workspaceId={id} />
        <WhatsappSettingsArchive workspaceId={id} />
      </div>
    ),
  },
  {
    id: 'blocked-contacts',
    label: 'Contatos bloqueados',
    group: 'Atendimento',
    icon: UserBlock01Icon,
    description:
      'Contatos bloqueados em cada número, desbloqueio e sincronização com a Meta e a Z-API.',
    render: (id) => <WhatsappBlockedContactsSettings workspaceId={id} />,
  },
  {
    id: 'ai',
    label: 'IA e conhecimento',
    group: 'Inteligência',
    icon: AiMagicIcon,
    description:
      'Resposta automática, copiloto, transcrição de áudios e base de conhecimento.',
    render: (id) => (
      <div className='space-y-6'>
        <WhatsappSettingsAi workspaceId={id} />
        <WhatsappSettingsCopilot workspaceId={id} />
        <WhatsappSettingsAudioTranscription workspaceId={id} />
        <WhatsappSettingsAiKnowledge workspaceId={id} />
        <WhatsappSettingsAiMedia workspaceId={id} />
      </div>
    ),
  },
  {
    id: 'voice',
    label: 'Atendente de voz',
    group: 'Inteligência',
    icon: BotIcon,
    description: 'Agente de voz que atende as ligações.',
    render: (id) => <WhatsappSettingsVoiceAgent workspaceId={id} />,
  },
  {
    id: 'calls',
    label: 'Gravação de chamadas',
    group: 'Inteligência',
    icon: Call02Icon,
    description: 'Gravação e retenção das ligações.',
    render: (id) => <WhatsappSettingsCallRecording workspaceId={id} />,
  },
  {
    id: 'widget',
    label: 'Chat do site',
    group: 'Canais',
    icon: WebDesign01Icon,
    description: 'Widget de chat para incorporar no seu site.',
    render: (id) => <WhatsappSettingsWidget workspaceId={id} />,
  },
]
