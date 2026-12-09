'use client'

import { TouchInteraction01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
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
import { useWhatsAppConnections } from '@/src/hooks/use-whatsapp-connections'
import {
  useSyncWhatsAppTemplates,
  useWhatsAppTemplates,
} from '@/src/hooks/use-whatsapp-templates'
import { translateTemplateRejection } from '@/src/lib/whatsapp/template-rejection'
import type { WhatsAppTemplateDTO } from '@/types/whatsapp-template'
import { WhatsappButtonsSummary } from '../buttons/whatsapp-buttons-editor'
import { CreateTemplateDialog } from '../create-template-dialog'
import { TableQueryStateRow } from '../query-error-state'
import { TemplateButtonsSheet } from '../template-buttons-sheet'
import {
  TemplateQualityBadge,
  TemplateStatusBadge,
} from '../template-quality-badge'
import { ZapPageTitle } from '../zap-page-title'

const CATEGORY_LABEL: Record<string, string> = {
  UTILITY: 'Utilidade',
  MARKETING: 'Marketing',
  AUTHENTICATION: 'Autenticação',
}

export function WhatsappSettingsTemplates({
  workspaceId,
}: {
  workspaceId: string
}) {
  const connections = useWhatsAppConnections(workspaceId)
  const metaConnections = (connections.data ?? []).filter(
    (connection) => connection.provider === 'META',
  )
  const [pickedConnectionId, setSelectedConnectionId] = useState<string>()
  // With a single Meta number there is nothing to choose.
  const selectedConnectionId =
    pickedConnectionId ??
    (metaConnections.length === 1 ? metaConnections[0].id : undefined)
  const hasZapi = (connections.data ?? []).some(
    (connection) => connection.provider === 'ZAPI',
  )

  const templates = useWhatsAppTemplates(workspaceId)
  const syncTemplates = useSyncWhatsAppTemplates(workspaceId)
  // Criar/sincronizar templates é restrito a admins.
  const canManage = useCan('message-templates', 'CREATE')
  const [editingButtons, setEditingButtons] =
    useState<WhatsAppTemplateDTO | null>(null)
  const [fixing, setFixing] = useState<WhatsAppTemplateDTO | null>(null)

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <ZapPageTitle title='Templates' data-tour='zap-templates-intro'>
          Templates da Meta: modelos de mensagem aprovados pela Meta, usados
          para falar com clientes fora da janela de 24 horas. Sincronize para
          trazer os da sua conta.
        </ZapPageTitle>
        <div
          className='flex flex-wrap items-center gap-2'
          data-tour='zap-templates-actions'
        >
          <Select
            value={selectedConnectionId ?? null}
            onValueChange={(value) =>
              setSelectedConnectionId(value ?? undefined)
            }
          >
            <SelectTrigger className='w-52' aria-label='Conexão Meta'>
              <SelectValue>
                {(value: string | null) =>
                  metaConnections.find((c) => c.id === value)?.label ?? (
                    <span className='text-muted-foreground'>Conexão Meta</span>
                  )
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {metaConnections.map((connection) => (
                  <SelectItem key={connection.id} value={connection.id}>
                    {connection.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {canManage ? (
            <Button
              size='sm'
              variant='outline'
              disabled={!selectedConnectionId || syncTemplates.isPending}
              onClick={() => {
                if (!selectedConnectionId) return
                syncTemplates.mutate(selectedConnectionId, {
                  onSuccess: () => notify.success('Templates sincronizados'),
                  onError: (error) =>
                    notify.error(error, 'Falha ao sincronizar'),
                })
              }}
            >
              {syncTemplates.isPending
                ? 'Sincronizando...'
                : 'Sincronizar agora'}
            </Button>
          ) : null}
          {canManage ? (
            <CreateTemplateDialog workspaceId={workspaceId} />
          ) : null}
        </div>
      </div>

      {connections.data && metaConnections.length === 0 ? (
        <p className='rounded-lg border bg-muted/40 p-3 text-muted-foreground text-sm'>
          {hasZapi
            ? 'Templates existem só na API oficial da Meta. Suas conexões Z-API enviam texto livre a qualquer hora e não usam templates.'
            : 'Templates existem só na API oficial da Meta. Conecte um número da Meta em Ajustes › Conexões para criar e usar templates.'}
        </p>
      ) : null}

      <div
        className='max-h-[26rem] overflow-auto rounded-lg border border-border'
        data-tour='zap-templates-table'
      >
        <Table containerClassName='overflow-x-visible'>
          <TableHeader className='sticky top-0 z-10 bg-card/85 backdrop-blur-md'>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>Idioma</TableHead>
              <TableHead>Categoria</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Botões</TableHead>
              {canManage ? <TableHead className='w-0' /> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(templates.data ?? []).map((template) => {
              const hasReply = template.buttons.some(
                (button) => button.type === 'REPLY',
              )
              return (
                <TableRow key={template.id}>
                  <TableCell>
                    <span className='flex items-center gap-2'>
                      <TemplateQualityBadge
                        quality={template.quality}
                        source={template.qualitySource}
                      />
                      <span className='font-medium'>{template.name}</span>
                    </span>
                  </TableCell>
                  <TableCell>{template.language}</TableCell>
                  <TableCell>
                    {CATEGORY_LABEL[template.category] ?? template.category}
                  </TableCell>
                  <TableCell>
                    <TemplateStatusBadge
                      status={template.status}
                      reason={translateTemplateRejection(template.statusReason)}
                    />
                    {template.status !== 'APPROVED' &&
                    template.status !== 'PENDING' &&
                    template.statusReason ? (
                      <p className='mt-1 max-w-64 whitespace-normal text-destructive text-xs'>
                        {translateTemplateRejection(template.statusReason)}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <WhatsappButtonsSummary buttons={template.buttons} />
                  </TableCell>
                  {canManage ? (
                    <TableCell className='space-x-1.5 text-right'>
                      {template.status === 'REJECTED' ? (
                        <Button
                          size='xs'
                          variant='outline'
                          onClick={() => setFixing(template)}
                        >
                          Corrigir e reenviar
                        </Button>
                      ) : null}
                      {hasReply ? (
                        <Button
                          size='xs'
                          variant='outline'
                          aria-label={`Ações dos botões de ${template.name}`}
                          onClick={() => setEditingButtons(template)}
                        >
                          <SteelIcon icon={TouchInteraction01Icon} size={14} />
                          Ações dos botões
                        </Button>
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              )
            })}
            <TableQueryStateRow
              query={templates}
              colSpan={canManage ? 6 : 5}
              fallback='Não foi possível carregar os templates.'
            />
            {templates.data?.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={canManage ? 6 : 5}
                  className='text-muted-foreground text-sm'
                >
                  Nenhum template sincronizado ainda.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {canManage ? (
        <CreateTemplateDialog
          workspaceId={workspaceId}
          prefill={fixing}
          open={fixing !== null}
          onOpenChange={(open) => {
            if (!open) setFixing(null)
          }}
        />
      ) : null}

      <TemplateButtonsSheet
        workspaceId={workspaceId}
        template={editingButtons}
        onOpenChange={(open) => {
          if (!open) setEditingButtons(null)
        }}
      />
    </div>
  )
}
