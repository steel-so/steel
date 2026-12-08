import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { REPORT_EXPORT_OPTIONS, ReportExportMenu } from '../report-export-menu'

describe('ReportExportMenu', () => {
  it('lists Excel, CSV and PDF and reports the chosen format', async () => {
    const onExport = vi.fn()
    render(<ReportExportMenu onExport={onExport} />)
    fireEvent.click(screen.getByText('Exportar'))
    for (const option of REPORT_EXPORT_OPTIONS) {
      expect(await screen.findByText(option.label)).toBeTruthy()
    }
    fireEvent.click(screen.getByText('CSV (.csv)'))
    expect(onExport).toHaveBeenCalledWith('csv')
  })

  it('is inert while disabled', () => {
    render(<ReportExportMenu onExport={vi.fn()} disabled />)
    expect((screen.getByText('Exportar') as HTMLButtonElement).disabled).toBe(
      true,
    )
  })
})
