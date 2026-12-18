'use client'

import {
  BrainIcon,
  PlusSignIcon,
  Search01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useEffect, useState } from 'react'
import { SteelAiNotice } from '@/app/_components/steel-ai/steel-ai-notice'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { useAiMemories, useCreateAiMemory } from '@/src/hooks/use-ai-memory'
import { MEMORY_MAX_CHARS } from '@/src/lib/ai/context/memory-guard'
import type { AiMemoryScopeDTO } from '@/types/ai-memory'
import {
  ALWAYS_USE_FULL_HINT,
  ALWAYS_USE_HINT,
  ALWAYS_USE_LIMIT,
  SteelAgentMemoryList,
} from './steel-agent-memory-list'

function NewMemory({
  workspaceId,
  agentId,
  canManageWorkspace,
  alwaysUseFull,
  onDone,
}: {
  workspaceId: string
  agentId: string
  canManageWorkspace: boolean
  alwaysUseFull: boolean
  onDone: () => void
}) {
  const create = useCreateAiMemory(workspaceId, agentId)
  const [content, setContent] = useState('')
  const [scope, setScope] = useState<AiMemoryScopeDTO>('PERSONAL')
  const [alwaysUse, setAlwaysUse] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function add() {
    const text = content.trim()
    if (!text || create.isPending) return
    setError(null)
    try {
      await create.mutateAsync({
        scope,
        content: text,
        ...(alwaysUse ? { alwaysUse } : {}),
      })
      onDone()
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Não foi possível salvar.'
      setError(message)
      notify.error(message)
    }
  }

  return (
    <form
      className='space-y-2 rounded-xl border border-border/80 bg-card p-3'
      onSubmit={(event) => {
        event.preventDefault()
        add()
      }}
    >
      <Textarea
        aria-label='Nova memória'
        value={content}
        rows={3}
        autoFocus
        maxLength={MEMORY_MAX_CHARS}
        placeholder='Ex.: O suporte atende das 8h às 18h, de segunda a sexta.'
        onChange={(event) => setContent(event.target.value)}
      />
      {canManageWorkspace ? (
        <label className='flex items-center gap-2 text-sm'>
          <span className='text-muted-foreground'>Vale para</span>
          <select
            value={scope}
            onChange={(event) =>
              setScope(event.target.value as AiMemoryScopeDTO)
            }
            className='h-8 rounded-md border bg-background px-2 text-sm'
          >
            <option value='PERSONAL'>Só para mim</option>
            <option value='WORKSPACE'>Todo o workspace</option>
          </select>
        </label>
      ) : null}
      <div className='flex items-start gap-3'>
        <Switch
          aria-labelledby='new-memory-always-use-label'
          checked={alwaysUse}
          disabled={alwaysUseFull && !alwaysUse}
          onCheckedChange={setAlwaysUse}
        />
        <div className='space-y-0.5 text-sm'>
          <span id='new-memory-always-use-label' className='font-medium'>
            Sempre usada
          </span>
          <p className='text-muted-foreground text-xs'>
            {alwaysUseFull ? ALWAYS_USE_FULL_HINT : ALWAYS_USE_HINT}
          </p>
        </div>
      </div>
      {error ? (
        <p role='alert' className='text-destructive text-xs'>
          {error}
        </p>
      ) : null}
      <div className='flex justify-end gap-2'>
        <Button type='button' variant='ghost' size='sm' onClick={onDone}>
          Cancelar
        </Button>
        <Button
          type='submit'
          size='sm'
          disabled={create.isPending || !content.trim()}
        >
          Salvar
        </Button>
      </div>
    </form>
  )
}

/**
 * "Memórias" screen of the agent panel: search, "+ Memória nova" and the
 * list, all through the memory API filtered by this agent. The back arrow
 * lives in the panel header.
 */
export function SteelAgentMemories({
  workspaceId,
  agentId,
}: {
  workspaceId: string
  agentId: string
}) {
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  // Debounced so typing does not fire a request per key.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 250)
    return () => clearTimeout(timer)
  }, [query])
  const memories = useAiMemories(workspaceId, search, agentId)
  const data = memories.data
  const enabled = data?.memoryEnabled ?? true
  const all = data ? [...data.workspace, ...data.personal] : []
  const alwaysUseCount = all.filter((memory) => memory.alwaysUse).length
  const alwaysUseFull = alwaysUseCount >= ALWAYS_USE_LIMIT
  const searching = search.trim().length > 0

  return (
    <div className='space-y-4'>
      <InputGroup>
        <InputGroupAddon>
          <SteelIcon icon={Search01Icon} strokeWidth={2} />
        </InputGroupAddon>
        <InputGroupInput
          type='search'
          aria-label='Buscar memórias'
          placeholder='Buscar memórias'
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </InputGroup>

      {data && !enabled ? (
        <SteelAiNotice tone='info' icon={BrainIcon}>
          A memória está desligada neste workspace: o agente não salva nem usa
          estes fatos. Você ainda pode revisar e apagar o que já foi guardado.
        </SteelAiNotice>
      ) : null}

      {enabled && data ? (
        adding ? (
          <NewMemory
            workspaceId={workspaceId}
            agentId={agentId}
            canManageWorkspace={data.canManageWorkspace}
            alwaysUseFull={alwaysUseFull}
            onDone={() => setAdding(false)}
          />
        ) : (
          <Button
            type='button'
            variant='outline'
            className='w-full justify-start'
            onClick={() => setAdding(true)}
          >
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            Memória nova
          </Button>
        )
      ) : null}

      {memories.isLoading ? (
        <div className='space-y-2' aria-hidden>
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className='h-10 rounded-xl' />
          ))}
        </div>
      ) : memories.isError || !data ? (
        <p className='text-destructive text-sm'>
          Não foi possível carregar as memórias.
        </p>
      ) : (
        <>
        <p className='px-1 text-muted-foreground text-xs'>
          {alwaysUseCount} de {ALWAYS_USE_LIMIT} sempre usadas
        </p>
        <SteelAgentMemoryList
          workspaceId={workspaceId}
          emptyText={
            searching ? 'Nada encontrado.' : 'Nenhuma memória ainda.'
          }
          groups={[
            {
              id: 'always',
              title: 'Sempre usadas',
              limit: ALWAYS_USE_LIMIT,
              items: all.filter((memory) => memory.alwaysUse),
            },
            {
              id: 'relevant',
              title: 'Usadas quando relevantes',
              items: all.filter((memory) => !memory.alwaysUse),
            },
          ]}
        />
        </>
      )}
    </div>
  )
}
