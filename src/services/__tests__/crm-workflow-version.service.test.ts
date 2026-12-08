import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-workflow.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/lib/crm-workflow/version-diff', () => ({
  diffDefinitions: vi.fn(),
}))
vi.mock('@/src/mappers/crm-workflow.mapper', () => ({
  parseCrmWorkflowDefinition: vi.fn((definition: unknown) => ({
    parsed: definition,
  })),
  toCrmWorkflowVersionDTO: vi.fn((row: { id: string }) => ({ dto: row.id })),
}))

import { auditMutation } from '@/lib/axiom/audit'
import { diffDefinitions } from '@/src/lib/crm-workflow/version-diff'
import {
  CrmWorkflowRepository,
  CrmWorkflowVersionRepository as Versions,
} from '@/src/repositories/crm-workflow.repository'
import { assertModuleMember } from '../authz'
import { CrmWorkflowVersionService as Service } from '../crm-workflow-version.service'

const workflow = (over: Record<string, unknown> = {}) =>
  ({
    id: 'wf1',
    workspaceId: 'w1',
    deletedAt: null,
    status: 'ACTIVE',
    ...over,
  }) as never
const version = (id: string, over: Record<string, unknown> = {}) =>
  ({ id, version: 3, definition: { id }, ...over }) as never
const dbErr = () => err(databaseError('x'))

describe('CrmWorkflowVersionService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    vi.mocked(CrmWorkflowRepository.findById).mockResolvedValue(ok(workflow()))
    vi.mocked(Versions.findInWorkflow).mockImplementation(
      async (_wf, id) => ok(version(id)) as never,
    )
  })

  describe.each([
    ['list', () => Service.list('u', 'w1', 'wf1')],
    ['get', () => Service.get('u', 'w1', 'wf1', 'v1')],
    ['diff', () => Service.diff('u', 'w1', 'wf1', 'v1', 'v2')],
    ['restore', () => Service.restore('u', 'w1', 'wf1', 'v1')],
  ])('%s guards', (_name, call) => {
    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await call(), 'FORBIDDEN')
    })

    it('propagates a repository error for the workflow', async () => {
      vi.mocked(CrmWorkflowRepository.findById).mockResolvedValue(dbErr())
      expectErr(await call(), 'DATABASE_ERROR')
    })

    it.each([
      ['missing', null],
      ['of another workspace', workflow({ workspaceId: 'other' })],
      ['deleted', workflow({ deletedAt: new Date() })],
    ])('treats a workflow %s as not found', async (_label, value) => {
      vi.mocked(CrmWorkflowRepository.findById).mockResolvedValue(
        ok(value) as never,
      )
      expectErr(await call(), 'CRM_WORKFLOW_NOT_FOUND')
    })
  })

  describe('list', () => {
    it('maps the versions', async () => {
      vi.mocked(Versions.listByWorkflow).mockResolvedValue(
        ok([version('v1'), version('v2')]),
      )
      expect(expectOk(await Service.list('u', 'w1', 'wf1'))).toEqual([
        { dto: 'v1' },
        { dto: 'v2' },
      ])
    })

    it('propagates a list error', async () => {
      vi.mocked(Versions.listByWorkflow).mockResolvedValue(dbErr())
      expectErr(await Service.list('u', 'w1', 'wf1'), 'DATABASE_ERROR')
    })
  })

  describe('get', () => {
    it('returns the version dto', async () => {
      expect(expectOk(await Service.get('u', 'w1', 'wf1', 'v1'))).toEqual({
        dto: 'v1',
      })
    })

    it('fails for an unknown version and propagates errors', async () => {
      vi.mocked(Versions.findInWorkflow).mockResolvedValueOnce(ok(null))
      expectErr(
        await Service.get('u', 'w1', 'wf1', 'v1'),
        'CRM_WORKFLOW_VERSION_NOT_FOUND',
      )
      vi.mocked(Versions.findInWorkflow).mockResolvedValueOnce(dbErr())
      expectErr(await Service.get('u', 'w1', 'wf1', 'v1'), 'DATABASE_ERROR')
    })
  })

  describe('diff', () => {
    it('diffs the parsed definitions', async () => {
      vi.mocked(diffDefinitions).mockReturnValue({ added: [] } as never)
      expect(
        expectOk(await Service.diff('u', 'w1', 'wf1', 'v1', 'v2')),
      ).toEqual({ added: [] })
      expect(diffDefinitions).toHaveBeenCalledWith(
        { parsed: { id: 'v1' } },
        { parsed: { id: 'v2' } },
      )
    })

    it('fails when either version is missing', async () => {
      vi.mocked(Versions.findInWorkflow).mockImplementation(
        async (_wf, id) => (id === 'v1' ? ok(null) : ok(version(id))) as never,
      )
      expectErr(
        await Service.diff('u', 'w1', 'wf1', 'v1', 'v2'),
        'CRM_WORKFLOW_VERSION_NOT_FOUND',
      )
      vi.mocked(Versions.findInWorkflow).mockImplementation(
        async (_wf, id) => (id === 'v2' ? ok(null) : ok(version(id))) as never,
      )
      expectErr(
        await Service.diff('u', 'w1', 'wf1', 'v1', 'v2'),
        'CRM_WORKFLOW_VERSION_NOT_FOUND',
      )
    })
  })

  describe('restore', () => {
    it('refuses canceled workflows', async () => {
      vi.mocked(CrmWorkflowRepository.findById).mockResolvedValue(
        ok(workflow({ status: 'CANCELED' })),
      )
      expectErr(
        await Service.restore('u', 'w1', 'wf1', 'v1'),
        'CRM_WORKFLOW_CANCELED',
      )
    })

    it('fails for an unknown source version', async () => {
      vi.mocked(Versions.findInWorkflow).mockResolvedValue(ok(null))
      expectErr(
        await Service.restore('u', 'w1', 'wf1', 'v1'),
        'CRM_WORKFLOW_VERSION_NOT_FOUND',
      )
    })

    it('propagates restore errors and an empty restore', async () => {
      vi.mocked(Versions.restoreIntoDraft).mockResolvedValueOnce(dbErr())
      expectErr(await Service.restore('u', 'w1', 'wf1', 'v1'), 'DATABASE_ERROR')
      vi.mocked(Versions.restoreIntoDraft).mockResolvedValueOnce(ok(null))
      expectErr(
        await Service.restore('u', 'w1', 'wf1', 'v1'),
        'CRM_WORKFLOW_VERSION_NOT_FOUND',
      )
      expect(CrmWorkflowRepository.update).not.toHaveBeenCalled()
    })

    it('restores into the draft and audits', async () => {
      vi.mocked(Versions.restoreIntoDraft).mockResolvedValue(
        ok(version('draft')),
      )
      expect(expectOk(await Service.restore('u', 'w1', 'wf1', 'v1'))).toEqual({
        dto: 'draft',
      })
      expect(CrmWorkflowRepository.update).toHaveBeenCalledWith('wf1', {
        updatedById: 'u',
      })
      expect(auditMutation).toHaveBeenCalledWith(
        expect.objectContaining({
          meta: { lifecycle: 'restore-version', fromVersion: 3 },
        }),
      )
    })
  })
})
