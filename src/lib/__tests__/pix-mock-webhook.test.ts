import { describe, expect, it } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import {
  createMockPixProvider,
  MOCK_PIX_SIGNATURE_HEADER,
  signMockPixBody,
} from '../pix/mock-provider'

const body = JSON.stringify({ providerChargeId: 'tx1', paidAmount: 10 })

function parse(secret: string | undefined, raw: string, signature?: string) {
  const headers = new Headers()
  if (signature) headers.set(MOCK_PIX_SIGNATURE_HEADER, signature)
  return createMockPixProvider(secret).parseWebhook(
    headers,
    raw,
    new URLSearchParams(),
  )
}

describe('mock Pix provider webhook signature', () => {
  it('accepts a body signed with the webhook secret', () => {
    const [notice] = expectOk(parse('s3', body, signMockPixBody('s3', body)))

    expect(notice).toMatchObject({ providerChargeId: 'tx1', paidAmount: 10 })
  })

  it.each([
    ['no configured secret', undefined, signMockPixBody('s3', body)],
    ['a missing signature', 's3', undefined],
    ['another secret', 's3', signMockPixBody('other', body)],
    ['a signature of another body', 's3', signMockPixBody('s3', `${body} `)],
  ])('rejects %s', (_name, secret, signature) => {
    expectErr(parse(secret, body, signature), 'PIX_WEBHOOK_INVALID')
  })
})
