'use client'

import { useEffect, useState } from 'react'
import { STAGE_LABELS } from '@/app/_components/crm/crm-lead-stage'
import { useIsPrivileged } from '@/app/_components/workspace/workspace-permissions'
import { Muted } from '@/components/typography/text/muted'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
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
  useCrmSettings,
  useUpdateCrmSettings,
} from '@/src/hooks/use-crm-settings'
import {
  CRM_LEAD_AUTOMATION_EVENTS,
  CRM_LEAD_STAGES,
  type CrmLeadStageValue,
} from '@/src/lib/crm-funnel'
import {
  CRM_CUSTOMER_INACTIVE_DAYS_MAX,
  CRM_CUSTOMER_INACTIVE_DAYS_MIN,
  CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MAX,
  CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MIN,
  CRM_LEAD_OPEN_STAGES,
  CRM_PROPOSAL_VALIDITY_DAYS_MAX,
  CRM_PROPOSAL_VALIDITY_DAYS_MIN,
  CRM_RENEWAL_LEAD_DAYS_MAX,
  CRM_RENEWAL_LEAD_DAYS_MIN,
  CRM_WORKFLOW_RUN_RETENTION_DAYS_MAX,
  CRM_WORKFLOW_RUN_RETENTION_DAYS_MIN,
  type CrmLeadOpenStage,
} from '@/src/schemas/crm-settings.schema'

const AUTOMATION_EVENT_LABELS: Record<
  (typeof CRM_LEAD_AUTOMATION_EVENTS)[number],
  string
> = {
  LEARN_MORE_CLICK: 'Clique em "Saiba mais" (lead qualificado)',
  COMMERCIAL_INTEREST: 'Interesse comercial (cria uma oportunidade)',
  SERVICE_STARTED: 'Atendimento iniciado',
  DEMO_SCHEDULED: 'Demonstração agendada',
  DEMO_DONE: 'Demonstração realizada',
  PROPOSAL_SENT: 'Proposta enviada',
  PROPOSAL_AWAITING_APPROVAL: 'Proposta aguardando aprovação',
  SALE_CONFIRMED: 'Venda confirmada',
  SALE_LOST: 'Recusa ou encerramento',
}

/**
 * Regras do funil e das propostas: valores iniciais sensatos que OWNER/ADMIN
 * podem customizar por workspace. Os demais membros só visualizam.
 */
export function CrmPipelineSettingsSection({
  workspaceId,
}: {
  workspaceId: string
}) {
  const isPrivileged = useIsPrivileged()
  const { data: settings, isLoading } = useCrmSettings(workspaceId)
  const update = useUpdateCrmSettings(workspaceId)

  const [reopenStage, setReopenStage] = useState<CrmLeadOpenStage>('RECEIVED')
  const [validityDays, setValidityDays] = useState('15')
  const [notifyExpiry, setNotifyExpiry] = useState(true)
  const [inactiveDays, setInactiveDays] = useState('90')
  const [automationEnabled, setAutomationEnabled] = useState(true)
  const [maxStage, setMaxStage] = useState<CrmLeadStageValue>('NEGOTIATION')
  const [disabledEvents, setDisabledEvents] = useState<string[]>([])
  const [maxPerDay, setMaxPerDay] = useState('5')
  const [runRetentionDays, setRunRetentionDays] = useState('90')
  const [notifyOwner, setNotifyOwner] = useState(true)
  const [renewalLeadDays, setRenewalLeadDays] = useState('60')
  const [renewalAutoCreate, setRenewalAutoCreate] = useState(true)
  const [reportsForAll, setReportsForAll] = useState(false)

  useEffect(() => {
    if (!settings) return
    setReopenStage(settings.leadReopenStage)
    setValidityDays(String(settings.proposalValidityDays))
    setNotifyExpiry(settings.notifyProposalExpiry)
    setInactiveDays(String(settings.customerInactiveAfterDays))
    setAutomationEnabled(settings.funnelAutomationEnabled)
    setMaxStage(settings.funnelAutomationMaxStage)
    setDisabledEvents(settings.funnelAutomationDisabledEvents)
    setMaxPerDay(String(settings.funnelAutomationMaxPerLeadPerDay))
    setRunRetentionDays(String(settings.workflowRunRetentionDays))
    setNotifyOwner(settings.funnelNotifyOwner)
    setRenewalLeadDays(String(settings.renewalLeadDays))
    setRenewalAutoCreate(settings.renewalAutoCreateOpportunity)
    setReportsForAll(settings.reportsMemberVisibility === 'ALL')
  }, [settings])

  const perDay = Number(maxPerDay)
  const perDayValid =
    Number.isInteger(perDay) &&
    perDay >= CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MIN &&
    perDay <= CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MAX

  const retention = Number(runRetentionDays)
  const retentionValid =
    Number.isInteger(retention) &&
    retention >= CRM_WORKFLOW_RUN_RETENTION_DAYS_MIN &&
    retention <= CRM_WORKFLOW_RUN_RETENTION_DAYS_MAX

  const days = Number(validityDays)
  const daysValid =
    Number.isInteger(days) &&
    days >= CRM_PROPOSAL_VALIDITY_DAYS_MIN &&
    days <= CRM_PROPOSAL_VALIDITY_DAYS_MAX
  const inactive = Number(inactiveDays)
  const inactiveValid =
    Number.isInteger(inactive) &&
    inactive >= CRM_CUSTOMER_INACTIVE_DAYS_MIN &&
    inactive <= CRM_CUSTOMER_INACTIVE_DAYS_MAX
  const renewalLead = Number(renewalLeadDays)
  const renewalLeadValid =
    Number.isInteger(renewalLead) &&
    renewalLead >= CRM_RENEWAL_LEAD_DAYS_MIN &&
    renewalLead <= CRM_RENEWAL_LEAD_DAYS_MAX
  const dirty =
    !!settings &&
    (reopenStage !== settings.leadReopenStage ||
      days !== settings.proposalValidityDays ||
      inactive !== settings.customerInactiveAfterDays ||
      renewalLead !== settings.renewalLeadDays ||
      renewalAutoCreate !== settings.renewalAutoCreateOpportunity ||
      reportsForAll !== (settings.reportsMemberVisibility === 'ALL') ||
      notifyExpiry !== settings.notifyProposalExpiry ||
      automationEnabled !== settings.funnelAutomationEnabled ||
      maxStage !== settings.funnelAutomationMaxStage ||
      perDay !== settings.funnelAutomationMaxPerLeadPerDay ||
      retention !== settings.workflowRunRetentionDays ||
      notifyOwner !== settings.funnelNotifyOwner ||
      [...disabledEvents].sort().join() !==
        [...settings.funnelAutomationDisabledEvents].sort().join())

  async function handleSave() {
    if (!daysValid) {
      notify.error(
        `Informe uma validade entre ${CRM_PROPOSAL_VALIDITY_DAYS_MIN} e ${CRM_PROPOSAL_VALIDITY_DAYS_MAX} dias.`,
      )
      return
    }
    if (!inactiveValid) {
      notify.error(
        `Informe entre ${CRM_CUSTOMER_INACTIVE_DAYS_MIN} e ${CRM_CUSTOMER_INACTIVE_DAYS_MAX} dias para a inatividade do cliente.`,
      )
      return
    }
    if (!retentionValid) {
      notify.error(
        `Informe de ${CRM_WORKFLOW_RUN_RETENTION_DAYS_MIN} a ${CRM_WORKFLOW_RUN_RETENTION_DAYS_MAX} dias para guardar o histórico das automações.`,
      )
      return
    }
    if (!perDayValid) {
      notify.error(
        `Informe de ${CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MIN} a ${CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MAX} movimentos automáticos por dia.`,
      )
      return
    }
    if (!renewalLeadValid) {
      notify.error(
        `Informe entre ${CRM_RENEWAL_LEAD_DAYS_MIN} e ${CRM_RENEWAL_LEAD_DAYS_MAX} dias de antecedência para a renovação.`,
      )
      return
    }
    try {
      await update.mutateAsync({
        leadReopenStage: reopenStage,
        proposalValidityDays: days,
        notifyProposalExpiry: notifyExpiry,
        customerInactiveAfterDays: inactive,
        funnelAutomationEnabled: automationEnabled,
        funnelAutomationMaxStage: maxStage,
        funnelAutomationDisabledEvents:
          disabledEvents as (typeof CRM_LEAD_AUTOMATION_EVENTS)[number][],
        funnelAutomationMaxPerLeadPerDay: perDay,
        funnelNotifyOwner: notifyOwner,
        renewalLeadDays: renewalLead,
        renewalAutoCreateOpportunity: renewalAutoCreate,
        workflowRunRetentionDays: retention,
        reportsMemberVisibility: reportsForAll ? 'ALL' : 'OWN',
      })
      notify.success('Configurações salvas')
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Funil e propostas</CardTitle>
      </CardHeader>
      <CardContent className='flex flex-col gap-4'>
        {isLoading || !settings ? (
          <Muted>Carregando...</Muted>
        ) : (
          <>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor='crm-reopen-stage'>
                  Etapa ao reabrir um lead perdido
                </FieldLabel>
                <Select
                  value={reopenStage}
                  onValueChange={(v) =>
                    setReopenStage((v as CrmLeadOpenStage) ?? reopenStage)
                  }
                  disabled={!isPrivileged}
                >
                  <SelectTrigger id='crm-reopen-stage' className='w-full'>
                    <SelectValue>{STAGE_LABELS[reopenStage]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {CRM_LEAD_OPEN_STAGES.map((stage) => (
                        <SelectItem key={stage} value={stage}>
                          {STAGE_LABELS[stage]}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldDescription>
                  Se o lead ainda não tiver os registros que sustentam essa
                  etapa, volta para a etapa mais avançada que eles permitem.
                </FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor='crm-proposal-validity'>
                  Validade padrão das propostas (dias)
                </FieldLabel>
                <Input
                  id='crm-proposal-validity'
                  type='number'
                  min={CRM_PROPOSAL_VALIDITY_DAYS_MIN}
                  max={CRM_PROPOSAL_VALIDITY_DAYS_MAX}
                  value={validityDays}
                  onChange={(e) => setValidityDays(e.target.value)}
                  disabled={!isPrivileged}
                  aria-invalid={!daysValid}
                  className='max-w-40'
                />
                <FieldDescription>
                  Aplicada às propostas novas; cada proposta pode ter a própria
                  data no editor. Propostas antigas sem validade não expiram.
                </FieldDescription>
              </Field>

              <Field orientation='horizontal'>
                <Switch
                  id='crm-proposal-expiry-notify'
                  checked={notifyExpiry}
                  onCheckedChange={(checked) =>
                    setNotifyExpiry(checked === true)
                  }
                  disabled={!isPrivileged}
                />
                <FieldLabel htmlFor='crm-proposal-expiry-notify'>
                  Avisar o responsável por e-mail quando a proposta expirar
                </FieldLabel>
              </Field>

              <Field>
                <FieldLabel htmlFor='crm-customer-inactive-days'>
                  Cliente sem atividade vira inativo após (dias)
                </FieldLabel>
                <Input
                  id='crm-customer-inactive-days'
                  type='number'
                  min={CRM_CUSTOMER_INACTIVE_DAYS_MIN}
                  max={CRM_CUSTOMER_INACTIVE_DAYS_MAX}
                  value={inactiveDays}
                  onChange={(e) => setInactiveDays(e.target.value)}
                  disabled={!isPrivileged}
                  aria-invalid={!inactiveValid}
                  className='max-w-40'
                />
                <FieldDescription>
                  Um cliente sem contrato ativo e sem nenhuma movimentação nesse
                  prazo passa a inativo. Um contrato ativo ou um novo negócio
                  ganho o reativa.
                </FieldDescription>
              </Field>
              <Field orientation='horizontal'>
                <Switch
                  id='crm-funnel-automation'
                  checked={automationEnabled}
                  onCheckedChange={(checked) =>
                    setAutomationEnabled(checked === true)
                  }
                  disabled={!isPrivileged}
                />
                <FieldLabel htmlFor='crm-funnel-automation'>
                  Funil automático: mover o lead de etapa pelos eventos
                </FieldLabel>
              </Field>

              {automationEnabled ? (
                <>
                  <Field>
                    <FieldLabel htmlFor='crm-funnel-max-stage'>
                      Etapa mais avançada que a automação alcança
                    </FieldLabel>
                    <Select
                      value={maxStage}
                      onValueChange={(v) =>
                        setMaxStage((v as CrmLeadStageValue) ?? maxStage)
                      }
                      disabled={!isPrivileged}
                    >
                      <SelectTrigger
                        id='crm-funnel-max-stage'
                        className='w-full'
                      >
                        <SelectValue>{STAGE_LABELS[maxStage]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {CRM_LEAD_STAGES.map((stage) => (
                            <SelectItem key={stage} value={stage}>
                              {STAGE_LABELS[stage]}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldDescription>
                      Venda realizada e Venda perdida só são movidas pela
                      automação se você subir o limite até elas; do contrário,
                      precisam de confirmação manual.
                    </FieldDescription>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor='crm-funnel-per-day'>
                      Movimentos automáticos por lead em 24 horas
                    </FieldLabel>
                    <Input
                      id='crm-funnel-per-day'
                      type='number'
                      min={CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MIN}
                      max={CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MAX}
                      value={maxPerDay}
                      onChange={(e) => setMaxPerDay(e.target.value)}
                      disabled={!isPrivileged}
                      aria-invalid={!perDayValid}
                      className='max-w-40'
                    />
                  </Field>

                  <Field>
                    <FieldLabel>Eventos que movem o lead</FieldLabel>
                    {CRM_LEAD_AUTOMATION_EVENTS.map((event) => (
                      <Field key={event} orientation='horizontal'>
                        <Switch
                          id={`crm-funnel-event-${event}`}
                          checked={!disabledEvents.includes(event)}
                          onCheckedChange={(checked) =>
                            setDisabledEvents((current) =>
                              checked === true
                                ? current.filter((e) => e !== event)
                                : [...current, event],
                            )
                          }
                          disabled={!isPrivileged}
                        />
                        <FieldLabel htmlFor={`crm-funnel-event-${event}`}>
                          {AUTOMATION_EVENT_LABELS[event]}
                        </FieldLabel>
                      </Field>
                    ))}
                  </Field>

                  <Field orientation='horizontal'>
                    <Switch
                      id='crm-funnel-notify'
                      checked={notifyOwner}
                      onCheckedChange={(checked) =>
                        setNotifyOwner(checked === true)
                      }
                      disabled={!isPrivileged}
                    />
                    <FieldLabel htmlFor='crm-funnel-notify'>
                      Avisar o responsável e os gestores quando a automação
                      mover um lead
                    </FieldLabel>
                  </Field>
                </>
              ) : null}

              <Field>
                <FieldLabel htmlFor='crm-renewal-lead-days'>
                  Abrir a oportunidade de renovação (dias antes do vencimento)
                </FieldLabel>
                <Input
                  id='crm-renewal-lead-days'
                  type='number'
                  min={CRM_RENEWAL_LEAD_DAYS_MIN}
                  max={CRM_RENEWAL_LEAD_DAYS_MAX}
                  value={renewalLeadDays}
                  onChange={(e) => setRenewalLeadDays(e.target.value)}
                  disabled={!isPrivileged}
                  aria-invalid={!renewalLeadValid}
                  className='max-w-40'
                />
                <FieldDescription>
                  O sistema avisa o responsável a 90, 60, 30 e 7 dias do
                  vencimento, independentemente deste prazo.
                </FieldDescription>
              </Field>

              <Field orientation='horizontal'>
                <Switch
                  id='crm-renewal-auto-create'
                  checked={renewalAutoCreate}
                  onCheckedChange={(checked) =>
                    setRenewalAutoCreate(checked === true)
                  }
                  disabled={!isPrivileged}
                />
                <FieldLabel htmlFor='crm-renewal-auto-create'>
                  Criar a oportunidade de renovação automaticamente
                </FieldLabel>
              </Field>
              <Field>
                <FieldLabel htmlFor='crm-workflow-retention'>
                  Dias para guardar o histórico das automações
                </FieldLabel>
                <Input
                  id='crm-workflow-retention'
                  type='number'
                  min={CRM_WORKFLOW_RUN_RETENTION_DAYS_MIN}
                  max={CRM_WORKFLOW_RUN_RETENTION_DAYS_MAX}
                  value={runRetentionDays}
                  onChange={(e) => setRunRetentionDays(e.target.value)}
                  disabled={!isPrivileged}
                  aria-invalid={!retentionValid}
                  className='max-w-40'
                />
                <FieldDescription>
                  As execuções concluídas, com falha ou canceladas mais antigas
                  que isso são apagadas todo dia de madrugada. As que ainda
                  estão em andamento ficam.
                </FieldDescription>
              </Field>
              <Field orientation='horizontal'>
                <Switch
                  id='crm-reports-member-visibility'
                  checked={reportsForAll}
                  onCheckedChange={(checked) =>
                    setReportsForAll(checked === true)
                  }
                  disabled={!isPrivileged}
                />
                <FieldLabel htmlFor='crm-reports-member-visibility'>
                  Membros veem o desempenho comercial de toda a equipe
                </FieldLabel>
              </Field>
              <FieldDescription>
                Desligado, cada membro vê só a própria linha nos relatórios de
                desempenho. Proprietários e administradores sempre veem todos.
              </FieldDescription>
            </FieldGroup>

            {isPrivileged ? (
              <div className='flex justify-end'>
                <Button
                  onClick={handleSave}
                  disabled={!dirty || update.isPending}
                >
                  {update.isPending ? 'Salvando...' : 'Salvar'}
                </Button>
              </div>
            ) : (
              <Muted>
                Somente proprietários e administradores podem alterar estas
                configurações.
              </Muted>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
