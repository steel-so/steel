import { Button } from '@/components/ui/button'
import { TableCell, TableRow } from '@/components/ui/table'

export const NO_RESULTS_MESSAGE = 'Nenhum resultado para a busca ou filtros'

/** Message plus the "Limpar filtros" action shown when a search matches nothing. */
export function TableNoResults({ onClear }: { onClear: () => void }) {
  return (
    <div className='flex flex-col items-center gap-2 py-10 text-center'>
      <p className='text-muted-foreground text-sm'>{NO_RESULTS_MESSAGE}</p>
      <Button size='sm' variant='outline' onClick={onClear}>
        Limpar filtros
      </Button>
    </div>
  )
}

/** Same, as a full-width row for tables that render their own markup. */
export function TableNoResultsRow({
  colSpan,
  onClear,
}: {
  colSpan: number
  onClear: () => void
}) {
  return (
    <TableRow className='hover:bg-transparent'>
      <TableCell colSpan={colSpan}>
        <TableNoResults onClear={onClear} />
      </TableCell>
    </TableRow>
  )
}
