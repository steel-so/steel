import type { AiEvalCase, AiSkill, ModuleKind, Prisma } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { appError } from '@/src/errors/app-error'
import {
  AI_EVAL_JUDGE_SYSTEM,
  averageScore,
  buildJudgePrompt,
  caseVerdict,
  needsJudge,
  parseJudgeOutput,
  runTextChecks,
} from '@/src/lib/ai/eval-grading'
import { STEEL_SEARCH_TOOL_NAME } from '@/src/lib/ai/knowledge/citations'
import { buildSteelAiSystemPrompt } from '@/src/lib/ai/steel-ai-prompt'
import { runToolLoop } from '@/src/lib/ai/tool-loop'
import { steelSearchTool } from '@/src/lib/ai/tools/knowledge'
import { runTool, toToolSpecs } from '@/src/lib/ai/tools/registry'
import type { AiUsageTokens } from '@/src/lib/ai/types'
import { err, ok, type Result } from '@/src/lib/result'
import { buildSteelAgentSystemPrompt } from '@/src/lib/steel-agents/prompt'
import { replyHandsOffSilently } from '@/src/lib/whatsapp/ai-handoff'
import {
  type AiEvalClaimedRun,
  AiEvalRepository,
  type AiEvalResultData,
} from '@/src/repositories/ai-eval.repository'
import { AiSkillRepository } from '@/src/repositories/ai-skill.repository'
import { SteelAgentVersionRepository } from '@/src/repositories/steel-agent-version.repository'
import { AI_EVAL_JUDGE_JSON_SCHEMA } from '@/src/schemas/ai-eval.schema'
import { AiUsageService, type PreparedAiCall } from './ai-usage.service'
import { SteelAgentVersionService } from './steel-agent-version.service'
import {
  buildWhatsAppAiReplySystem,
  WHATSAPP_AI_HANDOFF_MARKER,
} from './whatsapp-ai-reply.service'

/** Output cap of an evaluated answer and of the judge. */
const ANSWER_MAX_TOKENS = 1200
const JUDGE_MAX_TOKENS = 400
/** Consulted passages the judge reads next to the answer. */
const JUDGE_CONSULTED_CHARS = 20_000
/** What a silent handoff (ADR 0075) shows in place of the discarded text. */
const SILENT_HANDOFF_OUTPUT =
  '[Transferência silenciosa: a conversa vai para um atendente e nenhuma mensagem é enviada ao cliente]'
const EVAL_TIMEZONE = 'America/Sao_Paulo'

/** Model calls of one answer; the last one can only answer. */
const ANSWER_MAX_ROUNDS = 4

const SEARCH_ONLY_SECTION =
  'Avaliação automática: nesta conversa a sua única ferramenta é steel_search, que busca na base de conhecimento do workspace. Consulte-a sempre que a pergunta puder ser respondida por ela. Você não tem acesso aos outros dados do workspace: quando a resposta depender deles, diga como encontraria a informação em vez de inventar.'
const NO_TOOLS_SECTION =
  'Avaliação automática: nesta conversa você não tem ferramentas nem acesso aos dados do workspace. Responda só com o que sabe e com as instruções acima; quando a resposta depender de dados reais, diga como encontraria a informação em vez de inventar.'

export type AiEvalRunOutcome =
  | { status: 'skipped'; reason: 'not_queued' }
  | { status: 'done'; passed: number; failed: number }
  | { status: 'failed'; error: string }

interface CallOutcome {
  text: string
  usage: AiUsageTokens
  costUsd: number
  /** Knowledge base results the model read; '' = none. */
  consulted: string
}

interface Totals {
  passed: number
  failed: number
  graded: number
  scores: (number | null)[]
  costUsd: number
}

function skillSection(skill: AiSkill): string {
  return `Skill invocada pelo usuário: /${skill.slug} (${skill.name}). Siga estas instruções nesta resposta:\n${skill.instructions}`
}

interface AnswerSetup {
  system: string
  /** User the knowledge search runs as; `null` = no search. */
  searchAs: string | null
}

function limitsSection(searchAs: string | null): string {
  return searchAs ? SEARCH_ONLY_SECTION : NO_TOOLS_SECTION
}

function versionMaySearch(tools: Prisma.JsonValue): boolean {
  return (
    Array.isArray(tools) &&
    tools.some(
      (tool) =>
        tool !== null &&
        typeof tool === 'object' &&
        !Array.isArray(tool) &&
        tool.toolName === STEEL_SEARCH_TOOL_NAME,
    )
  )
}

/** STEEL_AGENT sets: the instructions of the version under evaluation. */
async function agentVersionSystem(
  run: AiEvalClaimedRun,
  context: { name: string; modules: ModuleKind[] },
  now: Date,
): Promise<Result<AnswerSetup>> {
  const version = run.agentVersionId
    ? await SteelAgentVersionRepository.findByIdUnscoped(run.agentVersionId)
    : ok(null)
  if (!version.ok) return version
  if (!version.value) {
    return err(
      appError(
        'STEEL_AGENT_VERSION_NOT_FOUND',
        'Esta avaliação não está ligada a uma versão de agente.',
      ),
    )
  }
  const searchAs = versionMaySearch(version.value.tools)
    ? run.startedById
    : null
  return ok({
    searchAs,
    system: `${buildSteelAgentSystemPrompt({
      agentName: 'Agente em avaliação',
      instructions: version.value.instructions,
      workspaceName: context.name,
      ownerName: 'Avaliação automática',
      now,
      timezone: EVAL_TIMEZONE,
      modules: context.modules,
    })}\n\n${limitsSection(searchAs)}`,
  })
}

async function answerSetupFor(
  run: AiEvalClaimedRun,
  context: {
    name: string
    modules: ModuleKind[]
    whatsappPrompt: string | null
  },
  now: Date,
  question: string,
): Promise<Result<AnswerSetup>> {
  if (run.set.target === 'WHATSAPP_REPLY') {
    return ok({
      searchAs: null,
      system: await buildWhatsAppAiReplySystem(
        run.workspaceId,
        run.promptOverride ?? context.whatsappPrompt ?? '',
        question,
      ),
    })
  }
  if (run.set.target === 'STEEL_AGENT') {
    return agentVersionSystem(run, context, now)
  }
  const skillId = run.skillId ?? run.set.skillId
  let skill: AiSkill | null = null
  if (skillId) {
    const found = await AiSkillRepository.findById(skillId, run.workspaceId)
    if (!found.ok) return found
    skill = found.value
  }
  return ok({
    searchAs: run.startedById,
    system: buildSteelAiSystemPrompt({
      userName: 'Avaliação automática',
      workspaceName: context.name,
      now,
      timezone: EVAL_TIMEZONE,
      modules: context.modules,
      mode: 'EXPLORE',
      sections: [
        skill ? skillSection(skill) : '',
        limitsSection(run.startedById),
      ],
    }),
  })
}

/**
 * One answer or grade, its usage recorded as AI_EVAL; never throws. With
 * `searchAs`, the model may consult the knowledge base before answering.
 */
async function call(
  prepared: PreparedAiCall,
  run: AiEvalClaimedRun,
  request: {
    system: string
    content: string
    maxTokens: number
    json?: boolean
    searchAs?: string | null
  },
): Promise<CallOutcome | null> {
  const usage: AiUsageTokens = { inputTokens: 0, outputTokens: 0 }
  const consulted: string[] = []
  const { searchAs } = request
  try {
    const { text } = await runToolLoop({
      call: prepared,
      messages: [{ role: 'user', content: request.content }],
      usage,
      maxRounds: searchAs ? ANSWER_MAX_ROUNDS : 1,
      prepare: () => ({
        system: request.system,
        ...(searchAs && { tools: toToolSpecs([steelSearchTool]) }),
      }),
      ask: (ask) =>
        prepared.provider.chat({
          ...ask,
          maxTokens: request.maxTokens,
          ...(request.json && {
            jsonSchema: {
              name: 'avaliacao',
              schema: AI_EVAL_JUDGE_JSON_SCHEMA as unknown as Record<
                string,
                unknown
              >,
            },
          }),
        }),
      execute: async (toolCall, { forceText }) => {
        if (!searchAs || forceText || toolCall.name !== steelSearchTool.name) {
          return JSON.stringify({ error: 'Responda à pergunta' })
        }
        const result = await runTool(
          steelSearchTool,
          {
            workspaceId: run.workspaceId,
            actorId: searchAs,
            source: 'assistant',
          },
          toolCall.arguments,
        )
        consulted.push(result.content)
        return result.content
      },
    })
    await AiUsageService.record(prepared, {
      workspaceId: run.workspaceId,
      userId: run.startedById,
      usage,
    })
    return {
      text,
      usage,
      costUsd: AiUsageService.price(prepared, usage),
      consulted: consulted.join('\n\n').slice(0, JUDGE_CONSULTED_CHARS),
    }
  } catch (error) {
    logger.error(
      'ai.eval_provider_failed',
      logFields(
        {
          component: 'AiEvalRunner',
          workspaceId: run.workspaceId,
          message: error instanceof Error ? error.message : String(error),
        },
        { runId: run.id, model: prepared.model.key },
      ),
    )
    return null
  }
}

async function gradeCase(
  run: AiEvalClaimedRun,
  testCase: AiEvalCase,
  answerer: PreparedAiCall,
  judge: PreparedAiCall | null,
  setup: AnswerSetup,
): Promise<AiEvalResultData> {
  const base = {
    caseId: testCase.id,
    input: testCase.input,
    judgeScore: null,
    judgePassed: null,
    judgeRationale: null,
  }
  const answer = await call(answerer, run, {
    ...setup,
    content: testCase.input,
    maxTokens: ANSWER_MAX_TOKENS,
  })
  if (!answer) {
    return {
      ...base,
      output: '',
      passed: false,
      checksPassed: false,
      failedChecks: [],
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      error: 'O provedor de IA não respondeu a este caso.',
    }
  }
  // ADR 0075: the real flow discards the text of a handoff and sends nothing,
  // so the evaluation judges what the customer would actually get.
  const output =
    run.set.target === 'WHATSAPP_REPLY' && replyHandsOffSilently(answer.text)
      ? SILENT_HANDOFF_OUTPUT
      : answer.text.replaceAll(WHATSAPP_AI_HANDOFF_MARKER, '').trim()
  const failedChecks = runTextChecks(
    output,
    testCase.mustContain,
    testCase.mustNotContain,
  )
  let inputTokens = answer.usage.inputTokens
  let outputTokens = answer.usage.outputTokens
  let costUsd = answer.costUsd
  let judgeScore: number | null = null
  let judgeRationale: string | null = null
  let error: string | null = null
  const judged = needsJudge(testCase)
  if (judged) {
    const verdict = judge
      ? await call(judge, run, {
          system: AI_EVAL_JUDGE_SYSTEM,
          content: buildJudgePrompt({
            question: testCase.input,
            answer: output,
            expected: testCase.expected,
            criteria: testCase.criteria,
            consulted: answer.consulted,
          }),
          maxTokens: JUDGE_MAX_TOKENS,
          json: true,
        })
      : null
    const parsed = verdict ? parseJudgeOutput(verdict.text) : null
    if (verdict) {
      inputTokens += verdict.usage.inputTokens
      outputTokens += verdict.usage.outputTokens
      costUsd += verdict.costUsd
    }
    if (parsed) {
      judgeScore = parsed.score
      judgeRationale = parsed.rationale || null
    } else {
      error = 'O juiz não devolveu uma nota válida para este caso.'
    }
  }
  const { passed, judgePassed } = caseVerdict({
    failedChecks,
    judged,
    judgeScore,
  })
  return {
    ...base,
    output,
    passed,
    checksPassed: failedChecks.length === 0,
    failedChecks,
    judgeScore,
    judgePassed,
    judgeRationale,
    inputTokens,
    outputTokens,
    costUsd,
    error,
  }
}

async function finish(
  run: AiEvalClaimedRun,
  totals: Totals,
  extra: {
    status: 'DONE' | 'FAILED'
    modelKey: string | null
    judgeModelKey: string | null
    error: string | null
  },
  now: () => Date,
): Promise<Result<AiEvalRunOutcome>> {
  const saved = await AiEvalRepository.finishRun(run.id, {
    status: extra.status,
    modelKey: extra.modelKey,
    judgeModelKey: extra.judgeModelKey,
    caseCount: Math.max(run.caseCount, totals.graded),
    passedCount: totals.passed,
    failedCount: totals.failed,
    avgScore: averageScore(totals.scores),
    costUsd: totals.costUsd,
    error: extra.error,
    finishedAt: now(),
  })
  if (!saved.ok) return saved
  auditMutation({
    entity: 'ai_eval_run',
    action: extra.status === 'DONE' ? 'update' : 'cancel',
    actorId: null,
    targetId: run.id,
    meta: {
      workspaceId: run.workspaceId,
      setId: run.setId,
      status: extra.status,
      passed: totals.passed,
      failed: totals.failed,
    },
  })
  logger.info(
    'ai.eval_run_finished',
    logFields(
      { component: 'AiEvalRunner', workspaceId: run.workspaceId },
      {
        runId: run.id,
        status: extra.status,
        passed: totals.passed,
        failed: totals.failed,
        costUsd: totals.costUsd,
        model: extra.modelKey,
      },
    ),
  )
  if (run.agentVersionId) {
    await SteelAgentVersionService.onEvalFinished({
      versionId: run.agentVersionId,
      evalRunId: run.id,
      status: extra.status,
      passed: totals.passed,
      failed: totals.failed,
      error: extra.error,
    })
  }
  return ok(
    extra.status === 'DONE'
      ? { status: 'done', passed: totals.passed, failed: totals.failed }
      : { status: 'failed', error: extra.error ?? '' },
  )
}

/**
 * Worker side of an eval run (queue `ai-eval`, ADR 0039): claims the run,
 * answers every case with the requested model (the knowledge search is its
 * only tool, when the target has it), applies the text
 * checks, asks the judge for a 0..1 score when the case has an expected
 * answer or criteria, and closes the run. Usage goes to the ledger as
 * `AI_EVAL`; the quota is re-checked before every case, so a quota reached
 * mid-run ends it as FAILED with the cases graded so far.
 */
export async function executeAiEvalRun(
  runId: string,
  now: () => Date = () => new Date(),
): Promise<Result<AiEvalRunOutcome>> {
  const claimed = await AiEvalRepository.claimRun(runId, now())
  if (!claimed.ok) return claimed
  const run = claimed.value
  if (!run) return ok({ status: 'skipped', reason: 'not_queued' })

  const totals: Totals = {
    passed: 0,
    failed: 0,
    graded: 0,
    scores: [],
    costUsd: 0,
  }
  const fail = (error: string, modelKey: string | null = run.modelKey) =>
    finish(
      run,
      totals,
      { status: 'FAILED', modelKey, judgeModelKey: null, error },
      now,
    )

  const context = await AiEvalRepository.findRunContext(run.workspaceId)
  if (!context.ok) return context
  if (!context.value) return fail('Workspace não encontrado.')
  if (!context.value.aiEnabled) {
    return fail('A IA está desligada neste workspace.')
  }
  if (run.set.cases.length === 0) {
    return fail('O conjunto não tem casos de teste.')
  }

  // The WhatsApp prompt carries what the knowledge base has on the question,
  // so each case has its own; the other targets share one.
  const perCase = run.set.target === 'WHATSAPP_REPLY'
  let setup = await answerSetupFor(
    run,
    context.value,
    now(),
    run.set.cases[0].input,
  )
  if (!setup.ok) return fail(setup.error.message)

  let modelKey = run.modelKey
  let judgeModelKey: string | null = null
  for (const [i, testCase] of run.set.cases.entries()) {
    if (perCase && i > 0) {
      setup = await answerSetupFor(run, context.value, now(), testCase.input)
      if (!setup.ok) return fail(setup.error.message, modelKey)
    }
    const answerer = await AiUsageService.prepare(
      run.workspaceId,
      'AI_EVAL',
      run.startedById,
      [run.modelKey],
    )
    if (!answerer.ok) return fail(answerer.error.message, modelKey)
    modelKey = answerer.value.model.key
    let judge: PreparedAiCall | null = null
    if (needsJudge(testCase)) {
      const prepared = await AiUsageService.prepare(
        run.workspaceId,
        'AI_EVAL',
        null,
      )
      if (!prepared.ok) return fail(prepared.error.message, modelKey)
      judge = prepared.value
      judgeModelKey = prepared.value.model.key
    }

    const result = await gradeCase(
      run,
      testCase,
      answerer.value,
      judge,
      setup.value,
    )
    const saved = await AiEvalRepository.addResult(run.id, result)
    if (!saved.ok) return fail('Não foi possível salvar o resultado.', modelKey)
    totals.graded += 1
    totals.costUsd += result.costUsd
    totals.scores.push(result.judgeScore)
    if (result.passed) totals.passed += 1
    else totals.failed += 1
  }

  return finish(
    run,
    totals,
    { status: 'DONE', modelKey, judgeModelKey, error: null },
    now,
  )
}
