'use client'

import { useQuery } from '@tanstack/react-query'
import type * as React from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiFetch } from '@/src/hooks/_fetch'
import { useCrmMembers } from '@/src/hooks/use-crm-members'
import { useWhatsAppTeams } from '@/src/hooks/use-whatsapp-teams'
import {
  CRM_WORKFLOW_DUE_UNITS,
  CRM_WORKFLOW_NOTIFY_AUDIENCES,
  CRM_WORKFLOW_SCORE_MODES,
  CRM_WORKFLOW_STAGES,
  CRM_WORKFLOW_TASK_KINDS,
  CRM_WORKFLOW_TEMPERATURES,
  type CrmWorkflowNodeData,
} from '@/src/schemas/crm-workflow.schema'
import type { CrmMailingListDTO } from '@/types/crm-email-marketing'
import {
  WORKFLOW_DUE_UNIT_LABELS,
  WORKFLOW_NOTIFY_AUDIENCE_LABELS,
  WORKFLOW_SCORE_MODE_LABELS,
  WORKFLOW_STAGE_LABELS,
  WORKFLOW_TASK_KIND_LABELS,
  WORKFLOW_TEMPERATURE_LABELS,
} from './workflow-labels'

/**
 * Fields of the action steps that act on a lead, a list, a task or a person to
 * notify. Every id is picked from a list of what exists in the workspace.
 */

export const WORKFLOW_ACTION_FIELD_TYPES = [
  'add-to-list',
  'remove-from-list',
  'change-score',
  'change-classification',
  'change-stage',
  'start-ai-attendance',
  'handoff-to-human',
  'create-opportunity',
  'create-task',
  'notify',
  'end-automation',
] as const

type ActionData = Extract<
  CrmWorkflowNodeData,
  { type: (typeof WORKFLOW_ACTION_FIELD_TYPES)[number] }
>

export function isActionFieldNode(
  data: CrmWorkflowNodeData,
): data is ActionData {
  return (WORKFLOW_ACTION_FIELD_TYPES as readonly string[]).includes(data.type)
}

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div className='space-y-1.5'>
      <Label className='text-foreground text-sm'>{label}</Label>
      {children}
      {hint && <p className='text-muted-foreground/70 text-xs'>{hint}</p>}
    </div>
  )
}

function Select({
  value,
  options,
  onChange,
  label,
  placeholder,
}: {
  value: string
  options: { value: string; label: string }[]
  onChange: (v: string) => void
  label: string
  placeholder?: string
}) {
  return (
    <select
      aria-label={label}
      className='h-9 w-full rounded-md border border-input bg-background px-2 text-sm'
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {placeholder !== undefined && <option value=''>{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

function useMailingLists(workspaceId?: string) {
  return useQuery({
    queryKey: ['crm-mailing-lists', workspaceId],
    queryFn: () =>
      apiFetch<CrmMailingListDTO[]>(
        `/api/workspaces/${workspaceId}/crm/mailing-lists`,
        undefined,
        'Erro ao buscar as listas',
      ),
    enabled: !!workspaceId,
    staleTime: 60 * 1000,
  })
}

function ListPicker({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId?: string
  value: string
  onChange: (id: string) => void
}) {
  const { data } = useMailingLists(workspaceId)
  return (
    <Field label='Lista'>
      <Select
        label='Lista'
        value={value}
        placeholder='Escolha a lista'
        options={(data ?? []).map((list) => ({
          value: list.id,
          label: list.name,
        }))}
        onChange={onChange}
      />
    </Field>
  )
}

function MemberPicker({
  workspaceId,
  label,
  value,
  onChange,
  placeholder,
}: {
  workspaceId: string
  label: string
  value: string
  onChange: (id: string) => void
  placeholder: string
}) {
  const { data } = useCrmMembers(workspaceId)
  return (
    <Field label={label}>
      <Select
        label={label}
        value={value}
        placeholder={placeholder}
        options={(data ?? []).map((member) => ({
          value: member.id,
          label: member.name || member.email,
        }))}
        onChange={onChange}
      />
    </Field>
  )
}

function TeamPicker({
  workspaceId,
  value,
  onChange,
  placeholder,
}: {
  workspaceId: string
  value: string
  onChange: (id: string) => void
  placeholder: string
}) {
  const { data } = useWhatsAppTeams(workspaceId)
  return (
    <Field label='Equipe'>
      <Select
        label='Equipe'
        value={value}
        placeholder={placeholder}
        options={(data ?? []).map((team) => ({
          value: team.id,
          label: team.name,
        }))}
        onChange={onChange}
      />
    </Field>
  )
}

const LEAD_HINT =
  'Deixe vazio para usar o lead que iniciou a automação (ou o do mesmo contato).'

function LeadField({
  value,
  onChange,
}: {
  value?: string
  onChange: (value: string | undefined) => void
}) {
  return (
    <Field label='Lead (opcional)' hint={LEAD_HINT}>
      <Input
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || undefined)}
        placeholder='{{trigger.record.id}}'
      />
    </Field>
  )
}

export function WorkflowActionFields({
  data,
  onChange,
  workspaceId,
}: {
  data: ActionData
  onChange: (next: CrmWorkflowNodeData) => void
  workspaceId?: string
}) {
  const ws = workspaceId ?? ''
  switch (data.type) {
    case 'add-to-list':
    case 'remove-from-list':
      return (
        <>
          <ListPicker
            workspaceId={workspaceId}
            value={data.listId}
            onChange={(listId) => onChange({ ...data, listId })}
          />
          <Field
            label='E-mail (opcional)'
            hint='Vazio usa o e-mail do contato que iniciou a automação.'
          >
            <Input
              value={data.email ?? ''}
              onChange={(e) =>
                onChange({ ...data, email: e.target.value || undefined })
              }
              placeholder='{{trigger.record.emails.0}}'
            />
          </Field>
        </>
      )
    case 'change-score':
      return (
        <>
          <Field label='Como alterar'>
            <Select
              label='Como alterar'
              value={data.mode}
              options={CRM_WORKFLOW_SCORE_MODES.map((mode) => ({
                value: mode,
                label: WORKFLOW_SCORE_MODE_LABELS[mode],
              }))}
              onChange={(mode) =>
                onChange({
                  ...data,
                  mode: mode as (typeof CRM_WORKFLOW_SCORE_MODES)[number],
                })
              }
            />
          </Field>
          <Field label='Pontos'>
            <Input
              type='number'
              min={0}
              value={data.points}
              onChange={(e) =>
                onChange({ ...data, points: Number(e.target.value) || 0 })
              }
            />
          </Field>
          <LeadField
            value={data.leadId}
            onChange={(leadId) => onChange({ ...data, leadId })}
          />
        </>
      )
    case 'change-classification':
      return (
        <>
          <Field label='Classificação'>
            <Select
              label='Classificação'
              value={data.temperature}
              options={CRM_WORKFLOW_TEMPERATURES.map((temperature) => ({
                value: temperature,
                label: WORKFLOW_TEMPERATURE_LABELS[temperature],
              }))}
              onChange={(temperature) =>
                onChange({
                  ...data,
                  temperature:
                    temperature as (typeof CRM_WORKFLOW_TEMPERATURES)[number],
                })
              }
            />
          </Field>
          <LeadField
            value={data.leadId}
            onChange={(leadId) => onChange({ ...data, leadId })}
          />
        </>
      )
    case 'change-stage':
      return (
        <>
          <Field
            label='Etapa comercial'
            hint='Só avança: nunca volta uma etapa, e respeita os limites definidos pelo gestor.'
          >
            <Select
              label='Etapa comercial'
              value={data.stage}
              options={CRM_WORKFLOW_STAGES.map((stage) => ({
                value: stage,
                label: WORKFLOW_STAGE_LABELS[stage],
              }))}
              onChange={(stage) =>
                onChange({
                  ...data,
                  stage: stage as (typeof CRM_WORKFLOW_STAGES)[number],
                })
              }
            />
          </Field>
          <LeadField
            value={data.leadId}
            onChange={(leadId) => onChange({ ...data, leadId })}
          />
        </>
      )
    case 'start-ai-attendance':
      return (
        <>
          <p className='text-muted-foreground text-xs'>
            Liga a resposta da IA na conversa de WhatsApp deste lead.
          </p>
          <LeadField
            value={data.leadId}
            onChange={(leadId) => onChange({ ...data, leadId })}
          />
        </>
      )
    case 'handoff-to-human':
      return (
        <>
          <MemberPicker
            workspaceId={ws}
            label='Pessoa que atende'
            value={data.assigneeId ?? ''}
            placeholder='Ninguém em especial'
            onChange={(id) =>
              onChange({ ...data, assigneeId: id || undefined })
            }
          />
          <TeamPicker
            workspaceId={ws}
            value={data.teamId ?? ''}
            placeholder='Sem equipe'
            onChange={(id) => onChange({ ...data, teamId: id || undefined })}
          />
          <Field label='Recado (opcional)'>
            <Input
              value={data.note ?? ''}
              onChange={(e) =>
                onChange({ ...data, note: e.target.value || undefined })
              }
            />
          </Field>
          <LeadField
            value={data.leadId}
            onChange={(leadId) => onChange({ ...data, leadId })}
          />
        </>
      )
    case 'create-opportunity':
      return (
        <>
          <Field label='Nome da oportunidade'>
            <Input
              value={data.name}
              onChange={(e) => onChange({ ...data, name: e.target.value })}
            />
          </Field>
          <Field label='Valor (opcional)'>
            <Input
              value={data.amount ?? ''}
              onChange={(e) =>
                onChange({ ...data, amount: e.target.value || undefined })
              }
            />
          </Field>
          <MemberPicker
            workspaceId={ws}
            label='Responsável'
            value={data.ownerId ?? ''}
            placeholder='Pelas regras de distribuição'
            onChange={(id) => onChange({ ...data, ownerId: id || undefined })}
          />
          <LeadField
            value={data.leadId}
            onChange={(leadId) => onChange({ ...data, leadId })}
          />
        </>
      )
    case 'create-task':
      return (
        <>
          <Field label='Título'>
            <Input
              value={data.title}
              onChange={(e) => onChange({ ...data, title: e.target.value })}
              placeholder='Ligar para {{trigger.record.name}}'
            />
          </Field>
          <Field label='Tipo'>
            <Select
              label='Tipo'
              value={data.kind}
              options={CRM_WORKFLOW_TASK_KINDS.map((kind) => ({
                value: kind,
                label: WORKFLOW_TASK_KIND_LABELS[kind],
              }))}
              onChange={(kind) =>
                onChange({
                  ...data,
                  kind: kind as (typeof CRM_WORKFLOW_TASK_KINDS)[number],
                })
              }
            />
          </Field>
          <div className='grid grid-cols-2 gap-2'>
            <Field label='Prazo em'>
              <Input
                type='number'
                min={0}
                value={data.dueIn}
                onChange={(e) =>
                  onChange({ ...data, dueIn: Number(e.target.value) || 0 })
                }
              />
            </Field>
            <Field label='Unidade'>
              <Select
                label='Unidade do prazo'
                value={data.dueUnit}
                options={CRM_WORKFLOW_DUE_UNITS.map((unit) => ({
                  value: unit,
                  label: WORKFLOW_DUE_UNIT_LABELS[unit],
                }))}
                onChange={(dueUnit) =>
                  onChange({
                    ...data,
                    dueUnit: dueUnit as (typeof CRM_WORKFLOW_DUE_UNITS)[number],
                  })
                }
              />
            </Field>
          </div>
          <MemberPicker
            workspaceId={ws}
            label='Responsável'
            value={data.assigneeId ?? ''}
            placeholder='Dono do lead'
            onChange={(id) =>
              onChange({ ...data, assigneeId: id || undefined })
            }
          />
          <Field label='Detalhes (opcional)'>
            <Input
              value={data.body ?? ''}
              onChange={(e) =>
                onChange({ ...data, body: e.target.value || undefined })
              }
            />
          </Field>
          <LeadField
            value={data.leadId}
            onChange={(leadId) => onChange({ ...data, leadId })}
          />
        </>
      )
    case 'notify':
      return (
        <>
          <Field label='Quem recebe'>
            <Select
              label='Quem recebe'
              value={data.audience}
              options={CRM_WORKFLOW_NOTIFY_AUDIENCES.map((audience) => ({
                value: audience,
                label: WORKFLOW_NOTIFY_AUDIENCE_LABELS[audience],
              }))}
              onChange={(audience) =>
                onChange({
                  ...data,
                  audience:
                    audience as (typeof CRM_WORKFLOW_NOTIFY_AUDIENCES)[number],
                })
              }
            />
          </Field>
          {data.audience === 'USER' && (
            <MemberPicker
              workspaceId={ws}
              label='Pessoa'
              value={data.userId ?? ''}
              placeholder='Escolha a pessoa'
              onChange={(id) => onChange({ ...data, userId: id || undefined })}
            />
          )}
          {data.audience === 'TEAM' && (
            <TeamPicker
              workspaceId={ws}
              value={data.teamId ?? ''}
              placeholder='Escolha a equipe'
              onChange={(id) => onChange({ ...data, teamId: id || undefined })}
            />
          )}
          <Field label='Título do aviso'>
            <Input
              value={data.title}
              onChange={(e) => onChange({ ...data, title: e.target.value })}
            />
          </Field>
          <Field label='Mensagem'>
            <Input
              value={data.body}
              onChange={(e) => onChange({ ...data, body: e.target.value })}
            />
          </Field>
        </>
      )
    case 'end-automation':
      return (
        <Field
          label='Resultado'
          hint='Aparece no histórico da execução, por exemplo "Cliente respondeu".'
        >
          <Input
            value={data.outcome}
            onChange={(e) => onChange({ ...data, outcome: e.target.value })}
          />
        </Field>
      )
  }
}
