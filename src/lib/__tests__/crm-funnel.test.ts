import { describe, expect, it } from 'vitest'
import {
  CRM_LEAD_AUTOMATION_EVENTS,
  CRM_LEAD_OPEN_STAGE_VALUES,
  CRM_LEAD_STAGE_LABELS,
  CRM_LEAD_STAGES,
  canCloseLeadWonFrom,
  isClosedLeadStage,
  isStageAfter,
  isStageAtLeast,
  leadStageIndex,
} from '../crm-funnel'

describe('funnel constants', () => {
  it('should list the ten stages in funnel order', () => {
    expect(CRM_LEAD_STAGES).toEqual([
      'RECEIVED',
      'QUALIFIED',
      'IN_SERVICE',
      'DEMO_SCHEDULED',
      'DEMO_DONE',
      'PROPOSAL_SENT',
      'NEGOTIATION',
      'AWAITING_APPROVAL',
      'WON',
      'LOST',
    ])
  })

  it('should label every stage in pt-BR', () => {
    expect(Object.keys(CRM_LEAD_STAGE_LABELS)).toEqual([...CRM_LEAD_STAGES])
    expect(CRM_LEAD_STAGE_LABELS.RECEIVED).toBe('Lead recebido')
    expect(CRM_LEAD_STAGE_LABELS.WON).toBe('Venda realizada')
    expect(CRM_LEAD_STAGE_LABELS.LOST).toBe('Venda perdida')
  })

  it('should keep the open stages as everything but WON and LOST', () => {
    expect(CRM_LEAD_OPEN_STAGE_VALUES).toEqual(
      CRM_LEAD_STAGES.filter((stage) => !isClosedLeadStage(stage)),
    )
  })

  it('should expose the nine automation events', () => {
    expect(CRM_LEAD_AUTOMATION_EVENTS).toHaveLength(9)
    expect(new Set(CRM_LEAD_AUTOMATION_EVENTS).size).toBe(9)
  })
})

describe('funnel helpers', () => {
  it('should index stages by position', () => {
    expect(leadStageIndex('RECEIVED')).toBe(0)
    expect(leadStageIndex('LOST')).toBe(9)
  })

  it('should tell closed stages apart', () => {
    expect(isClosedLeadStage('WON')).toBe(true)
    expect(isClosedLeadStage('LOST')).toBe(true)
    expect(isClosedLeadStage('AWAITING_APPROVAL')).toBe(false)
  })

  it('should compare stages strictly with isStageAfter', () => {
    expect(isStageAfter('IN_SERVICE', 'QUALIFIED')).toBe(true)
    expect(isStageAfter('QUALIFIED', 'QUALIFIED')).toBe(false)
    expect(isStageAfter('RECEIVED', 'QUALIFIED')).toBe(false)
  })

  it('should compare stages inclusively with isStageAtLeast', () => {
    expect(isStageAtLeast('QUALIFIED', 'QUALIFIED')).toBe(true)
    expect(isStageAtLeast('RECEIVED', 'QUALIFIED')).toBe(false)
  })

  it('should allow closing as won from the proposal stage until approval', () => {
    expect(canCloseLeadWonFrom('DEMO_DONE')).toBe(false)
    expect(canCloseLeadWonFrom('PROPOSAL_SENT')).toBe(true)
    expect(canCloseLeadWonFrom('NEGOTIATION')).toBe(true)
    expect(canCloseLeadWonFrom('AWAITING_APPROVAL')).toBe(true)
    expect(canCloseLeadWonFrom('WON')).toBe(false)
    expect(canCloseLeadWonFrom('LOST')).toBe(false)
  })
})
