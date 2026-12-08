import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeSdMailbox } from '@/src/__tests__/factories/sd-mailbox.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'

vi.mock('@/src/lib/crypto', () => ({ decryptConnectionSecret: vi.fn() }))

import { decryptConnectionSecret } from '@/src/lib/crypto'
import { decryptSdMailbox } from '../sd-mail-credentials'

const decrypt = vi.mocked(decryptConnectionSecret)

describe('decryptSdMailbox', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    decrypt.mockImplementation(async (value) => `plain:${value}`)
  })

  it('returns only imap when the mailbox has no own smtp', async () => {
    const value = expectOk(await decryptSdMailbox(createFakeSdMailbox()))
    expect(value.smtp).toBeNull()
    expect(value.imap).toEqual({
      host: 'imap.empresa.com.br',
      port: 993,
      secure: true,
      user: 'suporte@empresa.com.br',
      password: 'plain:enc:imap',
      folder: 'INBOX',
    })
  })

  it('returns imap only when smtp host is set but the password is missing', async () => {
    const value = expectOk(
      await decryptSdMailbox(
        createFakeSdMailbox({
          smtpHost: 'smtp.x.com',
          encryptedSmtpPassword: null,
        }),
      ),
    )
    expect(value.smtp).toBeNull()
  })

  it('builds smtp with explicit port and user', async () => {
    const value = expectOk(
      await decryptSdMailbox(
        createFakeSdMailbox({
          smtpHost: 'smtp.x.com',
          smtpPort: 2525,
          smtpSecure: false,
          smtpUser: 'smtp-user',
          encryptedSmtpPassword: 'enc:smtp',
        }),
      ),
    )
    expect(value.smtp).toEqual({
      host: 'smtp.x.com',
      port: 2525,
      secure: false,
      user: 'smtp-user',
      password: 'plain:enc:smtp',
    })
  })

  it('defaults the smtp port and user from the secure flag and imap user', async () => {
    const secure = expectOk(
      await decryptSdMailbox(
        createFakeSdMailbox({
          smtpHost: 'smtp.x.com',
          smtpSecure: true,
          encryptedSmtpPassword: 'enc:smtp',
        }),
      ),
    )
    expect(secure.smtp).toMatchObject({
      port: 465,
      user: 'suporte@empresa.com.br',
    })
    const plain = expectOk(
      await decryptSdMailbox(
        createFakeSdMailbox({
          smtpHost: 'smtp.x.com',
          smtpSecure: false,
          encryptedSmtpPassword: 'enc:smtp',
        }),
      ),
    )
    expect(plain.smtp?.port).toBe(587)
  })

  it('turns a decryption failure into a connection error', async () => {
    decrypt.mockRejectedValue(new Error('bad key'))
    expectErr(
      await decryptSdMailbox(createFakeSdMailbox()),
      'SD_MAILBOX_CONNECTION_FAILED',
    )
  })
})
