import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { SdConfigBootstrapDTO } from '@/types/sd-config'
import type {
  SdOnCallNowDTO,
  SdOnCallOverrideDTO,
  SdOnCallScheduleDTO,
  SdOnCallTimelineDTO,
} from '@/types/sd-oncall'
import { SdOnCallTab } from '../oncall-tab'
import { SdSettingsProvider } from '../sd-settings-kit'

const WS = 'ws-1'
const SD_URL = `/api/workspaces/${WS}/servicedesk`
const ONCALL = `${SD_URL}/oncall`

const config = {
  departments: [
    { id: 'dep-1', name: 'Suporte N1', children: [] },
    { id: 'dep-2', name: 'Infra', children: [{ id: 'dep-3', name: 'Redes' }] },
  ],
} as unknown as SdConfigBootstrapDTO

const user = (id: string, name: string) => ({
  id,
  name,
  email: `${id}@steel.test`,
  image: null,
})

function schedule(
  overrides: Partial<SdOnCallScheduleDTO> = {},
): SdOnCallScheduleDTO {
  return {
    id: 'sch-1',
    name: 'Plantão de redes',
    department: { id: 'dep-1', name: 'Suporte N1' },
    timezone: 'America/Sao_Paulo',
    rotation: 'WEEKLY',
    rotationStart: '2026-10-05T12:00:00.000Z',
    handoffTime: '09:00',
    calendar: null,
    active: true,
    layers: [
      {
        id: 'layer-1',
        name: 'Primeira chamada',
        level: 1,
        participants: [
          { id: 'part-1', position: 0, user: user('u1', 'Ana Primeira') },
          { id: 'part-2', position: 1, user: user('u2', 'Bruno Segundo') },
        ],
      },
    ],
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  }
}

function override(
  overrides: Partial<SdOnCallOverrideDTO> = {},
): SdOnCallOverrideDTO {
  return {
    id: 'ov-1',
    scheduleId: 'sch-1',
    scheduleName: 'Plantão de redes',
    layerId: 'layer-1',
    user: user('u3', 'Carla Cobertura'),
    startsAt: '2026-10-07T00:00:00.000Z',
    endsAt: '2026-10-08T00:00:00.000Z',
    reason: 'Consulta médica',
    createdAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  }
}

const timeline: SdOnCallTimelineDTO = {
  scheduleId: 'sch-1',
  scheduleName: 'Plantão de redes',
  timezone: 'America/Sao_Paulo',
  from: '2026-10-06T00:00:00.000Z',
  to: '2026-10-20T00:00:00.000Z',
  layers: [
    {
      layerId: 'layer-1',
      layerName: 'Primeira chamada',
      level: 1,
      segments: [
        {
          start: '2026-10-06T00:00:00.000Z',
          end: '2026-10-12T12:00:00.000Z',
          userId: 'u1',
          user: user('u1', 'Ana Primeira'),
          source: 'rotation',
          overrideId: null,
        },
        {
          start: '2026-10-12T12:00:00.000Z',
          end: '2026-10-20T00:00:00.000Z',
          userId: 'u3',
          user: user('u3', 'Carla Cobertura'),
          source: 'override',
          overrideId: 'ov-1',
        },
      ],
    },
  ],
}

const now: SdOnCallNowDTO = {
  scheduleId: 'sch-1',
  scheduleName: 'Plantão de redes',
  department: { id: 'dep-1', name: 'Suporte N1' },
  timezone: 'America/Sao_Paulo',
  at: '2026-10-06T00:00:00.000Z',
  offHours: true,
  applies: true,
  layers: [
    {
      layerId: 'layer-1',
      layerName: 'Primeira chamada',
      level: 1,
      userId: 'u1',
      user: user('u1', 'Ana Primeira'),
      source: 'rotation',
      overrideId: null,
      periodStart: '2026-10-05T12:00:00.000Z',
      periodEnd: '2026-10-12T12:00:00.000Z',
    },
  ],
}

/** Rotas de leitura que a aba sempre pede. */
function reads(schedules: SdOnCallScheduleDTO[]) {
  return [
    { match: `${ONCALL}/sch-1/timeline`, data: timeline },
    { match: `${ONCALL}/overrides`, data: [override()] },
    { match: `${ONCALL}/now`, data: [now] },
    {
      match: `${SD_URL}/agents`,
      data: [
        user('u1', 'Ana Primeira'),
        user('u2', 'Bruno Segundo'),
        user('u3', 'Carla Cobertura'),
      ],
    },
    {
      match: `${SD_URL}/calendars`,
      data: [{ id: 'cal-1', name: 'Comercial' }],
    },
    { match: ONCALL, data: schedules },
  ]
}

function renderTab(canEdit = true, schedules = [schedule()]) {
  const spy = mockFetch(reads(schedules))
  return {
    spy,
    ...renderWithQuery(
      <SdSettingsProvider value={{ workspaceId: WS, canEdit, config }}>
        <SdOnCallTab />
      </SdSettingsProvider>,
    ),
  }
}

describe('<SdOnCallTab />', () => {
  it('hides every write for a non-admin', async () => {
    renderTab(false)
    expect(await screen.findByText('Plantão de redes')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Nova escala/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Nova camada/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Registrar troca/ })).toBeNull()
    expect(screen.queryByText('Adicionar ao rodízio')).toBeNull()
  })

  it('adds a participant to the end of the rotation', async () => {
    const { spy } = renderTab()
    expect(
      (await screen.findAllByText('Primeira chamada')).length,
    ).toBeGreaterThan(0)
    fireEvent.click(await screen.findByText('Escolha um agente'))
    fireEvent.click(
      await screen.findByRole('option', { name: 'Carla Cobertura' }),
    )

    await waitFor(() =>
      expect(
        fetchBody(spy, `${ONCALL}/sch-1/layers/layer-1/participants`, 'PUT'),
      ).toBeTruthy(),
    )
    expect(
      fetchBody(spy, `${ONCALL}/sch-1/layers/layer-1/participants`, 'PUT'),
    ).toEqual({ userIds: ['u1', 'u2', 'u3'] })
  })

  it('removes a participant from the rotation', async () => {
    const { spy } = renderTab()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remover Ana Primeira' }),
    )
    await waitFor(() =>
      expect(
        fetchBody(spy, `${ONCALL}/sch-1/layers/layer-1/participants`, 'PUT'),
      ).toEqual({ userIds: ['u2'] }),
    )
  })
})
