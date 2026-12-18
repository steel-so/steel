import type { AvatarDefinition } from 'open-bot-avatar'

/**
 * Extra built-in silhouettes of the gallery, in the same contract as the
 * library `examples` (ADR 0083). Outlines wind clockwise and the eyes sit in
 * the widest solid area, so `validateAvatar` accepts every one of them.
 */
export const EXTRA_AVATAR_SHAPES: AvatarDefinition[] = [
  {
    version: 1,
    id: 'tile',
    name: 'Azulejo',
    body: {
      path: 'M26 12H74A14 14 0 0 1 88 26V74A14 14 0 0 1 74 88H26A14 14 0 0 1 12 74V26A14 14 0 0 1 26 12Z',
    },
    eyes: { x: 50, y: 46, spacing: 18, scale: 1.1 },
  },
  {
    version: 1,
    id: 'capsule',
    name: 'Cápsula',
    body: {
      path: 'M25 35A25 25 0 0 1 75 35V65A25 25 0 0 1 25 65Z',
    },
    eyes: { x: 50, y: 40, spacing: 16, scale: 1.1 },
  },
  {
    version: 1,
    id: 'drop',
    name: 'Gota',
    body: {
      path: 'M50 10C50 10 78 40 78 62C78 77.5 65.5 90 50 90C34.5 90 22 77.5 22 62C22 40 50 10 50 10Z',
    },
    eyes: { x: 50, y: 62, spacing: 16, scale: 1.1 },
  },
  {
    version: 1,
    id: 'heart',
    name: 'Coração',
    body: {
      path: 'M50 86C50 86 12 62 12 36C12 22 22 12 34 12C42 12 48 16 50 22C52 16 58 12 66 12C78 12 88 22 88 36C88 62 50 86 50 86Z',
    },
    eyes: { x: 50, y: 42, spacing: 20, scale: 1 },
  },
  {
    version: 1,
    id: 'cloud',
    name: 'Nuvem',
    body: {
      path: 'M30 78C18 78 10 69 10 58C10 48 17 41 26 40C27 27 38 18 50 18C60 18 68 24 72 32C83 32 90 41 90 52C90 66 80 78 68 78Z',
    },
    eyes: { x: 50, y: 52, spacing: 18, scale: 1.1 },
  },
  {
    version: 1,
    id: 'shield',
    name: 'Escudo',
    body: {
      path: 'M50 10L84 22V50C84 72 68 84 50 90C32 84 16 72 16 50V22Z',
    },
    eyes: { x: 50, y: 42, spacing: 18, scale: 1.1 },
  },
  {
    version: 1,
    id: 'ghost',
    name: 'Fantasma',
    body: {
      path: 'M50 12C70 12 82 27 82 46V86L70 78L60 86L50 78L40 86L30 78L18 86V46C18 27 30 12 50 12Z',
    },
    eyes: { x: 50, y: 44, spacing: 18, scale: 1.1 },
  },
]
