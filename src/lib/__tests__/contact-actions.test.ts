import { describe, expect, it } from 'vitest'
import {
  buildOpenRequest,
  callSetupHint,
  connectedConnections,
  conversationHref,
  NO_SOFTPHONE_HINT,
  whatsappAvailability,
} from '../contact-actions'

const line = (id: string, status = 'CONNECTED') => ({
  id,
  label: `Linha ${id}`,
  phoneNumber: '5511999990000',
  status,
})

const ready = {
  modules: ['CRM', 'COMMUNICATION'],
  canCreateConversations: true,
  hasPhone: true,
  connections: [line('c1')],
}

describe('buildOpenRequest', () => {
  it('sends a lead to its own route, with the chosen phone and number', () => {
    expect(
      buildOpenRequest(
        'ws1',
        { leadId: 'l1' },
        { phone: '+5511988887777', connectionId: 'c2' },
      ),
    ).toEqual({
      url: '/api/workspaces/ws1/crm/leads/l1/whatsapp',
      body: { phone: '+5511988887777', connectionId: 'c2' },
    })
  })

  it.each([
    [{ personId: 'p1' }],
    [{ companyId: 'c1' }],
    [{ opportunityId: 'o1' }],
  ] as const)('sends %j to the customer 360 route', (target) => {
    expect(buildOpenRequest('ws1', target)).toEqual({
      url: '/api/workspaces/ws1/customer-360/whatsapp',
      body: target,
    })
  })

  it('sends a bare phone to the open-by-phone route', () => {
    expect(
      buildOpenRequest('ws1', { phone: '11988887777', name: 'Ana' }),
    ).toEqual({
      url: '/api/workspaces/ws1/whatsapp/conversations/open',
      body: { phone: '11988887777', name: 'Ana' },
    })
  })

  it('marks a call and leaves the chat as the default intent', () => {
    expect(
      buildOpenRequest('ws1', { leadId: 'l1' }, { intent: 'call' }).body,
    ).toEqual({ intent: 'call' })
    expect(
      buildOpenRequest('ws1', { leadId: 'l1' }, { intent: 'whatsapp' }).body,
    ).toEqual({})
  })

  it('only talks to internal routes', () => {
    for (const target of [
      { leadId: 'l1' },
      { personId: 'p1' },
      { phone: '11988887777' },
    ]) {
      expect(buildOpenRequest('ws 1', target).url).toMatch(
        /^\/api\/workspaces\/ws%201\//,
      )
    }
  })
})

describe('conversationHref', () => {
  it('stays inside the platform inbox', () => {
    expect(conversationHref('acme', 'cv1')).toBe('/acme/zap?conversa=cv1')
  })
})

describe('connectedConnections', () => {
  it('keeps only connected numbers', () => {
    expect(
      connectedConnections([line('a'), line('b', 'DISCONNECTED')]).map(
        (c) => c.id,
      ),
    ).toEqual(['a'])
    expect(connectedConnections(undefined)).toEqual([])
  })
})

describe('whatsappAvailability', () => {
  it('is on when everything is in place', () => {
    expect(whatsappAvailability(ready)).toEqual({
      enabled: true,
      reason: null,
      hint: null,
    })
  })

  it('explains each way of being off', () => {
    expect(whatsappAvailability({ ...ready, modules: ['CRM'] })).toMatchObject({
      enabled: false,
      reason: 'no-module',
    })
    expect(
      whatsappAvailability({ ...ready, canCreateConversations: false }),
    ).toMatchObject({ enabled: false, reason: 'no-permission' })
    expect(whatsappAvailability({ ...ready, hasPhone: false })).toMatchObject({
      enabled: false,
      reason: 'no-phone',
      hint: 'Este cadastro não tem telefone',
    })
    expect(whatsappAvailability({ ...ready, connections: [] })).toMatchObject({
      enabled: false,
      reason: 'no-connection',
    })
    expect(
      whatsappAvailability({
        ...ready,
        connections: [line('a', 'DISCONNECTED')],
      }),
    ).toMatchObject({ enabled: false, reason: 'no-connection' })
  })

  it('checks the module before the permission, the permission before the phone', () => {
    const none = {
      modules: [],
      canCreateConversations: false,
      hasPhone: false,
      connections: [],
    }
    expect(whatsappAvailability(none).reason).toBe('no-module')
    expect(
      whatsappAvailability({ ...none, modules: ['COMMUNICATION'] }).reason,
    ).toBe('no-permission')
    expect(
      whatsappAvailability({
        ...none,
        modules: ['COMMUNICATION'],
        canCreateConversations: true,
      }).reason,
    ).toBe('no-phone')
  })

  it('does not block while the connections are unknown', () => {
    expect(
      whatsappAvailability({ ...ready, connections: undefined }).enabled,
    ).toBe(true)
  })
})

describe('callSetupHint', () => {
  it('asks for an extension only when there is no way to place the call', () => {
    expect(
      callSetupHint({ webPhoneEnabled: false, hasPabxExtension: false }),
    ).toBe(NO_SOFTPHONE_HINT)
    expect(
      callSetupHint({ webPhoneEnabled: true, hasPabxExtension: false }),
    ).toBeNull()
    expect(
      callSetupHint({ webPhoneEnabled: false, hasPabxExtension: true }),
    ).toBeNull()
  })
})
