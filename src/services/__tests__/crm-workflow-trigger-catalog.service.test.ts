import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { forbidden } from '@/src/errors'
import { CRM_WORKFLOW_TRIGGER_REGISTRY } from '@/src/lib/crm-workflow/triggers'
import { err, ok } from '@/src/lib/result'

vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))

import { assertModuleMember } from '../authz'
import { CrmWorkflowTriggerCatalogService } from '../crm-workflow-trigger-catalog.service'

describe('CrmWorkflowTriggerCatalogService.list', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the registry for a CRM member', async () => {
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    const result = await CrmWorkflowTriggerCatalogService.list('u1', 'w1')
    expect(expectOk(result)).toBe(CRM_WORKFLOW_TRIGGER_REGISTRY)
    expect(assertModuleMember).toHaveBeenCalledWith('u1', 'w1', 'CRM', {
      resource: 'workflows',
      action: 'VIEW',
    })
  })

  it('propagates the authorization failure', async () => {
    vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
    expectErr(
      await CrmWorkflowTriggerCatalogService.list('u1', 'w1'),
      'FORBIDDEN',
    )
  })
})
