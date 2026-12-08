'use client'

import {
  CrmBarChart,
  type CrmBarDatum,
} from '@/app/_components/crm/section/crm-bar-chart'
import type { ReportSeries } from '@/src/lib/crm-reports/types'

const SECONDS_PER_DAY = 86400

function toBars(series: ReportSeries | undefined, divisor = 1): CrmBarDatum[] {
  return (series?.points ?? []).map((point) => ({
    key: `m${point.label.replace('/', '-')}`,
    label: point.label,
    value: Math.round((point.value / divisor) * 10) / 10,
  }))
}

function Panel({
  title,
  bars,
  valueLabel,
  empty,
}: {
  title: string
  bars: CrmBarDatum[]
  valueLabel: string
  empty: string
}) {
  return (
    <section aria-label={title} className='space-y-2'>
      <h3 className='font-medium text-sm'>{title}</h3>
      {bars.length === 0 ? (
        <p className='py-8 text-center text-muted-foreground text-sm'>
          {empty}
        </p>
      ) : (
        <CrmBarChart data={bars} valueLabel={valueLabel} />
      )}
    </section>
  )
}

export function SalesTrendCharts({ series }: { series: ReportSeries[] }) {
  const byKey = new Map(series.map((item) => [item.key, item]))
  return (
    <div className='grid gap-6 lg:grid-cols-2'>
      <Panel
        title='Receita por mês'
        valueLabel='Receita (R$)'
        bars={toBars(byKey.get('revenueTrend'))}
        empty='Sem vendas no período.'
      />
      <Panel
        title='Ciclo de venda por mês'
        valueLabel='Dias'
        bars={toBars(byKey.get('cycleTrend'), SECONDS_PER_DAY)}
        empty='Nenhuma venda concluída no período.'
      />
    </div>
  )
}
