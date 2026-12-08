import { describe, expect, it } from 'vitest'
import { CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES } from '@/src/lib/crm-workflow/triggers'
import { triggerTypeToDto, triggerTypeToPrisma } from '../crm-workflow.mapper'

describe('system trigger enum mapping', () => {
  it('maps each kind to its UPPER_SNAKE enum value and back', () => {
    for (const kind of CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES) {
      const prisma = triggerTypeToPrisma(kind)
      expect(prisma).toBe(kind.toUpperCase().replaceAll('-', '_'))
      expect(triggerTypeToDto(prisma)).toBe(kind)
    }
  })

  it('keeps the legacy mapping untouched', () => {
    expect(triggerTypeToPrisma('record-is-created')).toBe('RECORD_IS_CREATED')
    expect(triggerTypeToDto('NEWSLETTER_LINK_CLICKED')).toBe(
      'newsletter-link-clicked',
    )
  })
})
