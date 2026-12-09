'use client'

import { Delete02Icon, PlusSignIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { PagedTableFooter } from '@/app/_components/crm/table/table-pagination'
import { useTablePagination } from '@/app/_components/crm/table/use-table-pagination'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Muted } from '@/components/typography/text/muted'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmAction } from '@/components/ui/confirm-action'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { notify } from '@/lib/notify'
import {
  createCrmResource,
  deleteCrmResource,
  useCrmResourceList,
} from '@/src/hooks/use-crm-resource-list'
import {
  type LookupKind,
  useCrmWorkspaceLookups,
} from '@/src/hooks/use-crm-workspace-lookups'
import {
  LEAD_SIGNAL_KINDS,
  LEAD_SIGNAL_LABELS,
} from '@/src/lib/crm-lead-signals'
import type {
  CrmLeadRoutingRuleDTO,
  CrmLeadScoringRuleDTO,
} from '@/types/crm-lead'

const FIELD_OPTIONS = [
  'name',
  'email',
  'phone',
  'company',
  'jobTitle',
  'source',
  'city',
] as const

const FIELD_LABEL: Record<string, string> = {
  name: 'Nome',
  email: 'E-mail',
  phone: 'Telefone',
  company: 'Empresa',
  jobTitle: 'Cargo',
  source: 'Origem',
  city: 'Cidade',
}

/** Engagement events (newsletter bridge): scoring only, never routing. */
const EVENT_FIELD_OPTIONS = LEAD_SIGNAL_KINDS

const EVENT_FIELD_LABEL: Record<string, string> = {
  ...LEAD_SIGNAL_LABELS,
  newsletter_subscribed: 'Assinou newsletter',
  newsletter_opened: 'Abriu newsletter',
  newsletter_clicked: 'Clicou em link da newsletter',
}

const isEventField = (field: string) => field in EVENT_FIELD_LABEL

/** Opens and clicks may also come from the welcome series e-mails. */
const countsWelcome = (field: string) =>
  field === 'newsletter_opened' || field === 'newsletter_clicked'

const OPERATOR_OPTIONS = [
  'equals',
  'not_equals',
  'contains',
  'is_empty',
  'is_not_empty',
] as const

const OPERATOR_LABEL: Record<string, string> = {
  equals: 'é igual a',
  not_equals: 'é diferente de',
  contains: 'contém',
  is_empty: 'está vazio',
  is_not_empty: 'não está vazio',
}

const LOOKUP_KINDS: LookupKind[] = ['users']

function ConditionSummary({
  field,
  operator,
  value,
  includeWelcome = true,
}: {
  field: string
  operator: string
  value: string | null
  includeWelcome?: boolean
}) {
  if (isEventField(field)) {
    return (
      <span className='text-sm'>
        {EVENT_FIELD_LABEL[field]}
        {field === 'newsletter_clicked' && value
          ? ` (URL contém "${value}")`
          : ''}
        {countsWelcome(field) && !includeWelcome ? ', só edições' : ''}
        <span className='text-muted-foreground'> · uma vez por evento</span>
      </span>
    )
  }
  const needsValue = operator !== 'is_empty' && operator !== 'is_not_empty'
  return (
    <span className='text-sm'>
      {FIELD_LABEL[field] ?? field} {OPERATOR_LABEL[operator] ?? operator}
      {needsValue && value ? ` "${value}"` : ''}
    </span>
  )
}

function EventRuleHint({
  field,
  value,
  onValue,
  includeWelcome,
  onIncludeWelcome,
}: {
  field: string
  value: string
  onValue: (value: string) => void
  includeWelcome: boolean
  onIncludeWelcome: (value: boolean) => void
}) {
  return (
    <>
      {field === 'newsletter_clicked' ? (
        <Field>
          <FieldLabel>URL contém (opcional)</FieldLabel>
          <Input
            value={value}
            onChange={(e) => onValue(e.target.value)}
            placeholder='Ex.: /precos'
          />
        </Field>
      ) : null}
      {countsWelcome(field) ? (
        <div className='flex items-start gap-2'>
          <Checkbox
            id='scoring-include-welcome'
            checked={includeWelcome}
            onCheckedChange={(checked) => onIncludeWelcome(checked === true)}
          />
          <Label
            htmlFor='scoring-include-welcome'
            className='font-normal leading-snug'
          >
            Incluir e-mails de boas-vindas
          </Label>
        </div>
      ) : null}
      <Muted>
        Pontua os leads ligados à pessoa ou ao e-mail do assinante, uma vez por{' '}
        {field === 'newsletter_subscribed'
          ? 'newsletter'
          : includeWelcome
            ? 'edição ou e-mail de boas-vindas'
            : 'edição'}
        .
      </Muted>
    </>
  )
}

function NewScoringRuleDialog({
  workspaceId,
  onCreated,
}: {
  workspaceId: string
  onCreated: () => void
}) {
  const [open, setOpen] = useState(false)
  const [field, setField] = useState<string>('source')
  const [operator, setOperator] = useState<string>('equals')
  const [value, setValue] = useState('')
  const [points, setPoints] = useState('10')
  const [includeWelcome, setIncludeWelcome] = useState(true)
  const [saving, setSaving] = useState(false)
  const eventRule = isEventField(field)
  const needsValue =
    !eventRule && operator !== 'is_empty' && operator !== 'is_not_empty'

  async function handleCreate() {
    setSaving(true)
    const result = await createCrmResource(workspaceId, 'lead-scoring-rules', {
      field,
      operator: eventRule ? 'contains' : operator,
      value:
        eventRule && field !== 'newsletter_clicked'
          ? undefined
          : value || undefined,
      points: Number(points) || 0,
      active: true,
      ...(countsWelcome(field) ? { includeWelcome } : {}),
    })
    setSaving(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível criar a regra.')
      return
    }
    notify.success('Regra de pontuação criada')
    setOpen(false)
    onCreated()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size='sm' variant='outline'>
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} size={14} />
            Nova regra
          </Button>
        }
      />
      <DialogContent>
        <FieldGroup>
          <Field>
            <FieldLabel>Campo</FieldLabel>
            <Select value={field} onValueChange={(v) => setField(v ?? field)}>
              <SelectTrigger className='w-full'>
                <SelectValue>
                  {(value: string | null) =>
                    FIELD_LABEL[value ?? ''] ??
                    EVENT_FIELD_LABEL[value ?? ''] ??
                    ''
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {FIELD_OPTIONS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {FIELD_LABEL[f]}
                    </SelectItem>
                  ))}
                </SelectGroup>
                <SelectGroup>
                  {EVENT_FIELD_OPTIONS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {EVENT_FIELD_LABEL[f]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {eventRule ? (
            <EventRuleHint
              field={field}
              value={value}
              onValue={setValue}
              includeWelcome={includeWelcome}
              onIncludeWelcome={setIncludeWelcome}
            />
          ) : null}
          <Field className={eventRule ? 'hidden' : undefined}>
            <FieldLabel>Operador</FieldLabel>
            <Select
              value={operator}
              onValueChange={(v) => setOperator(v ?? operator)}
            >
              <SelectTrigger className='w-full'>
                <SelectValue>
                  {(value: string | null) => OPERATOR_LABEL[value ?? ''] ?? ''}
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {OPERATOR_OPTIONS.map((o) => (
                    <SelectItem key={o} value={o}>
                      {OPERATOR_LABEL[o]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {!eventRule &&
          operator !== 'is_empty' &&
          operator !== 'is_not_empty' ? (
            <Field>
              <FieldLabel>Valor</FieldLabel>
              <Input value={value} onChange={(e) => setValue(e.target.value)} />
            </Field>
          ) : null}
          <Field>
            <FieldLabel>Pontos</FieldLabel>
            <Input
              type='number'
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            />
          </Field>
        </FieldGroup>
        <div className='mt-4 flex justify-end gap-2'>
          <DialogClose render={<Button variant='ghost'>Cancelar</Button>} />
          <Button
            onClick={handleCreate}
            disabled={saving || (needsValue && !value.trim())}
            title={
              needsValue && !value.trim()
                ? 'Informe o valor que será comparado.'
                : undefined
            }
          >
            {saving ? 'Criando...' : 'Criar regra'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function NewRoutingRuleDialog({
  workspaceId,
  onCreated,
}: {
  workspaceId: string
  onCreated: () => void
}) {
  const [open, setOpen] = useState(false)
  const [field, setField] = useState<string>('source')
  const [operator, setOperator] = useState<string>('equals')
  const [value, setValue] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [saving, setSaving] = useState(false)
  const needsValue = operator !== 'is_empty' && operator !== 'is_not_empty'
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const users = lookups.options.users ?? []

  async function handleCreate() {
    if (!ownerId) return
    setSaving(true)
    const result = await createCrmResource(workspaceId, 'lead-routing-rules', {
      field,
      operator,
      value: value || undefined,
      ownerId,
      active: true,
    })
    setSaving(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível criar a regra.')
      return
    }
    notify.success('Regra de roteamento criada')
    setOpen(false)
    onCreated()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size='sm' variant='outline'>
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} size={14} />
            Nova regra
          </Button>
        }
      />
      <DialogContent>
        <FieldGroup>
          <Field>
            <FieldLabel>Campo</FieldLabel>
            <Select value={field} onValueChange={(v) => setField(v ?? field)}>
              <SelectTrigger className='w-full'>
                <SelectValue>
                  {(value: string | null) =>
                    FIELD_LABEL[value ?? ''] ??
                    EVENT_FIELD_LABEL[value ?? ''] ??
                    ''
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {FIELD_OPTIONS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {FIELD_LABEL[f]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Operador</FieldLabel>
            <Select
              value={operator}
              onValueChange={(v) => setOperator(v ?? operator)}
            >
              <SelectTrigger className='w-full'>
                <SelectValue>
                  {(value: string | null) => OPERATOR_LABEL[value ?? ''] ?? ''}
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {OPERATOR_OPTIONS.map((o) => (
                    <SelectItem key={o} value={o}>
                      {OPERATOR_LABEL[o]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {operator !== 'is_empty' && operator !== 'is_not_empty' ? (
            <Field>
              <FieldLabel>Valor</FieldLabel>
              <Input value={value} onChange={(e) => setValue(e.target.value)} />
            </Field>
          ) : null}
          <Field>
            <FieldLabel>Responsável</FieldLabel>
            <Select value={ownerId} onValueChange={(v) => setOwnerId(v ?? '')}>
              <SelectTrigger className='w-full'>
                <SelectValue placeholder='Selecione' />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {users.map((u) => (
                    <SelectItem key={u.value} value={u.value}>
                      {u.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </FieldGroup>
        <div className='mt-4 flex justify-end gap-2'>
          <DialogClose render={<Button variant='ghost'>Cancelar</Button>} />
          <Button
            onClick={handleCreate}
            disabled={saving || !ownerId || (needsValue && !value.trim())}
            title={
              !ownerId
                ? 'Escolha quem vai atender os leads desta regra.'
                : needsValue && !value.trim()
                  ? 'Informe o valor que será comparado.'
                  : undefined
            }
          >
            {saving ? 'Criando...' : 'Criar regra'}
          </Button>
        </div>
        {ownerId ? null : (
          <p className='mt-2 text-right text-muted-foreground text-xs'>
            Escolha um responsável para poder criar a regra.
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function CrmLeadRulesSection({ workspaceId }: { workspaceId: string }) {
  const {
    items: scoringRules,
    isLoading: loadingScoring,
    refetch: refetchScoring,
  } = useCrmResourceList<CrmLeadScoringRuleDTO>(
    workspaceId,
    'lead-scoring-rules',
  )
  const {
    items: routingRules,
    isLoading: loadingRouting,
    refetch: refetchRouting,
  } = useCrmResourceList<CrmLeadRoutingRuleDTO>(
    workspaceId,
    'lead-routing-rules',
  )
  const scoringPager = useTablePagination(scoringRules, 'lead-scoring-rules')
  const routingPager = useTablePagination(routingRules, 'lead-routing-rules')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const usersById = new Map(
    lookups.options.users.map((u) => [u.value, u.label]),
  )
  const canDelete = useCan('leads', 'DELETE')

  async function handleDeleteScoring(id: string) {
    const result = await deleteCrmResource(
      workspaceId,
      'lead-scoring-rules',
      id,
    )
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível excluir a regra.')
      return
    }
    refetchScoring()
  }

  async function handleDeleteRouting(id: string) {
    const result = await deleteCrmResource(
      workspaceId,
      'lead-routing-rules',
      id,
    )
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível excluir a regra.')
      return
    }
    refetchRouting()
  }

  return (
    <div className='space-y-6'>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <div className='space-y-1'>
            <CardTitle>Pontuação de leads</CardTitle>
            <CardDescription>
              A pontuação mostra quais leads estão mais quentes. Cada regra soma
              (ou tira) pontos quando o lead bate com a condição. Exemplo:
              “Origem é igual a Indicação” soma 20 pontos.
            </CardDescription>
          </div>
          <NewScoringRuleDialog
            workspaceId={workspaceId}
            onCreated={refetchScoring}
          />
        </CardHeader>
        <CardContent>
          {loadingScoring ? (
            <Muted>Carregando...</Muted>
          ) : scoringRules.length === 0 ? (
            <Muted>Nenhuma regra de pontuação ainda.</Muted>
          ) : (
            <div className='flex flex-col gap-2'>
              <div className='max-h-[26rem] overflow-auto rounded-lg border border-border'>
                <Table containerClassName='overflow-x-visible'>
                  <TableHeader className='sticky top-0 z-10 bg-card/85 backdrop-blur-md'>
                    <TableRow>
                      <TableHead>Condição</TableHead>
                      <TableHead>Pontos</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className='text-right'>Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {scoringPager.pageRows.map((rule) => (
                      <TableRow key={rule.id}>
                        <TableCell>
                          <ConditionSummary
                            field={rule.field}
                            operator={rule.operator}
                            value={rule.value}
                            includeWelcome={rule.includeWelcome}
                          />
                        </TableCell>
                        <TableCell>{rule.points}</TableCell>
                        <TableCell>
                          <Badge
                            variant={rule.active ? 'default' : 'secondary'}
                          >
                            {rule.active ? 'Ativa' : 'Inativa'}
                          </Badge>
                        </TableCell>
                        <TableCell className='text-right'>
                          {canDelete ? (
                            <ConfirmAction
                              trigger={
                                <Button
                                  variant='ghost'
                                  size='icon-sm'
                                  aria-label='Excluir regra'
                                >
                                  <SteelIcon
                                    icon={Delete02Icon}
                                    strokeWidth={2}
                                  />
                                </Button>
                              }
                              title='Excluir esta regra?'
                              description='A pontuação deixa de ser aplicada a novos leads. Pontos já somados continuam como estão. Não é possível desfazer.'
                              onConfirm={() => handleDeleteScoring(rule.id)}
                            />
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <PagedTableFooter pagination={scoringPager} />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <div className='space-y-1'>
            <CardTitle>Roteamento de leads</CardTitle>
            <CardDescription>
              Define quem atende cada lead novo. Os leads que baterem com uma
              regra vão automaticamente para o responsável escolhido. Exemplo:
              “Origem é igual a Site” vai para a Ana.
            </CardDescription>
          </div>
          <NewRoutingRuleDialog
            workspaceId={workspaceId}
            onCreated={refetchRouting}
          />
        </CardHeader>
        <CardContent>
          {loadingRouting ? (
            <Muted>Carregando...</Muted>
          ) : routingRules.length === 0 ? (
            <Muted>Nenhuma regra de roteamento ainda.</Muted>
          ) : (
            <div className='flex flex-col gap-2'>
              <div className='max-h-[26rem] overflow-auto rounded-lg border border-border'>
                <Table containerClassName='overflow-x-visible'>
                  <TableHeader className='sticky top-0 z-10 bg-card/85 backdrop-blur-md'>
                    <TableRow>
                      <TableHead>Condição</TableHead>
                      <TableHead>Responsável</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className='text-right'>Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {routingPager.pageRows.map((rule) => (
                      <TableRow key={rule.id}>
                        <TableCell>
                          <ConditionSummary
                            field={rule.field}
                            operator={rule.operator}
                            value={rule.value}
                          />
                        </TableCell>
                        <TableCell>
                          {usersById.get(rule.ownerId) ?? rule.ownerId}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={rule.active ? 'default' : 'secondary'}
                          >
                            {rule.active ? 'Ativa' : 'Inativa'}
                          </Badge>
                        </TableCell>
                        <TableCell className='text-right'>
                          {canDelete ? (
                            <ConfirmAction
                              trigger={
                                <Button
                                  variant='ghost'
                                  size='icon-sm'
                                  aria-label='Excluir regra'
                                >
                                  <SteelIcon
                                    icon={Delete02Icon}
                                    strokeWidth={2}
                                  />
                                </Button>
                              }
                              title='Excluir esta regra?'
                              description='Novos leads deixam de ser atribuídos por esta regra. Não é possível desfazer.'
                              onConfirm={() => handleDeleteRouting(rule.id)}
                            />
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <PagedTableFooter pagination={routingPager} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
