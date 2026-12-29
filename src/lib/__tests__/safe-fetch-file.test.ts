import { describe, expect, it, vi } from 'vitest'
import { fetchFile } from '@/src/lib/safe-fetch/fetch-file'
import type {
  Transport,
  TransportResponse,
} from '@/src/lib/safe-fetch/fetch-html'

function reply(
  status: number,
  headers: Record<string, string> = {},
  body = 'bytes',
): TransportResponse {
  return {
    status,
    headers,
    destroy: vi.fn(),
    body: (async function* () {
      yield new TextEncoder().encode(body)
    })(),
  }
}

function setup(
  responses: TransportResponse[],
  addresses = [{ address: '93.184.216.34', family: 4 }],
) {
  const queue = [...responses]
  const transport = vi.fn<Transport>(
    async () => queue.shift() ?? Promise.reject(new Error('no response left')),
  )
  return { transport, resolver: async () => addresses }
}

describe('fetchFile()', () => {
  it('returns the bytes and the content type', async () => {
    const network = setup([reply(200, { 'content-type': 'image/png' }, 'png')])
    expect(await fetchFile('https://a.example/x', network)).toEqual({
      ok: true,
      body: Buffer.from('png'),
      contentType: 'image/png',
    })
  })

  it('validates every redirect', async () => {
    const network = setup([
      reply(302, { location: 'http://127.0.0.1/' }),
      reply(200),
    ])
    expect(await fetchFile('https://a.example/x', network)).toEqual({
      ok: false,
      reason: 'blocked_host',
    })
    expect(network.transport).toHaveBeenCalledTimes(1)
  })

  it('refuses a name that resolves to a private address', async () => {
    const network = setup([reply(200)], [{ address: '10.0.0.5', family: 4 }])
    expect(await fetchFile('https://a.example/x', network)).toEqual({
      ok: false,
      reason: 'blocked_host',
    })
    expect(network.transport).not.toHaveBeenCalled()
  })

  it('sends the credential to its own origin only', async () => {
    const network = setup([
      reply(302, { location: '/y' }),
      reply(302, { location: 'https://b.example/z' }),
      reply(200),
    ])
    await fetchFile('https://a.example/x', {
      ...network,
      headers: { Authorization: 'Bearer t' },
    })
    expect(
      network.transport.mock.calls.map(([request]) => [
        request.url.host,
        request.headers.Authorization,
      ]),
    ).toEqual([
      ['a.example', 'Bearer t'],
      ['a.example', 'Bearer t'],
      ['b.example', undefined],
    ])
  })

  it('refuses a file over the limit instead of cutting it', async () => {
    const network = setup([reply(200, {}, 'too long')])
    expect(
      await fetchFile('https://a.example/x', { ...network, maxBytes: 3 }),
    ).toEqual({ ok: false, reason: 'too_large' })
  })

  it('connects over IPv4 when the host has both families', async () => {
    const network = setup(
      [reply(200)],
      [
        { address: '2606:2800:220:1::1', family: 6 },
        { address: '93.184.216.34', family: 4 },
      ],
    )
    await fetchFile('https://a.example/x', network)
    expect(network.transport.mock.calls[0][0]).toMatchObject({
      address: '93.184.216.34',
      family: 4,
    })
  })
})
