import { describe, expect, it } from 'vitest'
import {
  toSdConfigItemDetailDTO,
  toSdConfigItemDTO,
  toSdConfigItemTypeDTO,
} from '../sd-config-item.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')
const iso = date.toISOString()

describe('toSdConfigItemTypeDTO', () => {
  it('maps the type and drops malformed attribute definitions', () => {
    const dto = toSdConfigItemTypeDTO({
      id: 't1',
      workspaceId: 'w1',
      name: 'Servidor',
      icon: 'server',
      color: 'blue',
      attributeSchema: [
        { key: 'ram', label: 'RAM', type: 'number' },
        { key: 1, label: 'x', type: 'text' },
        { key: 'a', label: 'A', type: 'weird' },
        null,
      ],
      position: 1,
      _count: { items: 3 },
      createdAt: date,
      updatedAt: date,
    } as never)
    expect(dto.attributeSchema).toEqual([
      { key: 'ram', label: 'RAM', type: 'number' },
    ])
    expect(dto.itemsCount).toBe(3)
    expect(dto.createdAt).toBe(iso)
  })

  it('treats a non-array schema as empty', () => {
    expect(
      toSdConfigItemTypeDTO({
        attributeSchema: null,
        _count: { items: 0 },
        createdAt: date,
        updatedAt: date,
      } as never).attributeSchema,
    ).toEqual([])
  })
})

const item = (over: Record<string, unknown> = {}) =>
  ({
    id: 'ci1',
    workspaceId: 'w1',
    name: 'Srv',
    code: 'CI-1',
    status: 'ACTIVE',
    criticality: 'HIGH',
    typeId: 't1',
    type: { id: 't1', name: 'Servidor' },
    parentId: 'p1',
    parent: { id: 'p1', name: 'Rack', code: 'R', deletedAt: null },
    customerId: 'c1',
    customer: { id: 'c1', name: 'Cli', deletedAt: null },
    departmentId: 'd1',
    department: { id: 'd1', name: 'TI', deletedAt: null },
    ownerId: 'o1',
    owner: { id: 'o1', name: 'Ana' },
    serialNumber: 's',
    manufacturer: 'm',
    model: 'mo',
    location: 'l',
    ipAddress: '1.1.1.1',
    purchasedAt: date,
    warrantyUntil: date,
    attributes: { ram: 8 },
    customFields: null,
    notes: 'n',
    _count: { children: 2 },
    createdById: 'u',
    createdAt: date,
    updatedAt: date,
    ...over,
  }) as never

describe('toSdConfigItemDTO', () => {
  it('maps live relations without deletedAt', () => {
    const dto = toSdConfigItemDTO(item())
    expect(dto.parent).toEqual({ id: 'p1', name: 'Rack', code: 'R' })
    expect(dto.customer).toEqual({ id: 'c1', name: 'Cli' })
    expect(dto.department).toEqual({ id: 'd1', name: 'TI' })
    expect(dto.attributes).toEqual({ ram: 8 })
    expect(dto.customFields).toEqual({})
    expect(dto.childrenCount).toBe(2)
    expect(dto.purchasedAt).toBe(iso)
  })

  it('hides deleted and missing relations', () => {
    const dto = toSdConfigItemDTO(
      item({
        parent: { id: 'p1', name: 'x', code: 'c', deletedAt: date },
        customer: null,
        department: null,
        purchasedAt: null,
        warrantyUntil: null,
      }),
    )
    expect(dto.parent).toBeNull()
    expect(dto.customer).toBeNull()
    expect(dto.department).toBeNull()
    expect(dto.purchasedAt).toBeNull()
    expect(dto.warrantyUntil).toBeNull()
  })
})

describe('toSdConfigItemDetailDTO', () => {
  it('reverses ancestors and maps children and tickets', () => {
    const dto = toSdConfigItemDetailDTO(
      item(),
      [
        { id: 'a1', name: 'Pai', code: 'P' },
        { id: 'a2', name: 'Raiz', code: 'R' },
      ] as never,
      [
        {
          id: 'k1',
          name: 'Filho',
          code: 'F',
          status: 'ACTIVE',
          type: { name: 'T' },
          _count: { children: 1 },
        },
        {
          id: 'k2',
          name: 'Filho2',
          code: 'F2',
          status: 'ACTIVE',
          type: null,
          _count: { children: 0 },
        },
      ] as never,
      [
        {
          id: 'tk1',
          number: 7,
          type: 'INCIDENT',
          title: 'Quebrou',
          phase: { name: 'Aberto', category: 'OPEN' },
          createdAt: date,
        },
      ] as never,
    )
    expect(dto.ancestors.map((a) => a.id)).toEqual(['a2', 'a1'])
    expect(dto.children[0].typeName).toBe('T')
    expect(dto.children[1].typeName).toBeNull()
    expect(dto.recentTickets).toEqual([
      {
        id: 'tk1',
        number: 7,
        type: 'INCIDENT',
        title: 'Quebrou',
        phaseName: 'Aberto',
        phaseCategory: 'OPEN',
        createdAt: iso,
      },
    ])
  })
})
