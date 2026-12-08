'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useCrmCampaignLinkClicks } from '@/src/hooks/use-crm-campaign-link-clicks'
import { formatCampaignDate } from './campaign-labels'

/** Audit of the e-mail links: who clicked which link and when. */
export function CampaignLinkClicks({
  workspaceId,
  campaignId,
}: {
  workspaceId: string
  campaignId: string
}) {
  const [page, setPage] = useState(1)
  const [url, setUrl] = useState('')
  const clicks = useCrmCampaignLinkClicks(workspaceId, campaignId, page, url)
  const data = clicks.data
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  return (
    <section
      aria-label='Cliques nos links'
      className='flex min-w-0 flex-col gap-3 rounded-xl border p-4'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='font-medium text-sm'>Cliques nos links do e-mail</h2>
        <Input
          aria-label='Filtrar por link'
          placeholder='Link exato (https://…)'
          className='w-full sm:w-72'
          value={url}
          onChange={(e) => {
            setUrl(e.target.value.trim())
            setPage(1)
          }}
        />
      </div>
      {clicks.isLoading ? (
        <Skeleton className='h-32' />
      ) : (
        <ul className='divide-y'>
          {(data?.items ?? []).map((click) => (
            <li
              key={click.id}
              className='flex min-w-0 flex-col gap-0.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4'
            >
              <span className='min-w-0'>
                <span className='block truncate font-medium text-sm'>
                  {click.name}
                  {click.email ? (
                    <span className='font-normal text-muted-foreground'>
                      {' '}
                      · {click.email}
                    </span>
                  ) : null}
                </span>
                <a
                  href={click.url}
                  target='_blank'
                  rel='noreferrer noopener'
                  className='block truncate text-muted-foreground text-xs underline-offset-2 hover:underline'
                >
                  {click.url}
                </a>
              </span>
              <span className='shrink-0 text-muted-foreground text-xs tabular-nums'>
                {formatCampaignDate(click.clickedAt)}
              </span>
            </li>
          ))}
          {data && data.items.length === 0 ? (
            <li className='py-4 text-center text-muted-foreground text-sm'>
              Nenhum clique registrado nos links ainda.
            </li>
          ) : null}
        </ul>
      )}
      {pages > 1 ? (
        <div className='flex items-center justify-end gap-2 text-sm'>
          <Button
            variant='outline'
            size='sm'
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </Button>
          <span className='tabular-nums'>
            {page} / {pages}
          </span>
          <Button
            variant='outline'
            size='sm'
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Próxima
          </Button>
        </div>
      ) : null}
    </section>
  )
}
