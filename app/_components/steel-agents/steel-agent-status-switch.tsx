'use client'

import Link from 'next/link'
import { Switch } from '@/components/ui/switch'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { useUpdateSteelAgent } from '@/src/hooks/use-steel-agents'
import { useSteelGovernance } from '@/src/hooks/use-steel-governance'
import type { SteelAgentDTO } from '@/types/steel-agent'

/**
 * Active / Paused control next to the agent name. A paused agent shows a
 * "Pausado" badge that is also a button to resume it. `canEdit` follows the
 * server rule of `PATCH` (`agent.canEdit`); only managers can read the
 * emergency switch, so only they see its warning.
 */
export function SteelAgentStatusSwitch({
  workspaceId,
  slug,
  agent,
  canEdit,
  canManage,
}: {
  workspaceId: string
  slug: string
  agent: Pick<SteelAgentDTO, 'id' | 'enabled'>
  canEdit: boolean
  canManage: boolean
}) {
  const update = useUpdateSteelAgent(workspaceId, agent.id)
  const governance = useSteelGovernance(workspaceId, 7, canManage)
  const emergency = governance.data?.killSwitch.active ?? false
  const disabled = !canEdit || update.isPending

  async function change(enabled: boolean) {
    try {
      await update.mutateAsync({ enabled })
      notify.success(enabled ? 'Agente ativado.' : 'Agente pausado.')
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <div className='flex flex-col gap-1'>
      <div className='flex items-center gap-2'>
        <Switch
          size='sm'
          checked={agent.enabled}
          disabled={disabled}
          onCheckedChange={change}
          aria-label={agent.enabled ? 'Pausar agente' : 'Ativar agente'}
        />
        {agent.enabled ? (
          <span className='text-muted-foreground text-xs'>Ativo</span>
        ) : (
          <button
            type='button'
            disabled={disabled}
            onClick={() => change(true)}
            className={cn(
              'inline-flex h-5 items-center rounded-4xl border px-2 font-medium text-xs outline-none transition-colors',
              'focus-visible:ring-[3px] focus-visible:ring-ring/50',
              'enabled:hover:bg-muted disabled:cursor-not-allowed disabled:opacity-70',
            )}
          >
            Pausado
          </button>
        )}
      </div>
      {emergency ? (
        <p role='status' className='text-destructive text-xs'>
          Pausa de emergência ativa: nenhum agente roda, mesmo ativo. Para
          voltar, retome em{' '}
          <Link
            href={`/${slug}/ai/agentes/governance`}
            className='underline underline-offset-2'
          >
            Governança
          </Link>
          .
        </p>
      ) : null}
    </div>
  )
}
