'use client'

import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Cursor01Icon,
  GitBranchIcon,
  Mail01Icon,
  MailOpen01Icon,
  type PlayIcon,
  PlusSignIcon,
  Ticket01Icon,
  Time04Icon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { SteelIcon } from '@/components/icon/icon'
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  CRM_WORKFLOW_TRIGGER_REGISTRY,
  type CrmWorkflowSystemTriggerType,
  type CrmWorkflowTriggerEntry,
  defaultTriggerDataFor,
  findTriggerEntry,
  findTriggerEntryForData,
  isSystemTriggerType,
  type TriggerConfigField,
  type TriggerFamily,
} from '@/src/lib/crm-workflow/triggers'
import type {
  CrmWorkflowBaseTriggerType,
  CrmWorkflowTriggerData,
} from '@/src/schemas/crm-workflow.schema'

type IconType = typeof PlayIcon

const FAMILY_LABEL: Record<TriggerFamily, string> = {
  message: 'Mensagens',
  engagement: 'Engajamento',
  sales: 'Vendas',
  monitoring: 'Prazos e acompanhamento',
}

const FAMILY_ORDER: TriggerFamily[] = [
  'message',
  'engagement',
  'sales',
  'monitoring',
]

const FAMILY_ICON: Record<TriggerFamily, IconType> = {
  message: WhatsappIcon,
  engagement: Cursor01Icon,
  sales: PlusSignIcon,
  monitoring: Time04Icon,
}

const ENTRY_ICON: Record<string, IconType> = {
  'email-opened': MailOpen01Icon,
  'message-delivered': Mail01Icon,
  'proposal-sent': Ticket01Icon,
}

function iconOf(entry: CrmWorkflowTriggerEntry): IconType {
  return ENTRY_ICON[entry.id] ?? FAMILY_ICON[entry.family]
}

/** Atalhos do painel de leads: mesmo contrato de trigger (entity `lead` +
 * `leadEvent`), só pré-configurados para os eventos do pipeline. */
export const LEAD_TRIGGER_PRESETS: {
  id: string
  label: string
  icon: IconType
  data: CrmWorkflowTriggerData
}[] = [
  {
    id: 'lead-created',
    label: 'Lead criado',
    icon: PlusSignIcon,
    data: { type: 'record-is-created', entity: 'lead' },
  },
  {
    id: 'lead-stage-changed',
    label: 'Etapa do lead alterada',
    icon: GitBranchIcon,
    data: {
      type: 'record-is-updated',
      entity: 'lead',
      fields: [],
      leadEvent: 'stage-changed',
    },
  },
  {
    id: 'lead-won',
    label: 'Lead ganho',
    icon: CheckmarkCircle02Icon,
    data: {
      type: 'record-is-updated',
      entity: 'lead',
      fields: [],
      leadEvent: 'won',
    },
  },
  {
    id: 'lead-lost',
    label: 'Lead perdido',
    icon: Cancel01Icon,
    data: {
      type: 'record-is-updated',
      entity: 'lead',
      fields: [],
      leadEvent: 'lost',
    },
  },
]

/** Label, description and icon of a stored trigger the editor card shows. */
export function systemTriggerMeta(type: string): {
  label: string
  description: string
  icon: IconType
} | null {
  const entry = findTriggerEntryForData({ type })
  if (!entry || !isSystemTriggerType(type)) return null
  return {
    label: entry.label,
    description: entry.description,
    icon: iconOf(entry),
  }
}

/** Default data of a base (non-automation) trigger. */
export function defaultTriggerData(
  type: CrmWorkflowBaseTriggerType,
): CrmWorkflowTriggerData {
  switch (type) {
    case 'record-is-created':
    case 'record-is-deleted':
      return { type, entity: 'person' }
    case 'record-is-updated':
    case 'record-is-created-or-updated':
      return { type, entity: 'person', fields: [] }
    case 'launch-manually':
      return { type, inputs: [] }
    case 'on-a-schedule':
      return { type, cron: '0 9 * * *', timezone: 'America/Sao_Paulo' }
    case 'webhook':
      return { type, token: makeWebhookToken() }
    case 'newsletter-subscribed':
    case 'newsletter-unsubscribed':
    case 'newsletter-issue-opened':
    case 'newsletter-link-clicked':
      return { type }
  }
}

function makeWebhookToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** Default data of any trigger type, base or automation. */
export function defaultDataForTriggerType(
  type: string,
): CrmWorkflowTriggerData | null {
  if (isSystemTriggerType(type)) {
    const entry = findTriggerEntry(type)
    return entry ? triggerDataOf(entry) : null
  }
  return defaultTriggerData(type as CrmWorkflowBaseTriggerType)
}

/** Trigger data (to store in the workflow) of a registry entry. */
export function triggerDataOf(
  entry: CrmWorkflowTriggerEntry,
): CrmWorkflowTriggerData {
  return defaultTriggerDataFor(entry) as CrmWorkflowTriggerData
}

/**
 * Menu groups of the automation triggers, one per family, for the editor's
 * "Adicionar etapa" menu. Picking one stores the trigger with its defaults;
 * the filters are then edited in `WorkflowSystemTriggerFields`.
 */
export function WorkflowTriggerPickerGroups({
  onPick,
}: {
  onPick: (data: CrmWorkflowTriggerData) => void
}) {
  return (
    <>
      {FAMILY_ORDER.map((family) => {
        const entries = CRM_WORKFLOW_TRIGGER_REGISTRY.filter(
          (entry) => entry.family === family,
        )
        return (
          <DropdownMenuGroup key={family}>
            <DropdownMenuLabel>{`Automação: ${FAMILY_LABEL[family]}`}</DropdownMenuLabel>
            {entries.map((entry) => (
              <DropdownMenuItem
                key={entry.id}
                onClick={() => onPick(triggerDataOf(entry))}
              >
                <SteelIcon icon={iconOf(entry)} strokeWidth={2} />
                <span className='flex-1'>{entry.label}</span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
          </DropdownMenuGroup>
        )
      })}
    </>
  )
}

export function isSystemTriggerData(
  data: CrmWorkflowTriggerData,
): data is Extract<
  CrmWorkflowTriggerData,
  { type: CrmWorkflowSystemTriggerType }
> {
  return isSystemTriggerType(data.type)
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: TriggerConfigField
  value: unknown
  onChange: (value: string | number | undefined) => void
}) {
  const id = `wf-trigger-${field.name}`
  if (field.kind === 'select') {
    return (
      <select
        id={id}
        className='h-9 w-full rounded-md border border-input bg-background px-2 text-sm'
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value || undefined)}
      >
        {(field.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    )
  }
  if (field.kind === 'number') {
    return (
      <Input
        id={id}
        type='number'
        min={field.min}
        max={field.max}
        value={typeof value === 'number' ? value : ''}
        onChange={(e) =>
          onChange(e.target.value === '' ? undefined : Number(e.target.value))
        }
      />
    )
  }
  return (
    <Input
      id={id}
      value={typeof value === 'string' ? value : ''}
      placeholder={field.placeholder}
      maxLength={500}
      onChange={(e) => onChange(e.target.value || undefined)}
    />
  )
}

/**
 * Filters of an automation trigger, rendered from the registry's field list,
 * plus the payload paths the workflow can use after it.
 */
export function WorkflowSystemTriggerFields({
  data,
  onChange,
}: {
  data: CrmWorkflowTriggerData
  onChange: (next: CrmWorkflowTriggerData) => void
}) {
  const entry = findTriggerEntry(data.type)
  if (!entry) return null
  const values = data as unknown as Record<string, unknown>
  const set = (name: string, value: string | number | undefined) => {
    const { [name]: _drop, ...rest } = values
    onChange(
      (value === undefined
        ? rest
        : { ...rest, [name]: value }) as CrmWorkflowTriggerData,
    )
  }
  return (
    <div className='space-y-4'>
      <p className='text-muted-foreground text-sm'>{entry.description}</p>
      {entry.configFields.map((field) => (
        <div key={field.name} className='space-y-1.5'>
          <Label
            htmlFor={`wf-trigger-${field.name}`}
            className='text-muted-foreground text-xs'
          >
            {field.label}
          </Label>
          <FieldInput
            field={field}
            value={values[field.name]}
            onChange={(value) => set(field.name, value)}
          />
          {field.hint ? (
            <p className='text-muted-foreground/70 text-xs'>{field.hint}</p>
          ) : null}
        </div>
      ))}
      <div className='space-y-1'>
        <p className='text-muted-foreground text-xs'>
          Disponível nas etapas seguintes:
        </p>
        <ul className='space-y-0.5 text-muted-foreground text-xs'>
          {entry.payloadFields.map((field) => (
            <li key={field.path}>
              <code>{`{{${field.path}}}`}</code> {field.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
