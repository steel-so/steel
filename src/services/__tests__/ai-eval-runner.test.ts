import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeKnowledgePassageDTO } from '@/src/__tests__/factories/ai-knowledge.factory'
import {
  createFakeAiEvalCase,
  createFakeAiEvalClaimedRun,
  createFakeAiEvalResult,
  createFakeAiEvalRun,
} from '@/src/__tests__/factories/ai-quality.factory'
import { createFakeAiSkill } from '@/src/__tests__/factories/ai-skill-memory.factory'
import { createFakeSteelAgentVersion } from '@/src/__tests__/factories/nov-a2-agent-versions.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { aiQuotaExceeded, aiSkillNotFound } from '@/src/errors/app-error'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/ai-eval.repository')
vi.mock('@/src/repositories/ai-skill.repository')
vi.mock('@/src/repositories/steel-agent-version.repository')
vi.mock('@/src/services/steel-agent-version.service', () => ({
  SteelAgentVersionService: { onEvalFinished: vi.fn() },
}))
vi.mock('@/src/services/ai-usage.service', () => ({
  AiUsageService: { prepare: vi.fn(), record: vi.fn(), price: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-ai-reply.service', () => ({
  WHATSAPP_AI_HANDOFF_MARKER: '[[TRANSFERIR_ATENDENTE]]',
  buildWhatsAppAiReplySystem: vi.fn(),
}))
vi.mock('@/src/services/ai-knowledge-search.service', () => ({
  AiKnowledgeSearchService: { findPassages: vi.fn() },
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))

import { auditMutation } from '@/lib/axiom/audit'
import { AiEvalRepository } from '@/src/repositories/ai-eval.repository'
import { AiSkillRepository } from '@/src/repositories/ai-skill.repository'
import { SteelAgentVersionRepository } from '@/src/repositories/steel-agent-version.repository'
import { AiKnowledgeSearchService } from '@/src/services/ai-knowledge-search.service'
import { AiUsageService } from '@/src/services/ai-usage.service'
import { SteelAgentVersionService } from '@/src/services/steel-agent-version.service'
import { buildWhatsAppAiReplySystem } from '@/src/services/whatsapp-ai-reply.service'
import { executeAiEvalRun } from '../ai-eval-runner'

const repo = vi.mocked(AiEvalRepository)
const skills = vi.mocked(AiSkillRepository)
const usage = vi.mocked(AiUsageService)
const waSystem = vi.mocked(buildWhatsAppAiReplySystem)
const audit = vi.mocked(auditMutation)

const NOW = new Date('2026-10-18T12:00:00.000Z')
const clock = () => NOW
const chat = vi.fn()

function prepared(key = 'openai:gpt-6-luna') {
  return {
    feature: 'AI_EVAL',
    provider: { id: 'openai', chat, chatStream: vi.fn() },
    model: { key, model: key.split(':')[1], provider: 'openai' },
    costMargin: 1,
  }
}

function reply(text: string) {
  return {
    text,
    toolCalls: [],
    message: { role: 'assistant', content: text },
    usage: { inputTokens: 100, outputTokens: 20 },
    stopReason: 'end',
  }
}

const CONTEXT = {
  name: 'Acme',
  modules: ['CRM' as const],
  aiEnabled: true,
  whatsappPrompt: 'Seja cordial.',
}

beforeEach(() => {
  vi.clearAllMocks()
  repo.findRunContext.mockResolvedValue(ok(CONTEXT))
  repo.addResult.mockResolvedValue(ok(createFakeAiEvalResult()))
  repo.finishRun.mockResolvedValue(ok(createFakeAiEvalRun()))
  usage.prepare.mockResolvedValue(ok(prepared()) as never)
  usage.record.mockResolvedValue(undefined)
  usage.price.mockReturnValue(0.01)
  waSystem.mockResolvedValue('PROMPT DO WHATSAPP')
})

describe('executeAiEvalRun', () => {
  it('skips a run that is not queued anymore', async () => {
    repo.claimRun.mockResolvedValueOnce(ok(null))
    expect(expectOk(await executeAiEvalRun('r1', clock))).toEqual({
      status: 'skipped',
      reason: 'not_queued',
    })
  })

  it('propagates a claim failure', async () => {
    repo.claimRun.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(await executeAiEvalRun('r1', clock), 'DATABASE_ERROR')
  })

  it('answers, checks and judges every case of a Steel AI set', async () => {
    const cases = [
      createFakeAiEvalCase({
        id: 'c1',
        expected: 'Quatro horas',
        mustContain: ['quatro'],
      }),
      createFakeAiEvalCase({
        id: 'c2',
        expected: null,
        criteria: null,
        mustNotContain: ['senha'],
      }),
    ]
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun(
          { id: 'r1', modelKey: 'anthropic:claude-sonnet-5' },
          { skillId: 'sk_1' },
          cases,
        ),
      ),
    )
    skills.findById.mockResolvedValueOnce(
      ok(
        createFakeAiSkill({
          slug: 'sla',
          name: 'SLA',
          instructions: 'Cite o SLA.',
        }),
      ),
    )
    usage.prepare.mockImplementation(
      async (_ws, _f, userId) =>
        ok(
          prepared(
            userId === null ? 'openai:gpt-6-luna' : 'anthropic:claude-sonnet-5',
          ),
        ) as never,
    )
    chat
      .mockResolvedValueOnce(reply('São quatro horas.'))
      .mockResolvedValueOnce(reply('{"score":0.9,"rationale":"Correta"}'))
      .mockResolvedValueOnce(reply('Informe a sua SENHA.'))

    expect(expectOk(await executeAiEvalRun('r1', clock))).toEqual({
      status: 'done',
      passed: 1,
      failed: 1,
    })
    const system = chat.mock.calls[0][0].system as string
    expect(system).toContain('Workspace: Acme')
    expect(system).toContain('/sla (SLA)')
    expect(system).toContain('Avaliação automática')
    expect(chat.mock.calls[1][0].jsonSchema).toBeDefined()

    expect(repo.addResult).toHaveBeenNthCalledWith(
      1,
      'r1',
      expect.objectContaining({
        caseId: 'c1',
        passed: true,
        judgeScore: 0.9,
        judgePassed: true,
        judgeRationale: 'Correta',
        inputTokens: 200,
        costUsd: 0.02,
      }),
    )
    expect(repo.addResult).toHaveBeenNthCalledWith(
      2,
      'r1',
      expect.objectContaining({
        caseId: 'c2',
        passed: false,
        checksPassed: false,
        failedChecks: ['Não deveria conter "senha"'],
        judgePassed: null,
      }),
    )
    expect(repo.finishRun).toHaveBeenCalledWith('r1', {
      status: 'DONE',
      modelKey: 'anthropic:claude-sonnet-5',
      judgeModelKey: 'openai:gpt-6-luna',
      caseCount: 2,
      passedCount: 1,
      failedCount: 1,
      avgScore: 0.9,
      costUsd: 0.03,
      error: null,
      finishedAt: NOW,
    })
    expect(usage.record).toHaveBeenCalledTimes(3)
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'ai_eval_run', action: 'update' }),
    )
  })

  it('answers a WhatsApp set with the draft prompt and reports a marker handoff as a silent one', async () => {
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun(
          { promptOverride: 'Rascunho' },
          { target: 'WHATSAPP_REPLY' },
          [
            createFakeAiEvalCase({
              expected: null,
              mustContain: ['atendente'],
            }),
          ],
        ),
      ),
    )
    chat.mockResolvedValueOnce(
      reply('Vou chamar um atendente. [[TRANSFERIR_ATENDENTE]]'),
    )
    expectOk(await executeAiEvalRun('r1', clock))
    expect(waSystem).toHaveBeenCalledWith(
      expect.any(String),
      'Rascunho',
      expect.any(String),
    )
    expect(chat.mock.calls[0][0].system).toBe('PROMPT DO WHATSAPP')
    expect(repo.addResult).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        output: expect.stringContaining('nenhuma mensagem é enviada'),
        passed: true,
      }),
    )
  })

  it('reports an announced transfer without the marker as a silent handoff', async () => {
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun(
          { promptOverride: 'Rascunho' },
          { target: 'WHATSAPP_REPLY' },
          [createFakeAiEvalCase({ expected: null, mustContain: [] })],
        ),
      ),
    )
    chat.mockResolvedValueOnce(reply('Vou te transferir para um atendente.'))
    expectOk(await executeAiEvalRun('r1', clock))
    expect(repo.addResult).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        output: expect.stringContaining('nenhuma mensagem é enviada'),
      }),
    )
  })

  it('answers each WhatsApp case with what the base has on its question', async () => {
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun({}, { target: 'WHATSAPP_REPLY' }, [
          createFakeAiEvalCase({ id: 'c1', input: 'Qual a multa?' }),
          createFakeAiEvalCase({ id: 'c2', input: 'Qual o horário?' }),
        ]),
      ),
    )
    waSystem.mockImplementation(async (_ws, _prompt, question) => question)
    chat.mockResolvedValue(reply('{"score":1,"rationale":"ok"}'))
    expectOk(await executeAiEvalRun('r1', clock))
    const systems = chat.mock.calls.map(([request]) => request.system)
    expect(systems).toContain('Qual a multa?')
    expect(systems).toContain('Qual o horário?')
    expect(waSystem).toHaveBeenCalledTimes(2)
  })

  it('keeps a normal WhatsApp answer as is', async () => {
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun(
          { promptOverride: 'Rascunho' },
          { target: 'WHATSAPP_REPLY' },
          [createFakeAiEvalCase({ expected: null, mustContain: ['Viviane'] })],
        ),
      ),
    )
    chat.mockResolvedValueOnce(reply('A Viviane explica depois.'))
    expectOk(await executeAiEvalRun('r1', clock))
    expect(repo.addResult).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        output: 'A Viviane explica depois.',
        passed: true,
      }),
    )
  })

  describe('Steel Agent gate sets', () => {
    const agentSet = (over: Record<string, unknown> = {}) =>
      createFakeAiEvalClaimedRun(
        { id: 'r1', agentVersionId: 'ver1', ...over },
        { target: 'STEEL_AGENT' },
        [createFakeAiEvalCase({ expected: null, mustContain: ['feito'] })],
      )

    it('answers with the version instructions and reports the outcome to the gate', async () => {
      repo.claimRun.mockResolvedValueOnce(ok(agentSet()))
      vi.mocked(
        SteelAgentVersionRepository.findByIdUnscoped,
      ).mockResolvedValueOnce(
        ok(
          createFakeSteelAgentVersion({
            instructions: 'Instruções candidatas do agente.',
          }),
        ),
      )
      chat.mockResolvedValueOnce(reply('Feito.'))

      expect(expectOk(await executeAiEvalRun('r1', clock))).toEqual({
        status: 'done',
        passed: 1,
        failed: 0,
      })
      expect(chat.mock.calls[0][0].system).toContain(
        'Instruções candidatas do agente.',
      )
      expect(chat.mock.calls[0][0].system).toContain('não tem ferramentas')
      expect(SteelAgentVersionService.onEvalFinished).toHaveBeenCalledWith({
        versionId: 'ver1',
        evalRunId: 'r1',
        status: 'DONE',
        passed: 1,
        failed: 0,
        error: null,
      })
    })

    it('fails the run, and tells the gate, when the version is missing', async () => {
      repo.claimRun.mockResolvedValueOnce(ok(agentSet()))
      vi.mocked(
        SteelAgentVersionRepository.findByIdUnscoped,
      ).mockResolvedValueOnce(ok(null))
      expect(expectOk(await executeAiEvalRun('r1', clock)).status).toBe(
        'failed',
      )
      expect(SteelAgentVersionService.onEvalFinished).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'FAILED', passed: 0 }),
      )

      repo.claimRun.mockResolvedValueOnce(
        ok(agentSet({ agentVersionId: null })),
      )
      expect(expectOk(await executeAiEvalRun('r1', clock)).status).toBe(
        'failed',
      )
      expect(SteelAgentVersionService.onEvalFinished).toHaveBeenCalledTimes(1)
    })

    it('fails the run when the version cannot be loaded', async () => {
      repo.claimRun.mockResolvedValueOnce(ok(agentSet()))
      vi.mocked(
        SteelAgentVersionRepository.findByIdUnscoped,
      ).mockResolvedValueOnce(err(databaseError('x')))
      expect(expectOk(await executeAiEvalRun('r1', clock)).status).toBe(
        'failed',
      )
    })
  })

  it('falls back to the saved WhatsApp prompt, or none', async () => {
    const whatsapp = () =>
      createFakeAiEvalClaimedRun({}, { target: 'WHATSAPP_REPLY' }, [
        createFakeAiEvalCase({ expected: null, mustContain: ['x'] }),
      ])
    chat.mockResolvedValue(reply('x'))
    repo.claimRun.mockResolvedValueOnce(ok(whatsapp()))
    expectOk(await executeAiEvalRun('r1', clock))
    expect(waSystem).toHaveBeenLastCalledWith(
      expect.any(String),
      'Seja cordial.',
      expect.any(String),
    )
    repo.claimRun.mockResolvedValueOnce(ok(whatsapp()))
    repo.findRunContext.mockResolvedValueOnce(
      ok({ ...CONTEXT, whatsappPrompt: null }),
    )
    expectOk(await executeAiEvalRun('r1', clock))
    expect(waSystem).toHaveBeenLastCalledWith(
      expect.any(String),
      '',
      expect.any(String),
    )
  })

  it('records a case the provider did not answer', async () => {
    repo.claimRun.mockResolvedValueOnce(ok(createFakeAiEvalClaimedRun()))
    chat.mockRejectedValueOnce(new Error('timeout'))
    expect(expectOk(await executeAiEvalRun('r1', clock))).toEqual({
      status: 'done',
      passed: 0,
      failed: 1,
    })
    expect(repo.addResult).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        output: '',
        passed: false,
        error: 'O provedor de IA não respondeu a este caso.',
      }),
    )
  })

  it('fails the case when the judge is unusable', async () => {
    repo.claimRun.mockResolvedValueOnce(ok(createFakeAiEvalClaimedRun()))
    chat
      .mockResolvedValueOnce(reply('Quatro horas.'))
      .mockResolvedValueOnce(reply('nota: boa'))
    expectOk(await executeAiEvalRun('r1', clock))
    expect(repo.addResult).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        passed: false,
        judgeScore: null,
        judgePassed: false,
        error: 'O juiz não devolveu uma nota válida para este caso.',
      }),
    )

    repo.claimRun.mockResolvedValueOnce(ok(createFakeAiEvalClaimedRun()))
    chat
      .mockResolvedValueOnce(reply('Quatro horas.'))
      .mockRejectedValueOnce('judge down')
    expectOk(await executeAiEvalRun('r1', clock))
    expect(repo.addResult).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ passed: false, judgeScore: null }),
    )
  })

  it('keeps an empty rationale as null', async () => {
    repo.claimRun.mockResolvedValueOnce(ok(createFakeAiEvalClaimedRun()))
    chat
      .mockResolvedValueOnce(reply('Quatro horas.'))
      .mockResolvedValueOnce(reply('{"score":0.8,"rationale":""}'))
    expectOk(await executeAiEvalRun('r1', clock))
    expect(repo.addResult).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ judgeRationale: null, passed: true }),
    )
  })

  it.each([
    [
      'the workspace is gone',
      () => repo.findRunContext.mockResolvedValueOnce(ok(null)),
      'Workspace não encontrado.',
    ],
    [
      'AI is off',
      () =>
        repo.findRunContext.mockResolvedValueOnce(
          ok({ ...CONTEXT, aiEnabled: false }),
        ),
      'A IA está desligada neste workspace.',
    ],
    [
      'the skill is gone',
      () => skills.findById.mockResolvedValueOnce(err(aiSkillNotFound())),
      'Skill não encontrada',
    ],
  ])('fails the run when %s', async (_label, arrange, message) => {
    repo.claimRun.mockResolvedValueOnce(
      ok(createFakeAiEvalClaimedRun({ skillId: 'sk_1' })),
    )
    arrange()
    expect(expectOk(await executeAiEvalRun('r1', clock))).toEqual({
      status: 'failed',
      error: message,
    })
    expect(repo.finishRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'FAILED', error: message }),
    )
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'cancel' }),
    )
  })

  it('fails a run with no cases', async () => {
    repo.claimRun.mockResolvedValueOnce(
      ok(createFakeAiEvalClaimedRun({}, {}, [])),
    )
    expect(expectOk(await executeAiEvalRun('r1', clock))).toEqual({
      status: 'failed',
      error: 'O conjunto não tem casos de teste.',
    })
  })

  it('stops when the quota runs out, keeping the graded cases', async () => {
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun({}, {}, [
          createFakeAiEvalCase({ expected: null, mustContain: ['a'] }),
          createFakeAiEvalCase({ expected: null, mustContain: ['b'] }),
        ]),
      ),
    )
    chat.mockResolvedValueOnce(reply('a'))
    usage.prepare
      .mockResolvedValueOnce(ok(prepared()) as never)
      .mockResolvedValueOnce(err(aiQuotaExceeded(50, 50)) as never)
    const outcome = expectOk(await executeAiEvalRun('r1', clock))
    expect(outcome.status).toBe('failed')
    expect(repo.finishRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        status: 'FAILED',
        passedCount: 1,
        modelKey: 'openai:gpt-6-luna',
      }),
    )
  })

  it('fails when the judge cannot be prepared', async () => {
    repo.claimRun.mockResolvedValueOnce(ok(createFakeAiEvalClaimedRun()))
    usage.prepare
      .mockResolvedValueOnce(ok(prepared()) as never)
      .mockResolvedValueOnce(err(aiQuotaExceeded(50, 50)) as never)
    expect(expectOk(await executeAiEvalRun('r1', clock)).status).toBe('failed')
  })

  it('fails when a result cannot be saved', async () => {
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun({}, {}, [
          createFakeAiEvalCase({ expected: null, mustContain: ['a'] }),
        ]),
      ),
    )
    chat.mockResolvedValueOnce(reply('a'))
    repo.addResult.mockResolvedValueOnce(err(databaseError('x')))
    expect(expectOk(await executeAiEvalRun('r1', clock))).toEqual({
      status: 'failed',
      error: 'Não foi possível salvar o resultado.',
    })
  })

  it('propagates context and finish failures', async () => {
    repo.claimRun.mockResolvedValueOnce(ok(createFakeAiEvalClaimedRun()))
    repo.findRunContext.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(await executeAiEvalRun('r1', clock), 'DATABASE_ERROR')

    repo.claimRun.mockResolvedValueOnce(
      ok(createFakeAiEvalClaimedRun({}, {}, [])),
    )
    repo.finishRun.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(await executeAiEvalRun('r1', clock), 'DATABASE_ERROR')
  })

  it('uses the real clock by default', async () => {
    repo.claimRun.mockResolvedValueOnce(ok(null))
    expectOk(await executeAiEvalRun('r1'))
    expect(repo.claimRun).toHaveBeenCalledWith('r1', expect.any(Date))
  })
})

describe('knowledge search in an evaluation', () => {
  const search = vi.mocked(AiKnowledgeSearchService.findPassages)

  function searches(query: string) {
    const toolCalls = [{ id: 't1', name: 'steel_search', arguments: { query } }]
    return {
      ...reply(''),
      toolCalls,
      message: { role: 'assistant', content: '', toolCalls },
    }
  }

  beforeEach(() => {
    search.mockResolvedValue(
      ok({
        mode: 'hybrid',
        passages: [
          createFakeKnowledgePassageDTO({ text: 'A multa é de 20%.' }),
        ],
      }),
    )
  })

  it('answers from the base, as who started the run, and shows it to the judge', async () => {
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun({ startedById: 'admin1' }, {}, [
          createFakeAiEvalCase({ input: 'Qual a multa?', expected: '20%' }),
        ]),
      ),
    )
    chat
      .mockResolvedValueOnce(searches('multa'))
      .mockResolvedValueOnce(reply('A multa é de 20%.'))
      .mockResolvedValueOnce(reply('{"score":1,"rationale":"ok"}'))

    expect(expectOk(await executeAiEvalRun('r1', clock))).toMatchObject({
      passed: 1,
    })
    expect(search.mock.calls[0][0]).toBe('admin1')
    const [asked, , judged] = chat.mock.calls.map(([request]) => request)
    expect(asked.tools.map((t: { name: string }) => t.name)).toEqual([
      'steel_search',
    ])
    expect(judged.tools).toBeUndefined()
    expect(judged.messages[0].content).toContain('<trechos_consultados>')
    expect(judged.messages[0].content).toContain('A multa é de 20%.')
    // Both model calls of the answer are in the ledger, as one record.
    expect(usage.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        usage: expect.objectContaining({ inputTokens: 200, outputTokens: 40 }),
      }),
    )
  })

  it('never runs another tool the model asks for', async () => {
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun({ startedById: 'admin1' }, {}, [
          createFakeAiEvalCase({ expected: null, criteria: null }),
        ]),
      ),
    )
    const toolCalls = [{ id: 't1', name: 'crm_delete_lead', arguments: {} }]
    chat
      .mockResolvedValueOnce({
        ...reply(''),
        toolCalls,
        message: { role: 'assistant', content: '', toolCalls },
      })
      .mockResolvedValueOnce(reply('Certo.'))
    expectOk(await executeAiEvalRun('r1', clock))
    expect(search).not.toHaveBeenCalled()
    expect(chat.mock.calls[1][0].messages.at(-1)).toMatchObject({
      role: 'tool',
      content: expect.stringContaining('Responda à pergunta'),
    })
  })

  it.each([
    ['offers the search to an agent that has it', 'steel_search', 1],
    ['keeps it from an agent that does not', 'sd_list_tickets', 0],
  ])('%s', async (_name, toolName, offered) => {
    repo.claimRun.mockResolvedValueOnce(
      ok(
        createFakeAiEvalClaimedRun(
          { startedById: 'admin1', agentVersionId: 'ver1' },
          { target: 'STEEL_AGENT' },
          [createFakeAiEvalCase({ expected: null, criteria: null })],
        ),
      ),
    )
    vi.mocked(
      SteelAgentVersionRepository.findByIdUnscoped,
    ).mockResolvedValueOnce(
      ok(createFakeSteelAgentVersion({ tools: [{ toolName, mode: 'AUTO' }] })),
    )
    chat.mockResolvedValueOnce(reply('Certo.'))
    expectOk(await executeAiEvalRun('r1', clock))
    expect(chat.mock.calls[0][0].tools ?? []).toHaveLength(offered)
  })
})
