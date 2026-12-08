'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { notify } from '@/lib/notify'
import {
  useCreateCrmGoal,
  useCrmGoalMembers,
  useCrmGoalTeams,
  useUpdateCrmGoal,
} from '@/src/hooks/use-crm-goals'
import type { GoalMetricKey } from '@/src/lib/crm-goals/metrics'
import type { GoalPeriodicity } from '@/src/lib/crm-goals/period'
import type { CrmGoalProgressDTO } from '@/types/crm-goal'
import {
  dateInputToIso,
  isoToDateInput,
  METRIC_OPTIONS,
  PERIODICITY_OPTIONS,
} from './goal-format'

const SELF = 'self'

function labelOf<T extends string>(
  options: { value: T; label: string }[],
  value: T,
): string {
  return options.find((option) => option.value === value)?.label ?? ''
}

function OptionSelect<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  id: string
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={value}
        onValueChange={(next) => next && onChange(next as T)}
        disabled={disabled}
      >
        <SelectTrigger id={id} className='w-full'>
          <SelectValue>{labelOf(options, value)}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

/** Create or edit a goal. Managers may target other people and teams. */
export function GoalDialog({
  workspaceId,
  open,
  onOpenChange,
  goal,
  isPrivileged,
}: {
  workspaceId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  goal: CrmGoalProgressDTO | null
  isPrivileged: boolean
}) {
  const editing = !!goal
  const create = useCreateCrmGoal(workspaceId)
  const update = useUpdateCrmGoal(workspaceId)
  const teams = useCrmGoalTeams(workspaceId)
  const members = useCrmGoalMembers(workspaceId, isPrivileged)

  const [name, setName] = useState('')
  const [metric, setMetric] = useState<GoalMetricKey>('PROPOSALS_SENT')
  const [scope, setScope] = useState<'USER' | 'TEAM'>('USER')
  const [ownerId, setOwnerId] = useState(SELF)
  const [teamId, setTeamId] = useState('')
  const [periodicity, setPeriodicity] = useState<GoalPeriodicity>('WEEKLY')
  const [target, setTarget] = useState('')
  const [custom, setCustom] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  useEffect(() => {
    if (!open) return
    setName(goal?.name ?? '')
    setMetric(goal?.metric ?? 'PROPOSALS_SENT')
    setScope(goal?.scope ?? 'USER')
    setOwnerId(goal?.ownerUserId ?? SELF)
    setTeamId(goal?.teamId ?? '')
    setPeriodicity(goal?.periodicity ?? 'WEEKLY')
    setTarget(goal ? String(goal.target) : '')
    setCustom(!!goal?.customStartsAt)
    setFrom(isoToDateInput(goal?.customStartsAt ?? null))
    setTo(
      goal?.customEndsAt
        ? isoToDateInput(
            new Date(new Date(goal.customEndsAt).getTime() - 1).toISOString(),
          )
        : '',
    )
  }, [open, goal])

  const targetNumber = Number(target.replace(',', '.'))
  const rangeValid = !custom || (!!from && !!to && to >= from)
  const teamValid = scope !== 'TEAM' || !!teamId
  const valid = targetNumber > 0 && rangeValid && teamValid
  const pending = create.isPending || update.isPending

  async function handleSubmit() {
    if (!valid) return
    const range = custom
      ? {
          customStartsAt: dateInputToIso(from, false),
          customEndsAt: dateInputToIso(to, true),
        }
      : { customStartsAt: null, customEndsAt: null }
    try {
      if (goal) {
        await update.mutateAsync({
          id: goal.id,
          name: name.trim() || null,
          target: targetNumber,
          periodicity,
          ...range,
        })
        notify.success('Meta atualizada')
      } else {
        await create.mutateAsync({
          name: name.trim() || undefined,
          metric,
          scope,
          ownerUserId:
            scope === 'USER' && ownerId !== SELF ? ownerId : undefined,
          teamId: scope === 'TEAM' ? teamId : undefined,
          periodicity,
          target: targetNumber,
          ...(custom
            ? {
                customStartsAt: range.customStartsAt ?? undefined,
                customEndsAt: range.customEndsAt ?? undefined,
              }
            : {}),
        })
        notify.success('Meta criada')
      }
      onOpenChange(false)
    } catch (error) {
      notify.error(error)
    }
  }

  const ownerOptions = [
    { value: SELF, label: 'Eu' },
    ...(members.data ?? []).map((member) => ({
      value: member.id,
      label: member.name,
    })),
  ]
  const teamOptions = (teams.data ?? []).map((team) => ({
    value: team.id,
    label: team.name,
  }))
  const scopeOptions = [
    { value: 'USER' as const, label: 'Individual' },
    { value: 'TEAM' as const, label: 'Equipe' },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar meta' : 'Nova meta'}</DialogTitle>
          <DialogDescription>
            O progresso vem dos registros do CRM, calculado no fuso de São
            Paulo.
          </DialogDescription>
        </DialogHeader>

        <FieldGroup>
          <Field>
            <FieldLabel htmlFor='goal-name'>Nome (opcional)</FieldLabel>
            <Input
              id='goal-name'
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>

          <OptionSelect
            id='goal-metric'
            label='Tipo de meta'
            value={metric}
            options={METRIC_OPTIONS}
            onChange={setMetric}
            disabled={editing}
          />

          {isPrivileged && !editing ? (
            <>
              <OptionSelect
                id='goal-scope'
                label='Para'
                value={scope}
                options={scopeOptions}
                onChange={setScope}
              />
              {scope === 'USER' ? (
                <OptionSelect
                  id='goal-owner'
                  label='Responsável'
                  value={ownerId}
                  options={ownerOptions}
                  onChange={setOwnerId}
                />
              ) : (
                <OptionSelect
                  id='goal-team'
                  label='Equipe'
                  value={teamId}
                  options={teamOptions}
                  onChange={setTeamId}
                />
              )}
            </>
          ) : null}

          <OptionSelect
            id='goal-periodicity'
            label='Periodicidade'
            value={periodicity}
            options={PERIODICITY_OPTIONS}
            onChange={setPeriodicity}
          />

          <Field>
            <FieldLabel htmlFor='goal-target'>Valor da meta</FieldLabel>
            <Input
              id='goal-target'
              type='number'
              min={0}
              step='any'
              inputMode='decimal'
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
          </Field>

          <Field orientation='horizontal'>
            <Switch
              id='goal-custom'
              checked={custom}
              onCheckedChange={(checked) => setCustom(checked === true)}
            />
            <FieldLabel htmlFor='goal-custom'>
              Usar um intervalo de datas próprio
            </FieldLabel>
          </Field>

          {custom ? (
            <div className='grid grid-cols-2 gap-3'>
              <Field>
                <FieldLabel htmlFor='goal-from'>Início</FieldLabel>
                <Input
                  id='goal-from'
                  type='date'
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor='goal-to'>Fim</FieldLabel>
                <Input
                  id='goal-to'
                  type='date'
                  min={from || undefined}
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                />
              </Field>
            </div>
          ) : null}
        </FieldGroup>

        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={!valid || pending}>
            {pending ? 'Salvando...' : editing ? 'Salvar' : 'Criar meta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
