'use client'

import { Label } from '@/components/ui/label'
import {
  useCrmApolloSegments,
  useResolveCrmApolloSegment,
} from '@/src/hooks/use-crm-apollo'
import { APOLLO_KEYWORDS_MAX_CHARS } from '@/src/lib/integrations/apollo-catalog'
import type { ApolloSearchFiltersDTO } from '@/src/schemas/crm-apollo.schema'

const numberFormat = new Intl.NumberFormat('pt-BR')

/**
 * "Segmento" shortcut: picking a reviewed catalog segment fills the keyword
 * chips (still editable) and the NAICS/SIC codes, and shows the estimated
 * total. The estimate is a 1-person people search: 0 credits.
 */
export function ApolloSegmentPicker({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: string
  value: ApolloSearchFiltersDTO
  onChange: (next: ApolloSearchFiltersDTO) => void
}) {
  const segments = useCrmApolloSegments(workspaceId)
  const resolve = useResolveCrmApolloSegment(workspaceId)
  const options = segments.data ?? []

  // Without reviewed segments there is nothing to pick.
  if (options.length === 0) return null

  const total = resolve.data?.totalEntries ?? null

  function pick(name: string) {
    if (!name) return
    resolve.mutate(
      { text: name },
      {
        onSuccess: (result) => {
          onChange({
            ...value,
            keywords: result.keywords
              .join(', ')
              .slice(0, APOLLO_KEYWORDS_MAX_CHARS),
            organizationNaicsCodes: result.naicsCodes,
            organizationSicCodes: result.sicCodes,
          })
        },
      },
    )
  }

  return (
    <div className='flex min-w-0 flex-col gap-1.5'>
      <Label htmlFor='apollo-segment'>Segmento</Label>
      <select
        id='apollo-segment'
        className='h-9 rounded-md border border-input bg-background px-3 text-sm'
        defaultValue=''
        disabled={resolve.isPending}
        onChange={(event) => pick(event.target.value)}
      >
        <option value=''>Escolha um segmento</option>
        {options.map((segment) => (
          <option key={segment.slug} value={segment.name}>
            {segment.name}
          </option>
        ))}
      </select>
      <p className='text-muted-foreground text-xs' aria-live='polite'>
        {resolve.isPending
          ? 'Calculando o total...'
          : total !== null
            ? `Total estimado: ${numberFormat.format(total)} pessoas (0 crédito)`
            : 'Preenche as palavras-chave e os códigos do segmento. Você pode editar depois.'}
      </p>
    </div>
  )
}
