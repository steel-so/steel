'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/** "1.250,50" or "1250.5" to a number; blank or invalid to null. */
export function parseInvestmentInput(raw: string): number | null {
  const text = raw.trim()
  if (text === '') return null
  const normalized = text.includes(',')
    ? text.replace(/\./g, '').replace(',', '.')
    : text
  const value = Number(normalized)
  return Number.isFinite(value) && value >= 0 ? value : null
}

function toInput(value: number | null): string {
  return value === null ? '' : String(value).replace('.', ',')
}

/**
 * What the campaign cost, in reais. Feeds the cost per lead, opportunity and
 * sale of CRM > Relatórios > Campanhas.
 */
export function CampaignInvestmentField({
  value,
  onChange,
  id = 'campaign-investment',
}: {
  value: number | null
  onChange: (value: number | null) => void
  id?: string
}) {
  const [text, setText] = useState(() => toInput(value))

  return (
    <div className='flex flex-col gap-1.5'>
      <Label htmlFor={id}>Investimento da campanha (R$)</Label>
      <Input
        id={id}
        inputMode='decimal'
        placeholder='0,00'
        className='sm:w-48'
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          onChange(parseInvestmentInput(e.target.value))
        }}
      />
      <p className='text-muted-foreground text-xs'>
        Opcional. Mídia, ferramentas e horas: com isso o relatório calcula o
        custo por lead, por oportunidade e por venda.
      </p>
    </div>
  )
}
