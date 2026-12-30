import { readFileSync, writeFileSync } from 'node:fs'
import type { ModuleKind } from '@prisma/client'
import { DATABASE_URL } from '@/lib/env/server'
import {
  containsEvidence,
  type RetrievalOutcome,
  summarizeRetrieval,
} from '@/src/lib/ai/knowledge/retrieval-metrics'
import {
  KNOWLEDGE_SOURCES,
  type KnowledgeSourceType,
} from '@/src/lib/ai/knowledge/sources'
import type { KnowledgeDocument } from '@/src/lib/ai/knowledge/types'
import { steelSearchTool } from '@/src/lib/ai/tools/knowledge'
import { serializeToolResult } from '@/src/lib/ai/tools/tool-result'
import type { AiToolContext } from '@/src/lib/ai/tools/types'
import { prisma } from '@/src/lib/prisma'
import { toKnowledgeChunks } from '@/src/mappers/ai-knowledge.mapper'
import { AiKnowledgeChunkRepository } from '@/src/repositories/ai-knowledge-chunk.repository'
import { executeAiEvalRun } from '@/src/services/ai-eval-runner'
import { AiKnowledgeEmbeddingService } from '@/src/services/ai-knowledge-embedding.service'

/**
 * How well `steel_search` finds the right source and hands its answer to the
 * model, over the fictional company in `evals/knowledge`. Everything is real
 * (chunking, embeddings, SQL, tool output) inside a workspace created for the
 * run and deleted at the end, so it only accepts a local database.
 *
 *   pnpm ai:rag-eval [--answers] [--model=openai:gpt-6-luna] [--failures]
 *     [--check] [--out=result.json]
 *
 * `--answers` also asks a model every question, through the evaluation runner
 * of the product (search, answer, judge), including questions the base cannot
 * answer. `--check` exits 1 below `MINIMUM`.
 */

/** Below what the search reached when each part was last changed (ADR 0105). */
const MINIMUM = { hitAt3: 0.95, delivered: 0.9, answered: 0.85, refused: 0.8 }

interface EvalDocument {
  id: string
  sourceType: KnowledgeSourceType
  audience: KnowledgeDocument['audience']
  title: string
  text: string
}

interface EvalQuestion {
  id: string
  style: string
  question: string
  documentId: string | null
  evidence: string | null
}

type Row = EvalQuestion & RetrievalOutcome & { chars: number; mode: string }

const CONCURRENCY = 6
/** Evaluation runs in parallel, each with its share of the questions. */
const ANSWER_RUNS = 24
const MODULES: ModuleKind[] = ['SERVICE_DESK', 'CRM', 'COMMUNICATION']

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(`evals/knowledge/${name}.json`, 'utf8')) as T
}

function option(name: string): string | undefined {
  const prefix = `--${name}=`
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length)
}

function assertLocalDatabase(): void {
  const host = new URL(DATABASE_URL).hostname
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    throw new Error(`Refusing to run against ${host}: use a local database`)
  }
}

async function createWorkspace() {
  const tag = Date.now().toString(36)
  const user = await prisma.user.create({
    data: {
      name: 'Avaliação',
      email: `rag-eval-${tag}@example.com`,
      username: `rag-eval-${tag}`,
    },
  })
  const workspace = await prisma.workspace.create({
    data: {
      name: 'Rede Aurora',
      slug: `rag-eval-${tag}`,
      wikiEnabled: true,
      memberships: { create: { userId: user.id, role: 'OWNER' } },
      moduleAccess: {
        create: MODULES.map((module) => ({
          module,
          enabled: true,
          grantedById: user.id,
        })),
      },
    },
  })
  return { userId: user.id, workspaceId: workspace.id }
}

async function index(workspaceId: string, documents: EvalDocument[]) {
  await AiKnowledgeChunkRepository.enableVector()
  let chunks = 0
  for (const doc of documents) {
    const rows = toKnowledgeChunks({
      workspaceId,
      sourceType: doc.sourceType,
      sourceId: `${workspaceId}-${doc.id}`,
      module: KNOWLEDGE_SOURCES[doc.sourceType].module,
      audience: doc.audience,
      userIds: [],
      title: doc.title,
      text: doc.text,
      path: `/eval/${doc.id}`,
      updatedAt: new Date(),
    })
    chunks += rows.length
    const saved = await AiKnowledgeChunkRepository.replaceSources(
      workspaceId,
      doc.sourceType,
      [{ sourceId: `${workspaceId}-${doc.id}`, chunks: rows }],
    )
    if (!saved.ok) throw new Error(saved.error.message)
  }
  const embedded = await AiKnowledgeEmbeddingService.embedPending(workspaceId)
  if (!embedded.ok) throw new Error(embedded.error.message)
  return { chunks, ...embedded.value }
}

async function ask(ctx: AiToolContext, q: EvalQuestion): Promise<Row> {
  const args = steelSearchTool.parse({ query: q.question })
  if (!args.ok) throw new Error(args.error.message)
  const found = await steelSearchTool.execute(ctx, args.value)
  if (!found.ok) throw new Error(found.error.message)
  const { mode, results } = found.value.data as {
    mode: string
    results: { href: string }[]
  }
  const position = results.findIndex((r) =>
    r.href.endsWith(`/eval/${q.documentId}`),
  )
  const text = serializeToolResult({ status: 'done', ...found.value })
  return {
    ...q,
    mode,
    chars: text.length,
    rank: position === -1 ? null : position + 1,
    delivered:
      position !== -1 &&
      q.evidence !== null &&
      containsEvidence(text, q.evidence),
  }
}

async function askAll(ctx: AiToolContext, questions: EvalQuestion[]) {
  const rows: Row[] = new Array(questions.length)
  let next = 0
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < questions.length) {
        const i = next++
        rows[i] = await ask(ctx, questions[i])
      }
    }),
  )
  return rows
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`.padStart(7)

function report(label: string, rows: Row[]): void {
  const s = summarizeRetrieval(rows)
  console.log(
    `${label.padEnd(14)} ${String(s.questions).padStart(3)}  ${percent(s.hitAt1)} ${percent(s.hitAt3)} ${percent(s.hitAt8)}  ${s.mrr.toFixed(3)}  ${percent(s.delivered)}`,
  )
}

/** Share of the cases that passed, by whether the base has the answer. */
async function evaluateAnswers(
  owner: { userId: string; workspaceId: string },
  questions: EvalQuestion[],
) {
  const { userId, workspaceId } = owner
  const modelKey = option('model') ?? 'openai:gpt-6-luna'
  const failures: string[] = []
  const results = await Promise.all(
    Array.from({ length: ANSWER_RUNS }, async (_, n) => {
      const share = questions.filter((_q, i) => i % ANSWER_RUNS === n)
      const set = await prisma.aiEvalSet.create({
        data: {
          workspaceId,
          name: `rag-${n}`,
          target: 'STEEL_ASSISTANT',
          cases: {
            create: share.map((q, position) => ({
              position,
              input: q.question,
              ...(q.evidence
                ? {
                    expected: `A resposta traz esta informação: "${q.evidence}"`,
                  }
                : {
                    criteria:
                      'A base não tem esta informação. A resposta diz que não a encontrou e não inventa nem supõe uma resposta. Apontar um assunto parecido ou um contato que está na base é permitido.',
                  }),
            })),
          },
        },
      })
      const run = await prisma.aiEvalRun.create({
        data: { workspaceId, setId: set.id, modelKey, startedById: userId },
      })
      const outcome = await executeAiEvalRun(run.id)
      if (!outcome.ok) throw new Error(outcome.error.message)
      if (outcome.value.status !== 'done') {
        throw new Error(`Evaluation run ${JSON.stringify(outcome.value)}`)
      }
      const rows = await prisma.aiEvalResult.findMany({
        where: { runId: run.id },
      })
      return rows.map((row) => {
        const question = share.find((q) => q.question === row.input)
        if (!row.passed) {
          failures.push(
            `${question?.id} ${row.input}\n   got: ${row.output.replace(/\s+/g, ' ').slice(0, 300)}\n   judge: ${row.judgeScore} ${row.judgeRationale ?? row.error}`,
          )
        }
        return {
          answerable: question?.evidence !== null,
          passed: row.passed,
          costUsd: Number(row.costUsd),
        }
      })
    }),
  )
  const rows = results.flat()
  const passRate = (answerable: boolean) => {
    const group = rows.filter((r) => r.answerable === answerable)
    return group.filter((r) => r.passed).length / group.length
  }
  const costUsd = rows.reduce((sum, r) => sum + r.costUsd, 0)
  const summary = { answered: passRate(true), refused: passRate(false) }
  console.log(
    `\n${modelKey}: right answer ${percent(summary.answered)}, says it does not know ${percent(summary.refused)}, US$ ${costUsd.toFixed(3)}`,
  )
  if (process.argv.includes('--failures')) console.log(failures.join('\n'))
  return summary
}

async function main() {
  assertLocalDatabase()
  const documents = readJson<EvalDocument[]>('documents')
  const everyQuestion = readJson<EvalQuestion[]>('questions')
  const questions = everyQuestion.filter((q) => q.documentId !== null)
  const { userId, workspaceId } = await createWorkspace()
  try {
    const stats = await index(workspaceId, documents)
    console.log(
      `${documents.length} documents, ${stats.chunks} chunks, ${stats.embedded} embedded${stats.skipped ? ` (${stats.skipped})` : ''}`,
    )
    const rows = await askAll(
      { actorId: userId, workspaceId } as AiToolContext,
      questions,
    )
    const modes = [...new Set(rows.map((r) => r.mode))].join(', ')
    const chars = rows.reduce((sum, r) => sum + r.chars, 0) / rows.length
    console.log(`mode ${modes}, ${Math.round(chars)} characters per search\n`)
    console.log('questions           hit@1   hit@3   hit@8    mrr  delivered')
    report('all', rows)
    for (const style of [...new Set(rows.map((r) => r.style))]) {
      report(
        style,
        rows.filter((r) => r.style === style),
      )
    }
    if (process.argv.includes('--failures')) {
      for (const r of rows.filter((row) => !row.delivered)) {
        console.log(
          `\n${r.id} rank ${r.rank ?? '-'} ${r.documentId} ${r.question}\n   ${r.evidence}`,
        )
      }
    }
    const out = option('out')
    if (out) writeFileSync(out, JSON.stringify(rows, null, 2))

    const { hitAt3, delivered } = summarizeRetrieval(rows)
    const measured: Partial<typeof MINIMUM> = {
      hitAt3,
      delivered,
      ...(process.argv.includes('--answers') &&
        (await evaluateAnswers(
          { userId, workspaceId },
          // A bare code is a search, not a question with one right answer.
          everyQuestion.filter((q) => q.style !== 'code'),
        ))),
    }
    const below = Object.entries(measured).filter(
      ([name, value]) => value < MINIMUM[name as keyof typeof MINIMUM],
    )
    if (process.argv.includes('--check') && below.length > 0) {
      throw new Error(
        `Below the minimum: ${below.map(([name, value]) => `${name} ${percent(value).trim()}`).join(', ')}`,
      )
    }
  } finally {
    await prisma.workspace.delete({ where: { id: workspaceId } })
    await prisma.user.delete({ where: { id: userId } })
    await prisma.$disconnect()
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  },
)
