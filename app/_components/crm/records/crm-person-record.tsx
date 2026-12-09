'use client'

import {
  CheckmarkCircle02Icon,
  Mail01Icon,
  TargetDollarIcon,
  Task01Icon,
  TelephoneIcon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import {
  CallButton,
  WhatsAppButton,
} from '@/app/_components/contact-actions/contact-buttons'
import { CrmRecordTimeline } from '@/app/_components/crm/crm-record-timeline'
import {
  CrmMetricCard,
  formatMetric,
} from '@/app/_components/crm/section/crm-metric-card'
import {
  CrmRecordEmpty,
  CrmRecordFields,
  CrmRecordRow,
  CrmRecordShell,
} from '@/app/_components/crm/section/crm-record-shell'
import { CrmTimeline } from '@/app/_components/crm/timeline/crm-timeline'
import { Skeleton } from '@/components/ui/skeleton'
import { useCrmPersonRecord } from '@/src/hooks/use-crm-person-record'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import { noteExcerpt } from '@/src/lib/crm-note-excerpt'
import {
  formatBrl,
  formatRecordDate,
  formatRecordDateTime,
} from './crm-record-format'
import { RecordNoteComposer, RecordTaskButton } from './crm-record-quick-add'

const TASK_STATUS = {
  TODO: 'A fazer',
  IN_PROGRESS: 'Em andamento',
  DONE: 'Concluída',
} as const

export function CrmPersonRecord({
  workspaceId,
  slug,
  personId,
}: {
  workspaceId: string
  slug: string
  personId: string
}) {
  const { person, opportunities, tasks, notes, emails } = useCrmPersonRecord(
    workspaceId,
    personId,
  )
  const { lookups } = useCrmWorkspaceLookups(workspaceId, [
    'companies',
    'users',
  ])
  const base = `/${slug}/crm`

  if (person.isLoading) {
    return (
      <div className='space-y-4 p-8'>
        <Skeleton className='h-10 w-72' />
        <Skeleton className='h-40 w-full' />
      </div>
    )
  }
  const data = person.data
  if (!data) {
    return (
      <div className='p-8'>
        <CrmRecordEmpty>
          {person.error instanceof Error
            ? person.error.message
            : 'Contato não encontrado.'}
        </CrmRecordEmpty>
      </div>
    )
  }

  const company = data.companyId
    ? lookups.maps.companies[data.companyId]
    : undefined
  const opps = opportunities.data ?? []
  const taskList = tasks.data ?? []
  const noteList = notes.data ?? []
  const mailList = emails.data ?? []
  const pendingTasks = taskList.filter((task) => task.status !== 'DONE')
  const pipelineTotal = opps.reduce((sum, item) => sum + (item.amount ?? 0), 0)
  const lastMail = mailList[0]?.sentAt

  return (
    <CrmRecordShell
      backHref={`${base}/people`}
      backLabel='Contatos'
      name={data.name}
      subtitle={[data.jobTitle, company].filter(Boolean).join(' · ')}
      avatarUrl={data.avatar}
      lastActivity={formatRecordDateTime(lastMail ?? data.updatedAt)}
      actions={[
        {
          label: 'E-mail',
          icon: Mail01Icon,
          tone: 'blue',
          href: data.emails[0] ? `mailto:${data.emails[0]}` : undefined,
        },
        {
          label: 'Ligar',
          icon: TelephoneIcon,
          tone: 'green',
          element: (
            <CallButton
              workspaceId={workspaceId}
              slug={slug}
              target={{ personId: data.id }}
              hasPhone={data.phones.length > 0}
              variant='icon'
            />
          ),
        },
        {
          label: 'WhatsApp',
          icon: WhatsappIcon,
          tone: 'green',
          element: (
            <WhatsAppButton
              workspaceId={workspaceId}
              slug={slug}
              target={{ personId: data.id }}
              hasPhone={data.phones.length > 0}
              variant='icon'
            />
          ),
        },
      ]}
      meta={`Criado em ${formatRecordDate(data.createdAt)}`}
      info={
        <CrmRecordFields
          fields={[
            { label: 'Empresa', value: company },
            { label: 'Cargo', value: data.jobTitle },
            { label: 'E-mails', value: data.emails.join(', ') },
            { label: 'Telefones', value: data.phones.join(', ') },
            { label: 'Cidade', value: data.city },
            { label: 'LinkedIn', value: data.linkedin },
          ]}
        />
      }
      activity={
        <CrmRecordTimeline
          workspaceId={workspaceId}
          personId={personId}
          userMap={lookups.maps.users}
        />
      }
      tabs={[
        {
          id: 'overview',
          label: 'Visão geral',
          content: (
            <>
              <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
                <CrmMetricCard
                  icon={TargetDollarIcon}
                  label='Oportunidades'
                  value={opps.length}
                  hint={formatBrl(pipelineTotal) ?? undefined}
                />
                <CrmMetricCard
                  icon={Task01Icon}
                  label='Tarefas pendentes'
                  value={pendingTasks.length}
                  hint={`${formatMetric(taskList.length)} no total`}
                />
                <CrmMetricCard
                  icon={CheckmarkCircle02Icon}
                  label='Notas'
                  value={noteList.length}
                />
                <CrmMetricCard
                  icon={Mail01Icon}
                  label='E-mails'
                  value={mailList.length}
                />
              </div>
              {opps.length > 0 ? (
                <div className='space-y-2'>
                  <h3 className='font-heading font-semibold text-sm'>
                    Oportunidades
                  </h3>
                  {opps.slice(0, 3).map((item) => (
                    <CrmRecordRow
                      key={item.id}
                      title={item.name}
                      description={
                        item.closeDate
                          ? `Fecha em ${formatRecordDate(item.closeDate)}`
                          : undefined
                      }
                      trailing={formatBrl(item.amount)}
                      href={`${base}/opportunities`}
                    />
                  ))}
                </div>
              ) : null}
            </>
          ),
        },
        {
          id: 'opportunities',
          label: 'Oportunidades',
          count: opps.length,
          content:
            opps.length === 0 ? (
              <CrmRecordEmpty>
                Nenhuma oportunidade com este contato.
              </CrmRecordEmpty>
            ) : (
              <div className='space-y-2'>
                {opps.map((item) => (
                  <CrmRecordRow
                    key={item.id}
                    title={item.name}
                    description={
                      item.probability !== null
                        ? `${item.probability}% de chance`
                        : undefined
                    }
                    trailing={formatBrl(item.amount)}
                    href={`${base}/opportunities`}
                  />
                ))}
              </div>
            ),
        },
        {
          id: 'tasks',
          label: 'Tarefas',
          count: pendingTasks.length,
          content: (
            <div className='space-y-3'>
              <div className='flex'>
                <RecordTaskButton
                  workspaceId={workspaceId}
                  target={{ personId }}
                  recordName={data.name}
                  queryKeys={[
                    ['crm-person-record-tasks', workspaceId, personId],
                  ]}
                />
              </div>
              {taskList.length === 0 ? (
                <CrmRecordEmpty>
                  Nenhuma tarefa para este contato.
                </CrmRecordEmpty>
              ) : (
                <div className='space-y-2'>
                  {taskList.map((task) => (
                    <CrmRecordRow
                      key={task.id}
                      title={task.title}
                      description={
                        task.dueDate
                          ? `Vence em ${formatRecordDate(task.dueDate)}`
                          : undefined
                      }
                      trailing={TASK_STATUS[task.status]}
                      href={`${base}/tasks`}
                    />
                  ))}
                </div>
              )}
            </div>
          ),
        },
        {
          id: 'notes',
          label: 'Notas',
          count: noteList.length,
          content: (
            <div className='space-y-3'>
              <div className='flex flex-col items-start gap-2'>
                <RecordNoteComposer
                  workspaceId={workspaceId}
                  target={{ personId }}
                  queryKeys={[
                    ['crm-person-record-notes', workspaceId, personId],
                  ]}
                />
                <RecordTaskButton
                  workspaceId={workspaceId}
                  target={{ personId }}
                  recordName={data.name}
                  queryKeys={[
                    ['crm-person-record-tasks', workspaceId, personId],
                  ]}
                />
              </div>
              {noteList.length === 0 ? (
                <CrmRecordEmpty>Nenhuma nota neste contato.</CrmRecordEmpty>
              ) : (
                <div className='space-y-2'>
                  {noteList.map((note) => (
                    <CrmRecordRow
                      key={note.id}
                      title={
                        note.title ?? noteExcerpt(note.body) ?? 'Sem título'
                      }
                      description={
                        note.title ? note.body?.slice(0, 140) : undefined
                      }
                      trailing={formatRecordDate(note.createdAt)}
                    />
                  ))}
                </div>
              )}
            </div>
          ),
        },
        {
          id: 'emails',
          label: 'E-mails',
          count: mailList.length,
          content:
            mailList.length === 0 ? (
              <CrmRecordEmpty>Nenhum e-mail registrado.</CrmRecordEmpty>
            ) : (
              <div className='space-y-2'>
                {mailList.map((mail) => (
                  <CrmRecordRow
                    key={mail.id}
                    title={mail.subject ?? 'Sem assunto'}
                    description={mail.snippet}
                    trailing={formatRecordDateTime(mail.sentAt)}
                  />
                ))}
              </div>
            ),
        },
        {
          id: 'history',
          label: 'Histórico',
          content: (
            <CrmTimeline
              workspaceId={workspaceId}
              workspaceSlug={slug}
              entity={{ type: 'PERSON', id: personId }}
            />
          ),
        },
      ]}
    />
  )
}
