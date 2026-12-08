import {
  Calendar01Icon,
  CheckmarkCircle02Icon,
  Money03Icon,
  RepeatIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { CrmMetricCard } from '@/app/_components/crm/section/crm-metric-card'
import type { ReportKpi } from '@/src/lib/crm-reports/types'
import { formatReportValue } from './format'

type IconType = Parameters<typeof CrmMetricCard>[0]['icon']

const SECTIONS: {
  title: string
  icon: IconType
  keys: string[]
}[] = [
  {
    title: 'Tempos',
    icon: Calendar01Icon,
    keys: [
      'leadResponseTime',
      'userFirstResponse',
      'userResponseTime',
      'captureToFirstContact',
      'captureToProposal',
      'captureToClose',
      'salesCycle',
    ],
  },
  {
    title: 'Resultados',
    icon: CheckmarkCircle02Icon,
    keys: ['leadsCaptured', 'conversionRate', 'salesCount'],
  },
  {
    title: 'Receita',
    icon: Money03Icon,
    keys: ['totalRevenue', 'averageTicket', 'newMrr'],
  },
  {
    title: 'Recorrência e metas',
    icon: RepeatIcon,
    keys: ['mrr', 'arr', 'goalAttainment'],
  },
]

export function SalesKpiCards({ kpis }: { kpis: ReportKpi[] }) {
  const byKey = new Map(kpis.map((kpi) => [kpi.key, kpi]))

  return (
    <div className='space-y-5'>
      {SECTIONS.map((section) => (
        <section
          key={section.title}
          aria-label={section.title}
          className='space-y-2'
        >
          <h2 className='font-semibold text-muted-foreground text-xs uppercase tracking-wide'>
            {section.title}
          </h2>
          <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
            {section.keys.map((key) => {
              const kpi = byKey.get(key)
              if (!kpi) return null
              const median = byKey.get(`${key}Median`)
              return (
                <div key={key} title={kpi.hint} data-kpi={key}>
                  <CrmMetricCard
                    icon={section.icon}
                    label={kpi.label}
                    value={formatReportValue(kpi.value, kpi.format)}
                    hint={
                      median
                        ? `Mediana: ${formatReportValue(median.value, median.format)}`
                        : undefined
                    }
                  />
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
