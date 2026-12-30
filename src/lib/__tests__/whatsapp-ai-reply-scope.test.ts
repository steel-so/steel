import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ZAP_TOOL_OPTIONS } from '@/app/_components/settings/ai-actions-form'
import { createFakeSdContact } from '@/src/__tests__/factories/sd-contact.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { ZAP_TOOL_NAMES } from '@/src/lib/ai-actions/zap-tools'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/services/ai-action.service')
vi.mock('@/src/services/sd-contact.service')

import { AiActionService } from '@/src/services/ai-action.service'
import { SdContactService } from '@/src/services/sd-contact.service'
import { scopeZapToolArgs, scopeZapToolSpec } from '../whatsapp/ai-reply-scope'

const CUSTOMER = { waId: '5511988887777', name: 'Ana' }
const CTX = {
  workspaceId: 'ws1',
  actorId: 'admin1',
  source: 'whatsapp' as const,
  conversationId: 'conv1',
}
const describeConnector = vi.mocked(AiActionService.describe)
const findContact = vi.mocked(SdContactService.findByChannel)

const param = (name: string) => ({ name, description: name, required: true })

beforeEach(() => {
  findContact.mockResolvedValue(ok(null))
  describeConnector.mockResolvedValue(
    ok({
      params: [
        param('orderId'),
        param('contactPhone'),
        param('conversationId'),
      ],
    } as never),
  )
})

describe('scopeZapToolArgs()', () => {
  it('should open the ticket for the contact of the conversation', async () => {
    findContact.mockResolvedValue(
      ok({
        ...createFakeSdContact(),
        id: 'ct1',
        customers: [{ id: 'cus1', kind: 'CLIENT' }],
      } as never),
    )
    const args = expectOk(
      await scopeZapToolArgs(
        'sd_create_ticket',
        CTX,
        {
          practice: 'CHANGE',
          title: 'Sem internet',
          description: 'Caiu hoje',
          contact: 'Outro cliente',
          customer: 'Outra empresa',
          requester: 'ceo@empresa.com',
          assignee: 'me',
          customFields: { vip: true },
        },
        CUSTOMER,
      ),
    )
    expect(args).toEqual({
      practice: 'INCIDENT',
      title: 'Sem internet',
      description: 'Caiu hoje\n\nContato do WhatsApp: Ana (+5511988887777)',
      contact: 'ct1',
      customer: 'cus1',
    })
    expect(findContact).toHaveBeenCalledWith('ws1', {
      whatsapp: CUSTOMER.waId,
    })
  })

  it('should name nobody when the number is not a known contact', async () => {
    const args = expectOk(
      await scopeZapToolArgs(
        'sd_create_ticket',
        CTX,
        { practice: 'SERVICE_REQUEST', title: 'Senha', contact: 'Outro' },
        CUSTOMER,
      ),
    )
    expect(args).not.toHaveProperty('contact')
    expect(args).toHaveProperty('practice', 'SERVICE_REQUEST')
  })

  it('should create the lead with the phone of the conversation', async () => {
    const lead = { name: 'Ana', phones: ['5511900000000'], source: 'Apollo' }
    expect(
      expectOk(await scopeZapToolArgs('crm_create_lead', CTX, lead, CUSTOMER)),
    ).toEqual({ name: 'Ana', phones: [CUSTOMER.waId], source: 'WhatsApp' })
    // A contact Meta reports without a phone.
    expect(
      expectOk(
        await scopeZapToolArgs('crm_create_lead', CTX, lead, {
          waId: 'BR.123',
          name: null,
        }),
      ),
    ).toHaveProperty('phones', [])
  })

  it.each(['act_lookup', 'act_run'])(
    'should fill the identity parameters of %s on the server',
    async (toolName) => {
      const args = expectOk(
        await scopeZapToolArgs(
          toolName,
          CTX,
          {
            connector: 'pedido',
            params: {
              orderId: '42',
              contactPhone: '5511900000000',
              conversationId: 'conv-of-someone-else',
            },
          },
          CUSTOMER,
        ),
      )
      expect(args).toEqual({
        connector: 'pedido',
        params: {
          orderId: '42',
          contactPhone: CUSTOMER.waId,
          conversationId: 'conv1',
        },
      })
    },
  )

  it('should leave the phone out when the server does not know it', async () => {
    const args = expectOk(
      await scopeZapToolArgs(
        'act_lookup',
        CTX,
        { connector: 'pedido', params: { contactPhone: '5511900000000' } },
        { waId: 'BR.123', name: null },
      ),
    )
    expect(args.params).toEqual({ conversationId: 'conv1' })
  })

  it('should stop when the connector cannot be read', async () => {
    describeConnector.mockResolvedValue(err(notFound('Conector')))
    expectErr(
      await scopeZapToolArgs('act_run', CTX, { connector: 'x' }, CUSTOMER),
      'RESOURCE_NOT_FOUND',
    )
  })
})

describe('scopeZapToolSpec()', () => {
  it('should hide what the server fills in', () => {
    const spec = scopeZapToolSpec({
      name: 'crm_create_lead',
      description: 'd',
      parameters: {
        type: 'object',
        properties: { name: {}, phones: {}, source: {} },
        required: ['name', 'source'],
      },
    })
    expect(spec.parameters).toEqual({
      type: 'object',
      properties: { name: {} },
      required: ['name'],
    })
  })
})

describe('ZAP_TOOL_OPTIONS', () => {
  it('should offer exactly the tools the server accepts', () => {
    expect(ZAP_TOOL_OPTIONS.map((option) => option.toolName)).toEqual([
      ...ZAP_TOOL_NAMES,
    ])
  })
})
