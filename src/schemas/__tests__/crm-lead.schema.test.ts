import { describe, expect, it } from 'vitest'
import { CRM_LEAD_STAGES } from '@/src/lib/crm-funnel'
import { CRM_OPPORTUNITY_LOSS_REASONS } from '@/src/lib/crm-opportunity-loss-reason'
import {
  CloseCrmLeadLostSchema,
  CloseCrmLeadWonSchema,
  CreateCrmLeadProposalSchema,
  CreateCrmLeadRoutingRuleSchema,
  CreateCrmLeadSchema,
  CreateCrmLeadScoringRuleSchema,
  ListCrmLeadsSchema,
  MoveCrmLeadStageSchema,
  RegisterCrmLeadContactAttemptSchema,
  RegisterCrmLeadMeetingSchema,
  RegisterCrmLeadProposalPresentationSchema,
  ReopenCrmLeadSchema,
  ReorderCrmLeadsSchema,
  SetCrmLeadInterestProductsSchema,
  UpdateCrmLeadRoutingRuleSchema,
  UpdateCrmLeadSchema,
  UpdateCrmLeadScoringRuleSchema,
  UpsertCrmLeadQualificationSchema,
} from '../crm-lead.schema'

describe('CreateCrmLeadSchema', () => {
  it('should default phones to empty', () => {
    const result = CreateCrmLeadSchema.safeParse({
      name: 'Jane',
      emails: ['jane@x.com'],
      source: 'WhatsApp',
    })
    expect(result.success).toBe(true)
    expect(result.data?.phones).toEqual([])
  })

  it('should reject when name is missing', () => {
    expect(CreateCrmLeadSchema.safeParse({}).success).toBe(false)
  })

  it('should reject when source is missing', () => {
    const result = CreateCrmLeadSchema.safeParse({
      name: 'Jane',
      emails: ['jane@x.com'],
    })
    expect(result.success).toBe(false)
  })

  it('should reject when neither email nor phone is provided', () => {
    const result = CreateCrmLeadSchema.safeParse({
      name: 'Jane',
      source: 'WhatsApp',
    })
    expect(result.success).toBe(false)
  })

  it('should accept phone-only with no email', () => {
    const result = CreateCrmLeadSchema.safeParse({
      name: 'Jane',
      phones: ['+5511999999999'],
      source: 'WhatsApp',
    })
    expect(result.success).toBe(true)
  })
})

describe('UpdateCrmLeadSchema', () => {
  it('should leave emails undefined when omitted', () => {
    const result = UpdateCrmLeadSchema.safeParse({ name: 'Jane' })
    expect(result.data?.emails).toBeUndefined()
  })
})

describe('ReorderCrmLeadsSchema', () => {
  it('should reject an empty orderedIds array', () => {
    expect(ReorderCrmLeadsSchema.safeParse({ orderedIds: [] }).success).toBe(
      false,
    )
  })
})

describe('RegisterCrmLeadContactAttemptSchema', () => {
  it('should default outcome to ATTEMPTED and fill occurredAt', () => {
    const result = RegisterCrmLeadContactAttemptSchema.safeParse({
      contactedWith: 'Maria',
      channel: 'WHATSAPP',
    })
    expect(result.success).toBe(true)
    expect(result.data?.outcome).toBe('ATTEMPTED')
    expect(result.data?.occurredAt).toBeInstanceOf(Date)
  })

  it('should reject an invalid channel', () => {
    expect(
      RegisterCrmLeadContactAttemptSchema.safeParse({
        contactedWith: 'Maria',
        channel: 'CARRIER_PIGEON',
      }).success,
    ).toBe(false)
  })
})

describe('SetCrmLeadInterestProductsSchema', () => {
  it('should reject an empty productIds array', () => {
    expect(
      SetCrmLeadInterestProductsSchema.safeParse({ productIds: [] }).success,
    ).toBe(false)
  })
})

describe('UpsertCrmLeadQualificationSchema', () => {
  it('should require decisionMakerName and decisionMakerRole', () => {
    expect(
      UpsertCrmLeadQualificationSchema.safeParse({
        decisionMakerName: 'Carlos',
      }).success,
    ).toBe(false)
  })

  it('should accept a full valid payload', () => {
    expect(
      UpsertCrmLeadQualificationSchema.safeParse({
        decisionMakerName: 'Carlos',
        decisionMakerRole: 'CTO',
      }).success,
    ).toBe(true)
  })
})

describe('RegisterCrmLeadMeetingSchema', () => {
  it('should require interestDetails and identifiedNeed', () => {
    expect(
      RegisterCrmLeadMeetingSchema.safeParse({
        scheduledAt: new Date().toISOString(),
        format: 'ONLINE',
      }).success,
    ).toBe(false)
  })
})

describe('CreateCrmLeadProposalSchema', () => {
  it('should require a name', () => {
    expect(CreateCrmLeadProposalSchema.safeParse({}).success).toBe(false)
  })
})

describe('RegisterCrmLeadProposalPresentationSchema', () => {
  it('should default interactionsCount to 0', () => {
    const result = RegisterCrmLeadProposalPresentationSchema.safeParse({
      presentedAt: new Date().toISOString(),
      format: 'ONLINE',
      amount: 1500,
      interestLevel: 'HIGH',
    })
    expect(result.success).toBe(true)
    expect(result.data?.interactionsCount).toBe(0)
  })

  it('should reject a negative amount', () => {
    expect(
      RegisterCrmLeadProposalPresentationSchema.safeParse({
        presentedAt: new Date().toISOString(),
        format: 'ONLINE',
        amount: -1,
        interestLevel: 'HIGH',
      }).success,
    ).toBe(false)
  })
})

describe('CloseCrmLeadWonSchema', () => {
  it('should require contractSignedConfirmed to be exactly true', () => {
    expect(
      CloseCrmLeadWonSchema.safeParse({
        contractSignedAt: new Date().toISOString(),
        billingType: 'MONTHLY',
        closedAmount: 1000,
        contractSignedConfirmed: false,
      }).success,
    ).toBe(false)
  })

  it('should accept a full valid payload', () => {
    expect(
      CloseCrmLeadWonSchema.safeParse({
        contractSignedAt: new Date().toISOString(),
        billingType: 'MONTHLY',
        closedAmount: 1000,
        contractSignedConfirmed: true,
      }).success,
    ).toBe(true)
  })
})

describe('CloseCrmLeadLostSchema', () => {
  it('should require a loss reason', () => {
    expect(CloseCrmLeadLostSchema.safeParse({}).success).toBe(false)
  })

  it.each(CRM_OPPORTUNITY_LOSS_REASONS)(
    'should accept the reason %s',
    (lossReason) => {
      expect(CloseCrmLeadLostSchema.safeParse({ lossReason }).success).toBe(
        true,
      )
    },
  )

  it('should reject the old free text and unknown reasons', () => {
    expect(
      CloseCrmLeadLostSchema.safeParse({ lostReason: 'Preço' }).success,
    ).toBe(false)
    expect(
      CloseCrmLeadLostSchema.safeParse({ lossReason: 'Preço' }).success,
    ).toBe(false)
  })

  it('should trim the detail, cap it and coerce the resume date', () => {
    const parsed = CloseCrmLeadLostSchema.safeParse({
      lossReason: 'PROJECT_POSTPONED',
      lossDetail: '  volta em março  ',
      lossResumeAt: '2027-03-01',
    })
    expect(parsed.data?.lossDetail).toBe('volta em março')
    expect(parsed.data?.lossResumeAt).toBeInstanceOf(Date)
    expect(
      CloseCrmLeadLostSchema.safeParse({
        lossReason: 'PRICE',
        lossDetail: 'x'.repeat(1001),
      }).success,
    ).toBe(false)
  })
})

describe('CreateCrmLeadScoringRuleSchema', () => {
  it('should apply defaults', () => {
    const result = CreateCrmLeadScoringRuleSchema.safeParse({
      field: 'email',
      operator: 'is_not_empty',
    })
    expect(result.success).toBe(true)
    expect(result.data?.points).toBe(0)
    expect(result.data?.active).toBe(true)
  })

  it('should reject an invalid field', () => {
    const result = CreateCrmLeadScoringRuleSchema.safeParse({
      field: 'invalid',
      operator: 'equals',
    })
    expect(result.success).toBe(false)
  })
})

describe('UpdateCrmLeadScoringRuleSchema', () => {
  it('should leave active undefined when omitted', () => {
    const result = UpdateCrmLeadScoringRuleSchema.safeParse({ points: 10 })
    expect(result.data?.active).toBeUndefined()
  })
})

describe('CreateCrmLeadRoutingRuleSchema', () => {
  it('should require an ownerId', () => {
    expect(
      CreateCrmLeadRoutingRuleSchema.safeParse({
        field: 'source',
        operator: 'equals',
        value: 'ads',
      }).success,
    ).toBe(false)
  })

  it('should accept a full valid payload', () => {
    expect(
      CreateCrmLeadRoutingRuleSchema.safeParse({
        field: 'source',
        operator: 'equals',
        value: 'ads',
        ownerId: 'u1',
      }).success,
    ).toBe(true)
  })
})

describe('UpdateCrmLeadRoutingRuleSchema', () => {
  it('should accept an empty payload', () => {
    expect(UpdateCrmLeadRoutingRuleSchema.safeParse({}).success).toBe(true)
  })
})

describe('ReopenCrmLeadSchema', () => {
  it('should require a non-blank reason', () => {
    expect(ReopenCrmLeadSchema.safeParse({}).success).toBe(false)
    expect(ReopenCrmLeadSchema.safeParse({ reason: '   ' }).success).toBe(false)
  })

  it('should trim the reason', () => {
    const result = ReopenCrmLeadSchema.safeParse({
      reason: '  Cliente voltou a responder  ',
    })
    expect(result.success).toBe(true)
    expect(result.data?.reason).toBe('Cliente voltou a responder')
  })

  it('should reject a reason longer than 1000 characters', () => {
    expect(
      ReopenCrmLeadSchema.safeParse({ reason: 'x'.repeat(1001) }).success,
    ).toBe(false)
  })
})

describe('MoveCrmLeadStageSchema', () => {
  it('should accept every funnel stage', () => {
    for (const stage of [
      'RECEIVED',
      'QUALIFIED',
      'IN_SERVICE',
      'DEMO_SCHEDULED',
      'DEMO_DONE',
      'PROPOSAL_SENT',
      'NEGOTIATION',
      'AWAITING_APPROVAL',
      'WON',
    ]) {
      expect(MoveCrmLeadStageSchema.safeParse({ stage }).success).toBe(true)
    }
  })

  it('should require the loss reason to move to LOST', () => {
    expect(MoveCrmLeadStageSchema.safeParse({ stage: 'LOST' }).success).toBe(
      false,
    )
    expect(
      MoveCrmLeadStageSchema.safeParse({ stage: 'LOST', lossReason: 'PRICE' })
        .success,
    ).toBe(true)
  })

  it('should reject the retired stages', () => {
    for (const stage of ['IN_CONTACT', 'OPPORTUNITY', 'PROPOSAL', 'CLOSED']) {
      expect(MoveCrmLeadStageSchema.safeParse({ stage }).success).toBe(false)
    }
  })

  it('should trim the loss detail and cap it at 1000 characters', () => {
    const parsed = MoveCrmLeadStageSchema.safeParse({
      stage: 'LOST',
      lossReason: 'PRICE',
      lossDetail: '  Caro  ',
    })
    expect(parsed.data?.lossDetail).toBe('Caro')
    expect(
      MoveCrmLeadStageSchema.safeParse({
        stage: 'LOST',
        lossReason: 'PRICE',
        lossDetail: 'x'.repeat(1001),
      }).success,
    ).toBe(false)
  })
})

describe('ListCrmLeadsSchema', () => {
  it('accepts every funnel stage, an owner and a day window', () => {
    for (const stage of CRM_LEAD_STAGES) {
      expect(ListCrmLeadsSchema.safeParse({ stage }).success).toBe(true)
    }
    expect(
      ListCrmLeadsSchema.safeParse({
        stage: 'WON',
        ownerId: 'user-1',
        from: '2026-12-01',
        to: '2026-12-31',
      }).success,
    ).toBe(true)
  })

  it('accepts no filter at all', () => {
    expect(ListCrmLeadsSchema.safeParse({}).success).toBe(true)
  })

  it('rejects an unknown stage', () => {
    expect(ListCrmLeadsSchema.safeParse({ stage: 'NOPE' }).success).toBe(false)
  })

  it('rejects an empty or oversized owner id', () => {
    expect(ListCrmLeadsSchema.safeParse({ ownerId: '' }).success).toBe(false)
    expect(
      ListCrmLeadsSchema.safeParse({ ownerId: 'x'.repeat(65) }).success,
    ).toBe(false)
  })

  it('rejects dates that are not real civil days', () => {
    expect(ListCrmLeadsSchema.safeParse({ from: '2026-02-30' }).success).toBe(
      false,
    )
    expect(ListCrmLeadsSchema.safeParse({ to: '01/12/2026' }).success).toBe(
      false,
    )
  })

  it('rejects a window that ends before it starts', () => {
    expect(
      ListCrmLeadsSchema.safeParse({ from: '2026-12-31', to: '2026-12-01' })
        .success,
    ).toBe(false)
    expect(
      ListCrmLeadsSchema.safeParse({ from: '2026-12-01', to: '2026-12-01' })
        .success,
    ).toBe(true)
  })
})
