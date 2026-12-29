import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WebPhoneCall } from '@/src/lib/webphone/client'
import { type WebPhoneApi, WebPhoneContext } from '../webphone-context'
import { WebPhoneDock } from '../webphone-dock'

function api(overrides: Partial<WebPhoneApi> = {}): WebPhoneApi {
  return {
    enabled: true,
    status: 'online',
    error: null,
    call: null,
    recordingNotice: null,
    dial: vi.fn(async () => undefined),
    answer: vi.fn(async () => undefined),
    hangup: vi.fn(async () => undefined),
    toggleMute: vi.fn(),
    sendDtmf: vi.fn(),
    reconnect: vi.fn(),
    ...overrides,
  }
}

function call(overrides: Partial<WebPhoneCall> = {}): WebPhoneCall {
  return {
    direction: 'in',
    number: '11987654321',
    name: null,
    state: 'incoming',
    answeredAt: null,
    muted: false,
    endReason: null,
    ...overrides,
  }
}

function renderDock(value: WebPhoneApi) {
  return render(
    <WebPhoneContext.Provider value={value}>
      <WebPhoneDock />
    </WebPhoneContext.Provider>,
  )
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = []
  currentTime = 0
  destination = {}
  resume = vi.fn(async () => undefined)
  close = vi.fn(async () => undefined)
  createOscillator = vi.fn(() => ({
    frequency: { value: 0 },
    connect: vi.fn(() => ({ connect: vi.fn() })),
    start: vi.fn(),
    stop: vi.fn(),
  }))
  createGain = vi.fn(() => ({
    gain: { value: 0 },
    connect: vi.fn(() => ({ connect: vi.fn() })),
  }))
  constructor() {
    FakeAudioContext.instances.push(this)
  }
}

describe('<WebPhoneDock />', () => {
  beforeEach(() => {
    FakeAudioContext.instances = []
    vi.stubGlobal('AudioContext', FakeAudioContext)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  describe('incoming call', () => {
    it('lets the user answer or decline, and rings meanwhile', () => {
      const phone = api({ call: call({ name: 'Maria' }) })
      renderDock(phone)

      expect(screen.getByText('Maria')).toBeTruthy()
      expect(screen.getByText('11987654321')).toBeTruthy()
      expect(screen.getByText('Chamada recebida')).toBeTruthy()
      expect(FakeAudioContext.instances).toHaveLength(1)

      fireEvent.click(screen.getByRole('button', { name: /Atender/ }))
      expect(phone.answer).toHaveBeenCalledTimes(1)

      fireEvent.click(screen.getByRole('button', { name: /Recusar/ }))
      expect(phone.hangup).toHaveBeenCalledTimes(1)
    })
  })

  describe('call in progress', () => {
    beforeEach(() => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-10-20T12:00:00.000Z'))
    })

    const answered = (overrides: Partial<WebPhoneCall> = {}) =>
      call({
        state: 'in-call',
        answeredAt: Date.now() - 65_000,
        ...overrides,
      })

    it('shows the recording notice the agent reads to the contact', () => {
      renderDock(
        api({
          call: answered({ direction: 'out' }),
          recordingNotice: 'Esta ligação pode ser gravada.',
        }),
      )
      expect(screen.getByText('Esta ligação pode ser gravada.')).toBeTruthy()
      expect(screen.getByText(/Ligação gravada\./)).toBeTruthy()
    })

    it('shows no notice on a call that is not recorded', () => {
      renderDock(api({ call: answered() }))
      expect(screen.queryByText(/Ligação gravada\./)).toBeNull()
    })

    it('mutes, unmutes and hangs up', () => {
      const phone = api({ call: answered() })
      const { rerender } = renderDock(phone)

      fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }))
      expect(phone.toggleMute).toHaveBeenCalledTimes(1)

      rerender(
        <WebPhoneContext.Provider
          value={{ ...phone, call: answered({ muted: true }) }}
        >
          <WebPhoneDock />
        </WebPhoneContext.Provider>,
      )
      expect(
        screen.getByRole('button', { name: 'Ativar microfone' }),
      ).toBeTruthy()

      fireEvent.click(screen.getByRole('button', { name: /Desligar/ }))
      expect(phone.hangup).toHaveBeenCalledTimes(1)
    })
  })
})
