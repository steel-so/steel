import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WhatsAppPhoneCallDTO } from '@/types/whatsapp-phone-call'
import { WhatsappPhoneCallBanner } from '../whatsapp-phone-call-banner'

const NOW = new Date('2026-10-13T12:00:00.000Z')

function call(overrides: Partial<WhatsAppPhoneCallDTO>): WhatsAppPhoneCallDTO {
  return {
    id: 'call_1',
    conversationId: 'cv_1',
    direction: 'OUTBOUND',
    source: 'CLICK_TO_CALL',
    userId: 'u_1',
    extension: '200',
    destination: '11999999999',
    status: 'QUEUED',
    answeredAt: null,
    endedAt: null,
    durationSeconds: null,
    createdAt: NOW.toISOString(),
    recordingNotice: null,
    hasRecording: false,
    aiStatus: 'NONE',
    voiceAgent: false,
    ...overrides,
  }
}

const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString()

describe('<WhatsappPhoneCallBanner />', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the recording notice to read while a recorded call is live', () => {
    const { rerender } = render(
      <WhatsappPhoneCallBanner
        call={call({
          status: 'IN_PROGRESS',
          answeredAt: ago(1000),
          recordingNotice: 'Avise o contato que a ligação é gravada.',
        })}
      />,
    )
    expect(screen.getByText('Ligação gravada.')).toBeTruthy()
    expect(
      screen.getByText(/Avise o contato que a ligação é gravada\./),
    ).toBeTruthy()

    rerender(
      <WhatsappPhoneCallBanner
        call={call({
          status: 'COMPLETED',
          endedAt: ago(1000),
          durationSeconds: 30,
          recordingNotice: 'Avise o contato que a ligação é gravada.',
        })}
      />,
    )
    expect(screen.queryByText('Ligação gravada.')).toBeNull()
  })
})
