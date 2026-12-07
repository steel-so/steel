'use client'

import {
  Add01Icon,
  BulbIcon,
  Copy01Icon,
  Delete02Icon,
  PencilEdit02Icon,
  Search01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  PanelEmpty,
  PanelError,
} from '@/app/_components/crm/social/crm-panel-parts'
import { CRM_SOCIAL_PLATFORM_META } from '@/app/_components/crm/social/social-platform-meta'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  createCrmResource,
  deleteCrmResource,
  updateCrmResource,
  useCrmResourceList,
} from '@/src/hooks/use-crm-resource-list'
import type { CrmHookVaultItemDTO } from '@/types/crm-hook-vault'
import type { CrmSocialPlatformDTO } from '@/types/crm-social'

const HOOK_PLATFORMS: CrmSocialPlatformDTO[] = [
  'INSTAGRAM',
  'TIKTOK',
  'YOUTUBE',
  'FACEBOOK',
]

function metaFor(platform: CrmSocialPlatformDTO) {
  return CRM_SOCIAL_PLATFORM_META.find((m) => m.platform === platform)
}

function PlatformPicker({
  value,
  onChange,
}: {
  value: CrmSocialPlatformDTO | null
  onChange: (value: CrmSocialPlatformDTO | null) => void
}) {
  return (
    <div className='flex flex-wrap gap-1.5'>
      {HOOK_PLATFORMS.map((platform) => {
        const meta = metaFor(platform)
        const on = value === platform
        return (
          <button
            key={platform}
            type='button'
            aria-pressed={on}
            onClick={() => onChange(on ? null : platform)}
            className={cn(
              'flex h-6 items-center gap-1 rounded-full border px-2 text-[11px] transition-colors',
              on
                ? 'border-primary bg-primary/5 text-foreground'
                : 'border-border/70 text-muted-foreground hover:text-foreground',
            )}
          >
            {meta ? <SteelIcon icon={meta.icon} size={11} /> : null}
            {meta?.label ?? platform}
          </button>
        )
      })}
    </div>
  )
}

function HookEditor({
  initialText = '',
  initialPlatform = null,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initialText?: string
  initialPlatform?: CrmSocialPlatformDTO | null
  submitLabel: string
  onSubmit: (
    text: string,
    platform: CrmSocialPlatformDTO | null,
  ) => Promise<boolean>
  onCancel: () => void
}) {
  const [text, setText] = useState(initialText)
  const [platform, setPlatform] = useState(initialPlatform)
  const [saving, setSaving] = useState(false)

  async function submit() {
    if (!text.trim()) return
    setSaving(true)
    const ok = await onSubmit(text.trim(), platform)
    setSaving(false)
    if (ok) onCancel()
  }

  return (
    <div className='space-y-2.5 rounded-xl border border-border/70 bg-background p-3'>
      <Textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder='Você sabia que…'
        rows={3}
        maxLength={2000}
        className='resize-none text-[13px]'
      />
      <PlatformPicker value={platform} onChange={setPlatform} />
      <div className='flex justify-end gap-1.5'>
        <Button variant='ghost' size='xs' onClick={onCancel}>
          Cancelar
        </Button>
        <Button size='xs' disabled={!text.trim() || saving} onClick={submit}>
          {saving ? 'Salvando…' : submitLabel}
        </Button>
      </div>
    </div>
  )
}

function HookCard({
  hook,
  onCopy,
  onEdit,
  onDelete,
}: {
  hook: CrmHookVaultItemDTO
  onCopy: () => void
  onEdit: (
    text: string,
    platform: CrmSocialPlatformDTO | null,
  ) => Promise<boolean>
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const meta = hook.platform ? metaFor(hook.platform) : undefined

  if (editing) {
    return (
      <li>
        <HookEditor
          initialText={hook.text}
          initialPlatform={hook.platform}
          submitLabel='Salvar'
          onSubmit={onEdit}
          onCancel={() => setEditing(false)}
        />
      </li>
    )
  }

  return (
    <li className='group rounded-xl border border-border/70 bg-background p-3 transition-colors hover:border-border'>
      <p className='line-clamp-4 whitespace-pre-wrap break-words text-[13px] leading-relaxed'>
        {hook.text}
      </p>
      <div className='mt-2.5 flex items-center justify-between gap-2'>
        <div className='flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground'>
          {meta ? (
            <span className='flex items-center gap-1'>
              <span
                className={cn(
                  'flex size-4 items-center justify-center rounded',
                  meta.color,
                )}
              >
                <SteelIcon
                  icon={meta.icon}
                  size={10}
                  strokeWidth={2}
                  className='text-white'
                />
              </span>
              {meta.label}
            </span>
          ) : (
            <span>Geral</span>
          )}
          {hook.usageCount > 0 ? (
            <span className='tabular-nums'>· {hook.usageCount} uso(s)</span>
          ) : null}
        </div>
        <div className='flex items-center gap-0.5'>
          <Button
            variant='ghost'
            size='icon-xs'
            aria-label='Copiar hook'
            title='Copiar'
            onClick={onCopy}
          >
            <SteelIcon icon={Copy01Icon} strokeWidth={2} />
          </Button>
          <Button
            variant='ghost'
            size='icon-xs'
            aria-label='Editar hook'
            title='Editar'
            onClick={() => setEditing(true)}
          >
            <SteelIcon icon={PencilEdit02Icon} strokeWidth={2} />
          </Button>
          <ConfirmAction
            trigger={
              <Button
                variant='ghost'
                size='icon-xs'
                aria-label='Excluir hook'
                title='Excluir'
                className='text-muted-foreground hover:text-destructive'
              >
                <SteelIcon icon={Delete02Icon} strokeWidth={2} />
              </Button>
            }
            title='Excluir este hook?'
            description='Ele sai do seu Hook Vault.'
            onConfirm={onDelete}
          />
        </div>
      </div>
    </li>
  )
}

export function CrmHookVaultPanel({ workspaceId }: { workspaceId: string }) {
  const { items, isLoading, error, refetch } =
    useCrmResourceList<CrmHookVaultItemDTO>(workspaceId, 'hook-vault')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<CrmSocialPlatformDTO | 'ALL'>('ALL')
  const [adding, setAdding] = useState(false)

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return items.filter(
      (h) =>
        (filter === 'ALL' || h.platform === filter) &&
        (!term || h.text.toLowerCase().includes(term)),
    )
  }, [items, query, filter])

  async function handleCreate(
    text: string,
    platform: CrmSocialPlatformDTO | null,
  ) {
    const result = await createCrmResource(workspaceId, 'hook-vault', {
      text,
      platform,
    })
    if (!result.ok) {
      toast.error(result.message ?? 'Não foi possível salvar.')
      return false
    }
    toast.success('Hook salvo')
    refetch()
    return true
  }

  async function handleUpdate(
    id: string,
    text: string,
    platform: CrmSocialPlatformDTO | null,
  ) {
    const result = await updateCrmResource(workspaceId, 'hook-vault', id, {
      text,
      platform,
    })
    if (!result.ok) {
      toast.error(result.message ?? 'Não foi possível salvar.')
      return false
    }
    refetch()
    return true
  }

  async function handleCopy(hook: CrmHookVaultItemDTO) {
    try {
      await navigator.clipboard.writeText(hook.text)
      toast.success('Hook copiado')
    } catch {
      toast.error('Não foi possível copiar.')
      return
    }
    await updateCrmResource(workspaceId, 'hook-vault', hook.id, {
      usageCount: hook.usageCount + 1,
    })
    refetch()
  }

  async function handleDelete(id: string) {
    const result = await deleteCrmResource(workspaceId, 'hook-vault', id)
    if (!result.ok) {
      toast.error(result.message ?? 'Não foi possível excluir.')
      return
    }
    toast.success('Hook excluído')
    refetch()
  }

  const usedPlatforms = HOOK_PLATFORMS.filter((p) =>
    items.some((h) => h.platform === p),
  )

  return (
    <div className='flex flex-col gap-3'>
      <div className='flex items-center justify-between gap-2'>
        <div>
          <h3 className='font-semibold text-sm leading-tight'>Hook Vault</h3>
          <p className='text-[11px] text-muted-foreground'>
            {items.length === 0
              ? 'Aberturas que prendem a atenção'
              : `${items.length} hook(s) salvo(s)`}
          </p>
        </div>
        <Button
          variant='outline'
          size='icon-sm'
          aria-label='Novo hook'
          title='Novo hook'
          onClick={() => setAdding((value) => !value)}
        >
          <SteelIcon icon={Add01Icon} strokeWidth={2} />
        </Button>
      </div>

      {adding ? (
        <HookEditor
          submitLabel='Salvar hook'
          onSubmit={handleCreate}
          onCancel={() => setAdding(false)}
        />
      ) : null}

      {items.length > 0 ? (
        <>
          <div className='relative'>
            <SteelIcon
              icon={Search01Icon}
              size={14}
              className='-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 text-muted-foreground'
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Buscar hooks…'
              className='h-8 pl-8 text-xs'
            />
          </div>
          {usedPlatforms.length > 0 ? (
            <div className='flex flex-wrap gap-1.5'>
              {(['ALL', ...usedPlatforms] as const).map((value) => {
                const on = filter === value
                return (
                  <button
                    key={value}
                    type='button'
                    aria-pressed={on}
                    onClick={() => setFilter(value)}
                    className={cn(
                      'h-6 rounded-full border px-2.5 text-[11px] transition-colors',
                      on
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border/70 text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {value === 'ALL' ? 'Todos' : metaFor(value)?.label}
                  </button>
                )
              })}
            </div>
          ) : null}
        </>
      ) : null}

      {error ? <PanelError message={error} /> : null}

      {isLoading && items.length === 0 ? (
        <div className='space-y-2'>
          <Skeleton className='h-20 w-full rounded-xl' />
          <Skeleton className='h-20 w-full rounded-xl' />
        </div>
      ) : items.length === 0 && !error ? (
        adding ? null : (
          <PanelEmpty
            icon={BulbIcon}
            title='Seu cofre está vazio'
            description='Guarde aqui as melhores aberturas de vídeo e legenda para reaproveitar nos próximos posts.'
            action={
              <Button size='xs' onClick={() => setAdding(true)}>
                <SteelIcon icon={Add01Icon} />
                Novo hook
              </Button>
            }
          />
        )
      ) : filtered.length === 0 && items.length > 0 ? (
        <p className='py-6 text-center text-muted-foreground text-xs'>
          Nenhum hook encontrado.
        </p>
      ) : (
        <ul className='space-y-2'>
          {filtered.map((hook) => (
            <HookCard
              key={hook.id}
              hook={hook}
              onCopy={() => handleCopy(hook)}
              onEdit={(text, platform) => handleUpdate(hook.id, text, platform)}
              onDelete={() => handleDelete(hook.id)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
