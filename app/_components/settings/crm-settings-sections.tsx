import {
  BlockedIcon,
  ChartHistogramIcon,
  FilterIcon,
  Notification01Icon,
  Route01Icon,
  SecurityLockIcon,
  Shapes01Icon,
  TargetDollarIcon,
  UserMultipleIcon,
  UserShield01Icon,
  ViewIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { CommunicationBlockPanel } from '@/app/_components/crm/communication-block/communication-block-panel'
import { CrmCustomFieldsPanel } from '@/app/_components/crm/crm-custom-fields-panel'
import { CrmPipelinesPanel } from '@/app/_components/crm/crm-pipelines-panel'
import { CrmAuditLogSection } from '@/app/_components/settings/crm-audit-log-section'
import { CrmCustomerWinbackSection } from '@/app/_components/settings/crm-customer-winback-section'
import { CrmDealsSettingsSection } from '@/app/_components/settings/crm-deals-settings-section'
import { CrmGoalsSettingsSection } from '@/app/_components/settings/crm-goals-settings-section'
import { CrmLeadRulesSection } from '@/app/_components/settings/crm-lead-rules-section'
import { CrmOpportunityOwnerSection } from '@/app/_components/settings/crm-opportunity-owner-section'
import { CrmPipelineSettingsSection } from '@/app/_components/settings/crm-pipeline-settings-section'
import { CrmPrivacySection } from '@/app/_components/settings/crm-privacy-section'
import { CrmProfilesSection } from '@/app/_components/settings/crm-profiles-section'
import { CrmRetentionSettingsSection } from '@/app/_components/settings/crm-retention-settings-section'
import { Card, CardContent } from '@/components/ui/card'

type IconType = Parameters<
  typeof import('@/components/icon/icon').SteelIcon
>[0]['icon']

export interface CrmSettingsSection {
  id: string
  label: string
  group: string
  icon: IconType
  description: string
  render: (workspaceId: string) => ReactNode
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='flex flex-col gap-2'>
      <h2 className='font-medium text-muted-foreground text-sm'>{title}</h2>
      {children}
    </section>
  )
}

/**
 * CRM settings, one route per section (`/crm/settings/<id>`). Users are
 * global to the workspace (Ajustes › Membros) and external connections such
 * as social networks live in Ajustes › Integrações, so neither shows here.
 */
export const LEGACY_CRM_SETTINGS_SECTION_IDS: Record<string, string> = {
  deals: 'opportunities',
  'opportunity-owner': 'opportunities',
  retention: 'customers',
  'customer-winback': 'customers',
}

export const CRM_SETTINGS_SECTIONS: CrmSettingsSection[] = [
  {
    id: 'pipelines',
    label: 'Funis',
    group: 'Funil de vendas',
    icon: Route01Icon,
    description: 'Funis e etapas de leads e oportunidades.',
    render: (id) => (
      <Panel>
        <CrmPipelinesPanel workspaceId={id} />
      </Panel>
    ),
  },
  {
    id: 'lead-rules',
    label: 'Regras de leads',
    group: 'Leads e clientes',
    icon: FilterIcon,
    description: 'Pontuação e roteamento de leads.',
    render: (id) => <CrmLeadRulesSection workspaceId={id} />,
  },
  {
    id: 'funnel',
    label: 'Regras de etapas',
    group: 'Funil de vendas',
    icon: ChartHistogramIcon,
    description: 'Regras de passagem entre etapas do funil e das propostas.',
    render: (id) => <CrmPipelineSettingsSection workspaceId={id} />,
  },
  {
    id: 'goals',
    label: 'Avisos de metas',
    group: 'Funil de vendas',
    icon: Notification01Icon,
    description: 'Avisos de progresso, conclusão e risco das metas.',
    render: (id) => <CrmGoalsSettingsSection workspaceId={id} />,
  },
  {
    id: 'opportunities',
    label: 'Oportunidades',
    group: 'Funil de vendas',
    icon: TargetDollarIcon,
    description:
      'Validade de propostas, regras de negócios e responsável automático.',
    render: (id) => (
      <div className='flex flex-col gap-6'>
        <Group title='Propostas e negócios'>
          <CrmDealsSettingsSection workspaceId={id} />
        </Group>
        <Group title='Responsável automático'>
          <CrmOpportunityOwnerSection workspaceId={id} />
        </Group>
      </div>
    ),
  },
  {
    id: 'customers',
    label: 'Clientes',
    group: 'Leads e clientes',
    icon: UserMultipleIcon,
    description:
      'Retenção de clientes insatisfeitos e recuperação dos que ficarem inativos.',
    render: (id) => (
      <div className='flex flex-col gap-6'>
        <Group title='Retenção'>
          <CrmRetentionSettingsSection workspaceId={id} />
        </Group>
        <Group title='Recuperação'>
          <CrmCustomerWinbackSection workspaceId={id} />
        </Group>
      </div>
    ),
  },
  {
    id: 'custom-fields',
    label: 'Campos customizados',
    group: 'Leads e clientes',
    icon: Shapes01Icon,
    description: 'Campos extras de leads, pessoas, empresas e oportunidades.',
    render: (id) => (
      <Panel>
        <CrmCustomFieldsPanel workspaceId={id} />
      </Panel>
    ),
  },
  {
    id: 'profiles',
    label: 'Perfis de acesso',
    group: 'Governança',
    icon: UserShield01Icon,
    description: 'O que cada perfil enxerga e edita no CRM.',
    render: (id) => <CrmProfilesSection workspaceId={id} />,
  },
  {
    id: 'privacy',
    label: 'Privacidade',
    group: 'Governança',
    icon: SecurityLockIcon,
    description: 'Tratamento de dados pessoais no CRM.',
    render: () => <CrmPrivacySection />,
  },
  {
    id: 'communication-block',
    label: 'Lista de bloqueio',
    group: 'Governança',
    icon: BlockedIcon,
    description:
      'E-mails, telefones e domínios que a empresa não quer contatar.',
    render: (id) => (
      <Panel>
        <CommunicationBlockPanel workspaceId={id} />
      </Panel>
    ),
  },
  {
    id: 'audit',
    label: 'Auditoria',
    group: 'Governança',
    icon: ViewIcon,
    description: 'Histórico de alterações do CRM.',
    render: (id) => <CrmAuditLogSection workspaceId={id} />,
  },
]
