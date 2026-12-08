'use client'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export const REPORT_EXPORT_OPTIONS = [
  { format: 'xlsx', label: 'Excel (.xlsx)' },
  { format: 'csv', label: 'CSV (.csv)' },
  { format: 'pdf', label: 'PDF (.pdf)' },
] as const

export type ReportExportChoice =
  (typeof REPORT_EXPORT_OPTIONS)[number]['format']

/** "Exportar" menu; `onExport` starts the download (the page owns the URL). */
export function ReportExportMenu({
  onExport,
  disabled,
}: {
  onExport: (format: ReportExportChoice) => void
  disabled?: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={disabled}
          />
        }
      >
        Exportar
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        {REPORT_EXPORT_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.format}
            onClick={() => onExport(option.format)}
          >
            {option.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
