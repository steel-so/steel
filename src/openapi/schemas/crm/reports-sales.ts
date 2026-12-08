import { z } from 'zod'
import { dto } from '../../common'

/** Query and DTOs of "Desempenho comercial" (`src/services/crm-report-sales.service.ts`). */

const csv = (description: string, example: string) =>
  z.string().optional().meta({ description, example })

export const SalesReportQuery = z.object({
  from: z.string().optional().meta({
    description:
      'Início do período: `YYYY-MM-DD` (dia civil em São Paulo) ou instante ISO. Padrão: 30 dias antes do fim.',
    example: '2026-12-01',
  }),
  to: z.string().optional().meta({
    description:
      'Fim do período: `YYYY-MM-DD` (inclusive) ou instante ISO (exclusivo). Padrão: agora.',
    example: '2026-12-31',
  }),
  campaignIds: csv('IDs de campanha, separados por vírgula.', 'c1,c2'),
  origins: csv(
    'Origens do lead (`source`), separadas por vírgula.',
    'WhatsApp,Indicação',
  ),
  productIds: csv('IDs de produto, separados por vírgula.', 'p1'),
  segments: csv('Segmentos do lead, separados por vírgula.', 'Saúde'),
  channels: csv('Canais de contato: `EMAIL`, `WHATSAPP`.', 'WHATSAPP'),
  userIds: csv('IDs de usuário (responsável), separados por vírgula.', 'u1,u2'),
  teamIds: csv(
    'IDs de equipe; restringe aos membros. Com `userIds`, vale a interseção.',
    't1',
  ),
  stages: csv('Etapas atuais do lead, separadas por vírgula.', 'PROPOSAL_SENT'),
  temperatures: csv('Temperaturas: `COLD`, `WARM`, `HOT`.', 'HOT'),
  states: csv('UFs do lead, separadas por vírgula.', 'SP,RJ'),
  customerStatus: csv(
    'Status do cliente para o MRR/ARR: `ACTIVE`, `INACTIVE`.',
    'ACTIVE',
  ),
})

const Format = z.enum([
  'text',
  'int',
  'percent',
  'currency',
  'duration',
  'date',
])

const Column = z.object({ key: z.string(), label: z.string(), format: Format })

const Table = z.object({
  columns: z.array(Column),
  rows: z.array(z.record(z.string(), z.unknown())),
})

export const SalesPerformanceDTO = dto(
  'CrmSalesPerformanceReport',
  z.object({
    id: z.literal('sales-performance'),
    title: z.string(),
    generatedAt: z.iso.datetime(),
    filters: z.record(z.string(), z.unknown()).meta({
      description: 'Filtros aplicados (datas em ISO).',
    }),
    kpis: z
      .array(
        z.object({
          key: z.string(),
          label: z.string(),
          value: z.number().nullable().meta({
            description:
              'Durações em segundos; moeda em BRL; percentuais como razão de 0 a 1 (0,25 = 25%); `null` = sem dados.',
          }),
          format: Format,
          hint: z.string().optional().meta({
            description:
              'Definição da métrica: numerador, denominador e datas usadas.',
          }),
        }),
      )
      .meta({
        description:
          'Cada duração vem com o par `<chave>` (média) e `<chave>Median` (mediana).',
      }),
    columns: z
      .array(Column)
      .meta({ description: 'Colunas da tabela individual.' }),
    rows: z.array(z.record(z.string(), z.unknown())).meta({
      description:
        'Linhas da tabela individual (uma por vendedor visível), já ranqueadas.',
    }),
    series: z
      .array(
        z.object({
          key: z.string(),
          label: z.string(),
          format: Format,
          points: z.array(z.object({ label: z.string(), value: z.number() })),
        }),
      )
      .optional()
      .meta({
        description:
          'Séries: `funnel`, `cycleTrend` (ciclo por mês), `revenueTrend` (receita por mês) e `conversionByStage`.',
      }),
    tables: z.object({
      individual: Table,
      team: Table.meta({
        description: 'Vazia para quem não vê equipes (ver `scope.seesTeams`).',
      }),
      funnel: Table.meta({
        description:
          'Conversão por etapa do funil (dez etapas), do histórico de eventos de etapa.',
      }),
    }),
    scope: z.object({
      isManager: z.boolean(),
      seesEveryone: z.boolean().meta({
        description:
          '`false` para um membro com visibilidade `OWN`: só a própria linha e os próprios números.',
      }),
      seesTeams: z.boolean(),
    }),
    truncated: z.array(z.string()).meta({
      description:
        'Conjuntos que bateram o limite de linhas e podem estar incompletos.',
    }),
  }),
)
