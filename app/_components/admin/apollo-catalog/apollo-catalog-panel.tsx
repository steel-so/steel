'use client'

import { Fragment, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { notify } from '@/lib/notify'
import {
  useAdminApolloKeywords,
  useAdminApolloSegments,
  useSeedApolloSegments,
  useUpdateApolloKeyword,
  useUpdateApolloSegment,
} from '@/src/hooks/use-admin-apollo-catalog'
import type { AdminApolloSegmentDTO } from '@/types/apollo-catalog'
import {
  AdminPanel,
  DENSE_TABLE,
  EmptyState,
  ErrorState,
  formatNumber,
  TableSkeleton,
} from '../shell/admin-ui'

const split = (text: string) => [
  ...new Set(
    text
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  ),
]

function KeywordList({ segmentId }: { segmentId: string }) {
  const keywords = useAdminApolloKeywords(segmentId, true)
  const update = useUpdateApolloKeyword()

  if (keywords.isLoading) return <TableSkeleton rows={3} />
  if (keywords.isError) {
    return <ErrorState message='Não foi possível carregar as palavras-chave.' />
  }
  const items = keywords.data ?? []
  if (items.length === 0) {
    return <EmptyState title='Este segmento ainda não tem palavras-chave' />
  }

  return (
    <Table className={DENSE_TABLE}>
      <TableHeader>
        <TableRow>
          <TableHead>Palavra-chave</TableHead>
          <TableHead>Origem</TableHead>
          <TableHead>Contagem (0 crédito)</TableHead>
          <TableHead>Ativa</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((keyword) => (
          <TableRow key={keyword.id}>
            <TableCell className='font-mono'>{keyword.term}</TableCell>
            <TableCell>{keyword.origin}</TableCell>
            <TableCell>
              {keyword.lastCount === null
                ? 'Ainda não validada'
                : formatNumber(keyword.lastCount)}
            </TableCell>
            <TableCell>
              <Switch
                aria-label={`Ativar ${keyword.term}`}
                checked={keyword.status === 'ACTIVE'}
                disabled={update.isPending}
                onCheckedChange={(value) =>
                  update
                    .mutateAsync({
                      id: keyword.id,
                      status: value ? 'ACTIVE' : 'DISABLED',
                    })
                    .catch((error) => notify.error(error))
                }
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function SegmentEditor({
  segment,
  onDone,
}: {
  segment: AdminApolloSegmentDTO
  onDone: () => void
}) {
  const update = useUpdateApolloSegment()
  const uid = useId()
  const [name, setName] = useState(segment.name)
  const [synonyms, setSynonyms] = useState(segment.synonyms.join(', '))
  const [naics, setNaics] = useState(segment.naicsCodes.join(', '))
  const [sic, setSic] = useState(segment.sicCodes.join(', '))

  async function save() {
    try {
      await update.mutateAsync({
        id: segment.id,
        name: name.trim(),
        synonyms: split(synonyms),
        naicsCodes: split(naics),
        sicCodes: split(sic),
      })
      notify.success('Segmento salvo')
      onDone()
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <div className='grid gap-3 md:grid-cols-2'>
      <div className='flex flex-col gap-1 text-xs'>
        <label htmlFor={`${uid}-name`}>Nome</label>
        <Input
          id={`${uid}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className='flex flex-col gap-1 text-xs'>
        <label htmlFor={`${uid}-synonyms`}>Sinônimos (separados por vírgula)</label>
        <Input
          id={`${uid}-synonyms`}
          value={synonyms}
          onChange={(e) => setSynonyms(e.target.value)}
        />
      </div>
      <div className='flex flex-col gap-1 text-xs'>
        <label htmlFor={`${uid}-naics`}>Códigos NAICS (ex.: 62, 31-33)</label>
        <Input
          id={`${uid}-naics`}
          value={naics}
          onChange={(e) => setNaics(e.target.value)}
        />
      </div>
      <div className='flex flex-col gap-1 text-xs'>
        <label htmlFor={`${uid}-sic`}>Códigos SIC (4 dígitos)</label>
        <Input
          id={`${uid}-sic`}
          value={sic}
          onChange={(e) => setSic(e.target.value)}
        />
      </div>
      <div className='flex gap-2 md:col-span-2'>
        <Button size='sm' disabled={update.isPending} onClick={save}>
          Salvar segmento
        </Button>
        <Button size='sm' variant='ghost' onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

/** Catálogo global de segmentos da Apollo: revisar, editar e (des)ativar. */
export function ApolloCatalogPanel() {
  const { data, isLoading, isError, refetch } = useAdminApolloSegments()
  const update = useUpdateApolloSegment()
  const seed = useSeedApolloSegments()
  const [open, setOpen] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  if (isLoading) {
    return (
      <AdminPanel flush title='Segmentos'>
        <TableSkeleton />
      </AdminPanel>
    )
  }
  if (isError) {
    return (
      <AdminPanel title='Segmentos'>
        <ErrorState
          message='Não foi possível carregar o catálogo.'
          action={
            <Button size='sm' variant='outline' onClick={() => refetch()}>
              Tentar de novo
            </Button>
          }
        />
      </AdminPanel>
    )
  }
  const segments = data ?? []

  async function loadSeed() {
    try {
      const summary = await seed.mutateAsync()
      notify.success(
        `${summary.segments} segmento(s) avaliados, ` +
          `${summary.keywordsCreated} palavra(s)-chave nova(s)`,
      )
    } catch (error) {
      notify.error(error)
    }
  }

  const seedButton = (
    <Button
      size='sm'
      variant='outline'
      disabled={seed.isPending}
      onClick={loadSeed}
    >
      Carregar segmentos iniciais
    </Button>
  )

  return (
    <AdminPanel
      flush
      title='Segmentos'
      actions={seedButton}
      description='Segmentos inativos estão pendentes de revisão e não aparecem na busca da Apollo.'
    >
      {segments.length === 0 ? (
        <EmptyState
          title='Nenhum segmento no catálogo'
          description='Use “Carregar segmentos iniciais” para criar os candidatos.'
        />
      ) : (
        <Table className={DENSE_TABLE}>
          <TableHeader>
            <TableRow>
              <TableHead>Segmento</TableHead>
              <TableHead>Códigos</TableHead>
              <TableHead>Palavras-chave</TableHead>
              <TableHead>Ativo</TableHead>
              <TableHead className='text-right'>Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {segments.map((segment) => (
              <Fragment key={segment.id}>
                <TableRow>
                  <TableCell>
                    <p className='font-medium'>{segment.name}</p>
                    <p className='font-mono text-muted-foreground'>
                      {segment.slug}
                    </p>
                  </TableCell>
                  <TableCell className='text-muted-foreground'>
                    {[...segment.naicsCodes, ...segment.sicCodes].join(', ') ||
                      'Sem códigos'}
                  </TableCell>
                  <TableCell>
                    {formatNumber(segment.activeKeywordCount)} de{' '}
                    {formatNumber(segment.keywordCount)} ativas
                  </TableCell>
                  <TableCell>
                    <Switch
                      aria-label={`Ativar ${segment.name}`}
                      checked={segment.active}
                      disabled={update.isPending}
                      onCheckedChange={(value) =>
                        update
                          .mutateAsync({ id: segment.id, active: value })
                          .catch((error) => notify.error(error))
                      }
                    />
                  </TableCell>
                  <TableCell className='text-right'>
                    <div className='flex justify-end gap-1'>
                      <Button
                        variant='ghost'
                        size='sm'
                        onClick={() =>
                          setEditing(editing === segment.id ? null : segment.id)
                        }
                      >
                        Editar
                      </Button>
                      <Button
                        variant='ghost'
                        size='sm'
                        onClick={() =>
                          setOpen(open === segment.id ? null : segment.id)
                        }
                      >
                        {open === segment.id
                          ? 'Ocultar palavras-chave'
                          : 'Ver palavras-chave'}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                {editing === segment.id || open === segment.id ? (
                  <TableRow>
                    <TableCell colSpan={5} className='space-y-4'>
                      {editing === segment.id ? (
                        <SegmentEditor
                          segment={segment}
                          onDone={() => setEditing(null)}
                        />
                      ) : null}
                      {open === segment.id ? (
                        <KeywordList segmentId={segment.id} />
                      ) : null}
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      )}
    </AdminPanel>
  )
}
