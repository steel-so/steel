import {
  Document,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from '@react-pdf/renderer'
import { describeReportFilters } from '@/src/lib/crm-reports/export/summary'
import { formatReportValue } from '@/src/lib/crm-reports/format'
import type {
  ReportColumn,
  ReportKpi,
  ReportResult,
} from '@/src/lib/crm-reports/types'

/**
 * PDF of a report: title, filters, KPI cards and the table. Landscape A4,
 * Helvetica (embedded, no network). A table wider than a page is split into
 * column groups that repeat the first column, so nothing is cut or squeezed.
 */

export const PDF_COLUMNS_PER_TABLE = 7

const styles = StyleSheet.create({
  page: {
    paddingVertical: 32,
    paddingHorizontal: 36,
    fontSize: 8,
    fontFamily: 'Helvetica',
    color: '#18181b',
  },
  header: {
    borderBottomWidth: 2,
    borderBottomColor: '#2893cc',
    paddingBottom: 6,
    marginBottom: 10,
  },
  title: { fontSize: 18, fontFamily: 'Helvetica-Bold' },
  subtitle: { fontSize: 9, color: '#52525b', marginTop: 3 },
  section: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    marginTop: 12,
    marginBottom: 5,
  },
  filterLine: { flexDirection: 'row', marginBottom: 2 },
  filterLabel: { width: 90, color: '#71717a' },
  filterValue: { flex: 1 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  card: {
    width: '19%',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 4,
    padding: 6,
  },
  cardLabel: { fontSize: 7, color: '#71717a' },
  cardValue: { fontSize: 13, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  cardHint: { fontSize: 6.5, color: '#71717a', marginTop: 1 },
  headRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#a1a1aa',
    paddingBottom: 3,
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#f4f4f5',
    paddingVertical: 3,
  },
  headText: { fontSize: 7, color: '#52525b', fontFamily: 'Helvetica-Bold' },
  first: { flex: 2.2, paddingRight: 4 },
  cell: { flex: 1, paddingRight: 4 },
  right: { textAlign: 'right' },
  empty: { fontSize: 8, color: '#71717a' },
  footer: {
    position: 'absolute',
    bottom: 16,
    left: 36,
    right: 36,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 7,
    color: '#a1a1aa',
  },
})

/** First column plus up to `size - 1` others per table. */
export function splitColumns(
  columns: ReportColumn[],
  size = PDF_COLUMNS_PER_TABLE,
): ReportColumn[][] {
  const [first, ...rest] = columns
  if (!first) return []
  if (columns.length <= size) return [columns]
  const groups: ReportColumn[][] = []
  for (let i = 0; i < rest.length; i += size - 1) {
    groups.push([first, ...rest.slice(i, i + size - 1)])
  }
  return groups
}

function Card({ kpi }: { kpi: ReportKpi }) {
  return (
    <View style={styles.card} wrap={false}>
      <Text style={styles.cardLabel}>{kpi.label}</Text>
      <Text style={styles.cardValue}>
        {formatReportValue(kpi.value, kpi.format)}
      </Text>
      {kpi.hint ? <Text style={styles.cardHint}>{kpi.hint}</Text> : null}
    </View>
  )
}

function Table({
  columns,
  rows,
}: {
  columns: ReportColumn[]
  rows: Record<string, unknown>[]
}) {
  return (
    <View>
      <View style={styles.headRow} wrap={false}>
        {columns.map((column, i) => (
          <Text
            key={column.key}
            style={[
              styles.headText,
              i === 0 ? styles.first : styles.cell,
              i === 0 ? {} : styles.right,
            ]}
          >
            {column.label}
          </Text>
        ))}
      </View>
      {rows.map((row, r) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: rows have no stable id
          key={r}
          style={styles.row}
          wrap={false}
        >
          {columns.map((column, i) => (
            <Text
              key={column.key}
              style={[
                i === 0 ? styles.first : styles.cell,
                i === 0 ? {} : styles.right,
              ]}
            >
              {formatReportValue(row[column.key], column.format)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  )
}

export function ReportPdfDocument({
  result,
  names,
}: {
  result: ReportResult
  names?: Record<string, string>
}) {
  const filters = describeReportFilters(result.filters, names)
  const groups = splitColumns(result.columns)
  const generated = new Date(result.generatedAt).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
  })

  return (
    <Document title={result.title} author='Steel CRM'>
      <Page size='A4' orientation='landscape' style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.title}>{result.title}</Text>
          <Text style={styles.subtitle}>Gerado em {generated}</Text>
        </View>

        <Text style={styles.section}>Filtros</Text>
        {filters.map((line) => (
          <View key={line.label} style={styles.filterLine}>
            <Text style={styles.filterLabel}>{line.label}</Text>
            <Text style={styles.filterValue}>{line.value}</Text>
          </View>
        ))}

        {result.kpis.length > 0 ? (
          <>
            <Text style={styles.section}>Indicadores</Text>
            <View style={styles.cards}>
              {result.kpis.map((kpi) => (
                <Card key={kpi.key} kpi={kpi} />
              ))}
            </View>
          </>
        ) : null}

        {groups.length === 0 || result.rows.length === 0 ? (
          <>
            <Text style={styles.section}>Dados</Text>
            <Text style={styles.empty}>Nenhum dado no período.</Text>
          </>
        ) : (
          groups.map((columns, index) => (
            <View key={columns.map((c) => c.key).join('|')}>
              <Text style={styles.section}>
                {groups.length > 1
                  ? `Dados (parte ${index + 1} de ${groups.length})`
                  : 'Dados'}
              </Text>
              <Table columns={columns} rows={result.rows} />
            </View>
          ))
        )}

        <View style={styles.footer} fixed>
          <Text>{result.title} · Steel</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `${pageNumber}/${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  )
}

export async function reportToPdf(
  result: ReportResult,
  names?: Record<string, string>,
): Promise<Buffer> {
  return renderToBuffer(<ReportPdfDocument result={result} names={names} />)
}
