'use client'

import {
  Add01Icon,
  Delete02Icon,
  Mail01Icon,
  MegaphoneIcon,
  ViewIcon,
  ViewOffIcon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  useArchiveCrmCampaign,
  useCreateCrmCampaign,
  useCrmCampaigns,
  useDeleteCrmCampaign,
} from '@/src/hooks/use-crm-campaigns'
import type { CrmCampaignListItemDTO } from '@/types/crm-campaign'
import { CustomerCampaignPresetsDialog } from './customer-campaign-presets-dialog'
import {
  CAMPAIGN_STATUS_LABEL,
  CAMPAIGN_STATUS_VARIANT,
  formatCampaignDate,
} from './campaign-labels'

function ChannelMetrics({
  label,
  icon,
  stats,
}: {
  label: string
  icon: typeof Mail01Icon
  stats: { label: string; value: number; danger?: boolean }[]
}) {
  return (
    <div className='flex min-w-0 flex-col gap-1'>
      <span className='inline-flex items-center gap-1 text-muted-foreground text-xs'>
        <SteelIcon icon={icon} size={14} /> {label}
      </span>
      <div className='flex flex-wrap gap-x-3 gap-y-0.5 text-xs'>
        {stats.map((stat) => (
          <span
            key={stat.label}
            className={stat.danger && stat.value > 0 ? 'text-destructive' : ''}
          >
            <span className='text-muted-foreground'>{stat.label}</span>{' '}
            <span className='font-semibold tabular-nums'>{stat.value}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className='min-w-0'>
      <p className='truncate text-muted-foreground text-xs'>{label}</p>
      <p className='font-semibold text-sm tabular-nums'>{value}</p>
    </div>
  )
}

type Filter = 'all' | 'sent' | 'customers' | 'archived'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'sent', label: 'Enviadas' },
  { value: 'customers', label: 'Clientes' },
  { value: 'archived', label: 'Arquivadas' },
]

const EMPTY_FILTER_MESSAGE: Record<Filter, string> = {
  all: 'Nenhuma campanha ativa.',
  sent: 'Nenhuma campanha enviada ainda.',
  customers: 'Nenhuma campanha para clientes ainda.',
  archived: 'Nenhuma campanha arquivada.',
}

function matchesFilter(campaign: CrmCampaignListItemDTO, filter: Filter) {
  if (filter === 'archived') return campaign.archivedAt !== null
  if (campaign.archivedAt !== null) return false
  if (filter === 'customers') return Boolean(campaign.audience.customers)
  return filter === 'all' || campaign.status !== 'DRAFT'
}

function CampaignCard({
  campaign,
  slug,
  busy,
  onToggleArchive,
  onDelete,
}: {
  campaign: CrmCampaignListItemDTO
  slug: string
  busy: boolean
  onToggleArchive: () => void
  onDelete: () => void
}) {
  const archived = campaign.archivedAt !== null
  const { kpis } = campaign
  const when =
    campaign.status === 'DRAFT'
      ? `Criada em ${formatCampaignDate(campaign.createdAt)}`
      : campaign.status === 'SCHEDULED'
        ? `Agendada para ${formatCampaignDate(campaign.startAt)}`
        : `Enviada em ${formatCampaignDate(campaign.startAt)}`
  return (
    <div
      className={`flex min-w-0 flex-col rounded-xl border bg-card transition-colors hover:bg-muted/40 ${archived ? 'opacity-70' : ''}`}
    >
      <Link
        href={`/${slug}/crm/campaigns/${campaign.id}`}
        className='flex min-w-0 flex-col gap-3 p-4'
      >
        <div className='flex items-start justify-between gap-2'>
          <div className='min-w-0'>
            <p className='truncate font-medium'>{campaign.name}</p>
            <p className='truncate text-muted-foreground text-xs'>{when}</p>
          </div>
          <div className='flex shrink-0 items-center gap-1'>
            {campaign.audience.customers ? (
              <Badge variant='outline'>Clientes</Badge>
            ) : null}
            <Badge variant={CAMPAIGN_STATUS_VARIANT[campaign.status]}>
              {CAMPAIGN_STATUS_LABEL[campaign.status]}
            </Badge>
          </div>
        </div>
        {campaign.emailEnabled ? (
          <ChannelMetrics
            label='E-mail'
            icon={Mail01Icon}
            stats={[
              { label: 'Enviados', value: kpis.emailSent },
              { label: 'Entregues', value: kpis.emailDelivered },
              { label: 'Abertos', value: kpis.emailOpened },
              { label: 'Cliques', value: kpis.emailClicked },
              { label: 'Falhas', value: kpis.emailFailed, danger: true },
            ]}
          />
        ) : null}
        {campaign.whatsappEnabled ? (
          <ChannelMetrics
            label='WhatsApp'
            icon={WhatsappIcon}
            stats={[
              { label: 'Enviados', value: kpis.whatsappSent },
              { label: 'Entregues', value: kpis.whatsappDelivered },
              { label: 'Lidos', value: kpis.whatsappRead },
              { label: 'Respostas', value: kpis.whatsappReplied },
              { label: 'Falhas', value: kpis.whatsappFailed, danger: true },
            ]}
          />
        ) : null}
        <Kpi label='Conversões' value={String(kpis.conversions)} />
      </Link>
      <div className='flex items-center justify-end gap-1 border-t px-2 py-1'>
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          disabled={busy}
          title={archived ? 'Desarquivar' : 'Arquivar'}
          aria-label={
            archived
              ? `Desarquivar ${campaign.name}`
              : `Arquivar ${campaign.name}`
          }
          onClick={onToggleArchive}
        >
          <SteelIcon icon={archived ? ViewOffIcon : ViewIcon} size={16} />
        </Button>
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          disabled={busy}
          title='Excluir'
          aria-label={`Excluir ${campaign.name}`}
          onClick={onDelete}
        >
          <SteelIcon icon={Delete02Icon} size={16} />
        </Button>
      </div>
    </div>
  )
}

export function CrmCampaignsList({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const router = useRouter()
  const campaigns = useCrmCampaigns(workspaceId)
  const create = useCreateCrmCampaign(workspaceId)
  const archive = useArchiveCrmCampaign(workspaceId)
  const remove = useDeleteCrmCampaign(workspaceId)
  const [filter, setFilter] = useState<Filter>('all')
  const [toDelete, setToDelete] = useState<CrmCampaignListItemDTO | null>(null)
  const [open, setOpen] = useState(false)
  const [presetsOpen, setPresetsOpen] = useState(false)
  const [name, setName] = useState('')

  function handleCreate(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    create.mutate(name.trim(), {
      onSuccess: (campaign) => {
        setOpen(false)
        setName('')
        router.push(`/${slug}/crm/campaigns/${campaign.id}`)
      },
      onError: (error) => notify.error(error, 'Erro ao criar a campanha'),
    })
  }

  const all = campaigns.data ?? []
  const list = all.filter((campaign) => matchesFilter(campaign, filter))

  function toggleArchive(campaign: CrmCampaignListItemDTO) {
    const archived = campaign.archivedAt === null
    archive.mutate(
      { campaignId: campaign.id, archived },
      {
        onSuccess: () =>
          notify.success(
            archived ? 'Campanha arquivada' : 'Campanha desarquivada',
          ),
        onError: (error) => notify.error(error, 'Erro ao arquivar a campanha'),
      },
    )
  }

  function confirmDelete() {
    if (!toDelete) return
    remove.mutate(toDelete.id, {
      onSuccess: () => notify.success('Campanha excluída'),
      onError: (error) => notify.error(error, 'Erro ao excluir a campanha'),
    })
    setToDelete(null)
  }

  return (
    <div className='flex min-w-0 flex-col gap-4 p-4 sm:p-6'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='min-w-0' data-tour='campaigns-header'>
          <h1 className='font-semibold text-lg'>Campanhas</h1>
          <p className='text-muted-foreground text-sm'>
            Leve contatos do e-mail (e do WhatsApp) até um site ou formulário e
            acompanhe as conversões.
          </p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <Button variant='outline' onClick={() => setPresetsOpen(true)}>
            Campanhas para clientes
          </Button>
          <Button onClick={() => setOpen(true)} data-tour='campaigns-new'>
            <SteelIcon icon={Add01Icon} /> Nova campanha
          </Button>
        </div>
      </div>

      <div
        role='tablist'
        aria-label='Filtrar campanhas'
        className='flex max-w-full gap-1 self-start rounded-lg border p-1'
      >
        {FILTERS.map((item) => (
          <button
            key={item.value}
            type='button'
            role='tab'
            aria-selected={filter === item.value}
            onClick={() => setFilter(item.value)}
            className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
              filter === item.value
                ? 'bg-muted font-medium text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {campaigns.isLoading ? (
        <div className='grid gap-3 md:grid-cols-2 xl:grid-cols-3'>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className='h-40 rounded-xl' />
          ))}
        </div>
      ) : all.length > 0 && list.length === 0 ? (
        <p className='rounded-xl border border-dashed p-10 text-center text-muted-foreground text-sm'>
          {EMPTY_FILTER_MESSAGE[filter]}
        </p>
      ) : list.length === 0 ? (
        <div className='flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center'>
          <SteelIcon icon={MegaphoneIcon} size={28} className='text-primary' />
          <p className='font-medium'>Nenhuma campanha ainda</p>
          <p className='max-w-md text-muted-foreground text-sm'>
            Escolha o destino, monte o e-mail, defina o público e envie. O
            WhatsApp entra como integração opcional.
          </p>
          <Button variant='outline' onClick={() => setOpen(true)}>
            Criar a primeira campanha
          </Button>
        </div>
      ) : (
        <div
          className='grid gap-3 md:grid-cols-2 xl:grid-cols-3'
          data-tour='campaigns-grid'
        >
          {list.map((campaign) => (
            <CampaignCard
              key={campaign.id}
              campaign={campaign}
              slug={slug}
              busy={archive.isPending || remove.isPending}
              onToggleArchive={() => toggleArchive(campaign)}
              onDelete={() => setToDelete(campaign)}
            />
          ))}
        </div>
      )}

      <AlertDialog
        open={toDelete !== null}
        onOpenChange={(next) => {
          if (!next) setToDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir a campanha?</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete ? `“${toDelete.name}” ` : ''}
              sai da lista e não pode ser recuperada. Para só esconder, use
              Arquivar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CustomerCampaignPresetsDialog
        workspaceId={workspaceId}
        slug={slug}
        open={presetsOpen}
        onOpenChange={setPresetsOpen}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={handleCreate} className='flex flex-col gap-4'>
            <DialogHeader>
              <DialogTitle>Nova campanha</DialogTitle>
              <DialogDescription>
                O nome vira o identificador da campanha nos links
                (utm_campaign).
              </DialogDescription>
            </DialogHeader>
            <div className='flex flex-col gap-2'>
              <Label htmlFor='campaign-name'>Nome</Label>
              <Input
                id='campaign-name'
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder='Ex.: Black Friday 2026'
                maxLength={120}
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button
                type='button'
                variant='outline'
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              <Button type='submit' disabled={!name.trim() || create.isPending}>
                Criar e continuar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
