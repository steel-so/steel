import { describe, expect, it } from 'vitest'
import {
  CreatePlatformFlagSchema,
  ListFlagWorkspacesQuerySchema,
  SetFlagWorkspaceSchema,
  SetWorkspaceBetaSchema,
  UpdatePlatformFlagSchema,
} from '../platform-flag.schema'

describe('CreatePlatformFlagSchema', () => {
  it('should default the toggles and normalize a blank description to null', () => {
    const parsed = CreatePlatformFlagSchema.parse({
      key: 'new-flag',
      name: 'Flag',
      description: '   ',
    })
    expect(parsed.description).toBeNull()
    expect(parsed.enabled).toBe(false)
    expect(parsed.betaEnabled).toBe(false)
  })

  it('should keep a description and map a missing one to null', () => {
    expect(
      CreatePlatformFlagSchema.parse({
        key: 'new-flag',
        name: 'Flag',
        description: ' texto ',
      }).description,
    ).toBe('texto')
    expect(
      CreatePlatformFlagSchema.parse({ key: 'new-flag', name: 'Flag' })
        .description,
    ).toBeNull()
  })

  it('should reject an invalid key', () => {
    expect(
      CreatePlatformFlagSchema.safeParse({ key: 'Bad Key', name: 'Flag' })
        .success,
    ).toBe(false)
  })
})

describe('UpdatePlatformFlagSchema', () => {
  it('should reject an empty update and accept a partial one', () => {
    expect(UpdatePlatformFlagSchema.safeParse({}).success).toBe(false)
    expect(UpdatePlatformFlagSchema.safeParse({ enabled: true }).success).toBe(
      true,
    )
  })
})

describe('workspace and query schemas', () => {
  it('should validate the workspace payloads', () => {
    expect(
      SetFlagWorkspaceSchema.safeParse({ workspaceId: 'w', granted: true })
        .success,
    ).toBe(true)
    expect(
      SetWorkspaceBetaSchema.safeParse({ workspaceId: '', beta: true }).success,
    ).toBe(false)
    expect(ListFlagWorkspacesQuerySchema.parse({ search: ' x ' }).search).toBe(
      'x',
    )
  })
})
