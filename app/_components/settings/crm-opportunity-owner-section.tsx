'use client'

import { useEffect, useState } from 'react'
import { useIsPrivileged } from '@/app/_components/workspace/workspace-permissions'
import { Muted } from '@/components/typography/text/muted'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { notify } from '@/lib/notify'
import { useCrmMembers } from '@/src/hooks/use-crm-members'
import {
  useCrmSettings,
  useUpdateCrmSettings,
} from '@/src/hooks/use-crm-settings'
import {
  CRM_OWNER_STRATEGIES,
  type CrmOwnerStrategy,
} from '@/src/schemas/crm-settings.schema'

const STRATEGY_TEXT: Record<
  CrmOwnerStrategy,
  { label: string; description: string }
> = {
  PORTFOLIO: {
    label: 'Carteira de clientes',
    description:
      'A oportunidade vai para o responsável pela conta da empresa (ou da empresa do contato).',
  },
  PRODUCT: {
    label: 'Produto',
    description:
      'A oportunidade vai para o responsável pelo primeiro produto que tiver um.',
  },
  ROUND_ROBIN: {
    label: 'Rodízio',
    description:
      'A oportunidade vai para quem recebeu a última há mais tempo, entre os membros escolhidos abaixo.',
  },
}

function sameList(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((value, i) => value === b[i])
}

/**
 * Atribuição automática do responsável de oportunidades novas: as regras
 * ativas valem na ordem da lista e a primeira que achar um responsável vence.
 * Sem nenhuma ativa, a atribuição é só manual. OWNER/ADMIN editam; os demais
 * membros só visualizam.
 */
export function CrmOpportunityOwnerSection({
  workspaceId,
}: {
  workspaceId: string
}) {
  const isPrivileged = useIsPrivileged()
  const { data: settings, isLoading } = useCrmSettings(workspaceId)
  const { data: members } = useCrmMembers(workspaceId)
  const update = useUpdateCrmSettings(workspaceId)

  const [order, setOrder] = useState<CrmOwnerStrategy[]>([])
  const [pool, setPool] = useState<string[]>([])

  useEffect(() => {
    if (!settings) return
    setOrder(settings.opportunityOwnerStrategy)
    setPool(settings.opportunityOwnerPool)
  }, [settings])

  const inactive = CRM_OWNER_STRATEGIES.filter((s) => !order.includes(s))
  const rows = [...order, ...inactive]
  const rotationOn = order.includes('ROUND_ROBIN')
  const dirty =
    !!settings &&
    (!sameList(order, settings.opportunityOwnerStrategy) ||
      !sameList([...pool].sort(), [...settings.opportunityOwnerPool].sort()))
  const poolMissing = rotationOn && pool.length === 0

  function toggle(strategy: CrmOwnerStrategy, enabled: boolean) {
    setOrder((current) =>
      enabled
        ? [...current, strategy]
        : current.filter((item) => item !== strategy),
    )
  }

  function move(strategy: CrmOwnerStrategy, delta: -1 | 1) {
    setOrder((current) => {
      const from = current.indexOf(strategy)
      const to = from + delta
      if (from < 0 || to < 0 || to >= current.length) return current
      const next = [...current]
      next.splice(from, 1)
      next.splice(to, 0, strategy)
      return next
    })
  }

  function togglePool(userId: string, checked: boolean) {
    setPool((current) =>
      checked
        ? [...current, userId]
        : current.filter((value) => value !== userId),
    )
  }

  async function handleSave() {
    if (poolMissing) {
      notify.error('Escolha ao menos um membro para o rodízio.')
      return
    }
    try {
      await update.mutateAsync({
        opportunityOwnerStrategy: order,
        opportunityOwnerPool: pool,
      })
      notify.success('Configurações salvas')
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Responsável das oportunidades</CardTitle>
      </CardHeader>
      <CardContent className='flex flex-col gap-4'>
        {isLoading || !settings ? (
          <Muted>Carregando...</Muted>
        ) : (
          <>
            <Muted>
              Vale só para oportunidades criadas sem responsável. As regras
              ativas são tentadas de cima para baixo e a primeira que achar
              alguém vence. Sem nenhuma ativa, a atribuição é manual, e o
              responsável pode ser trocado a qualquer momento.
            </Muted>

            <FieldGroup>
              <ol className='flex flex-col gap-3'>
                {rows.map((strategy) => {
                  const enabled = order.includes(strategy)
                  const position = order.indexOf(strategy)
                  const text = STRATEGY_TEXT[strategy]
                  return (
                    <li key={strategy}>
                      <Field orientation='horizontal'>
                        <Switch
                          id={`crm-owner-${strategy}`}
                          checked={enabled}
                          onCheckedChange={(checked) =>
                            toggle(strategy, checked === true)
                          }
                          disabled={!isPrivileged}
                        />
                        <div className='flex flex-1 flex-col gap-1'>
                          <FieldLabel htmlFor={`crm-owner-${strategy}`}>
                            {enabled ? `${position + 1}. ` : ''}
                            {text.label}
                          </FieldLabel>
                          <FieldDescription>
                            {text.description}
                          </FieldDescription>
                        </div>
                        {enabled && isPrivileged ? (
                          <div className='flex gap-1'>
                            <Button
                              type='button'
                              variant='outline'
                              size='sm'
                              aria-label={`Subir ${text.label}`}
                              disabled={position === 0}
                              onClick={() => move(strategy, -1)}
                            >
                              Subir
                            </Button>
                            <Button
                              type='button'
                              variant='outline'
                              size='sm'
                              aria-label={`Descer ${text.label}`}
                              disabled={position === order.length - 1}
                              onClick={() => move(strategy, 1)}
                            >
                              Descer
                            </Button>
                          </div>
                        ) : null}
                      </Field>
                    </li>
                  )
                })}
              </ol>

              {rotationOn ? (
                <Field>
                  <FieldLabel>Membros do rodízio</FieldLabel>
                  <div className='flex flex-col gap-2'>
                    {(members ?? []).map((member) => (
                      <div key={member.id} className='flex items-center gap-2'>
                        <Checkbox
                          aria-label={member.name}
                          checked={pool.includes(member.id)}
                          onCheckedChange={(checked) =>
                            togglePool(member.id, checked === true)
                          }
                          disabled={!isPrivileged}
                        />
                        <span className='text-sm'>{member.name}</span>
                      </div>
                    ))}
                  </div>
                  <FieldDescription>
                    Membros que saírem do workspace são pulados sozinhos.
                  </FieldDescription>
                </Field>
              ) : null}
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
