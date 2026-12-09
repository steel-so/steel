'use client'

import { useState } from 'react'
import { Muted } from '@/components/typography/text/muted'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import {
  CRM_AUDIT_ENTITY_LABEL,
  crmAuditActionLabel,
  crmAuditEntityLabel,
} from '@/src/lib/crm-audit-labels'
import type { CrmActivityDTO } from '@/types/crm-activity'

const dateFmt = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

const ALL = '__all__'

export function CrmAuditLogSection({ workspaceId }: { workspaceId: string }) {
  const { items, isLoading } = useCrmResourceList<CrmActivityDTO>(
    workspaceId,
    'activities',
  )
  const [entity, setEntity] = useState(ALL)
  const visible =
    entity === ALL ? items : items.filter((item) => item.entity === entity)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Log de auditoria</CardTitle>
        <Select
          value={entity}
          onValueChange={(value) => setEntity(value as string)}
        >
          <SelectTrigger className='w-48' aria-label='Filtrar por entidade'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              <SelectItem value={ALL}>Todas as entidades</SelectItem>
              {Object.entries(CRM_AUDIT_ENTITY_LABEL).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Muted>Carregando...</Muted>
        ) : visible.length === 0 ? (
          <Muted>Nenhuma atividade registrada ainda.</Muted>
        ) : (
          <div className='max-h-[32rem] overflow-auto rounded-lg border border-border'>
            <Table containerClassName='overflow-x-visible'>
              <TableHeader className='sticky top-0 z-10 bg-card/85 backdrop-blur-md'>
                <TableRow>
                  <TableHead>Quando</TableHead>
                  <TableHead>Entidade</TableHead>
                  <TableHead>Ação</TableHead>
                  <TableHead>Resumo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible
                  .slice()
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .slice(0, 100)
                  .map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className='whitespace-nowrap text-muted-foreground text-xs'>
                        {dateFmt.format(new Date(item.createdAt))}
                      </TableCell>
                      <TableCell>{crmAuditEntityLabel(item.entity)}</TableCell>
                      <TableCell>
                        <Badge variant='secondary'>
                          {crmAuditActionLabel(item.action)}
                        </Badge>
                      </TableCell>
                      <TableCell className='text-muted-foreground text-sm'>
                        {item.summary ?? '—'}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
