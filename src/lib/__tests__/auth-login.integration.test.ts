import { createHmac } from 'node:crypto'
import { createId } from '@paralleldrive/cuid2'
import { hash } from 'argon2'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PRIVACY_VERSION, TERMS_VERSION } from '@/lib/legal/versions'
import { auth } from '@/src/lib/auth'
import { appOrigin } from '@/src/lib/mcp/oauth-config'
import { prisma } from '@/src/lib/prisma'

const mail = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  twoFactorOtp: vi.fn(),
  resetPassword: vi.fn(),
  welcome: vi.fn(),
}))

vi.mock('@/src/lib/mail/user/send-verify-email-with-otp', () => ({
  sendVerifyEmailWithOtp: mail.verifyOtp,
}))
vi.mock('@/src/lib/mail/user/send-verify-2fa-access-otp', () => ({
  sendVerify2faAccessOtp: mail.twoFactorOtp,
}))
vi.mock('@/src/lib/mail/user/send-reset-password', () => ({
  sendResetPasswordEmail: mail.resetPassword,
}))
vi.mock('@/src/lib/mail/user/send-welcome', () => ({
  sendWelcomeEmail: mail.welcome,
}))

const ORIGIN = appOrigin()
const PASSWORD = 'Test@12345678'

type Jar = Map<string, string>

function post(path: string, body: unknown, jar?: Jar) {
  const headers = new Headers({
    'content-type': 'application/json',
    origin: ORIGIN,
    'x-forwarded-for': '203.0.113.7',
  })
  if (jar?.size) {
    headers.set(
      'cookie',
      [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
    )
  }
  return auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
  )
}

/** Cookies a browser would keep: the last write wins, empty values drop. */
function jarFrom(res: Response): Jar {
  const jar: Jar = new Map()
  for (const entry of res.headers.getSetCookie()) {
    const pair = entry.split(';')[0]
    const at = pair.indexOf('=')
    const name = pair.slice(0, at)
    const value = pair.slice(at + 1)
    if (value) jar.set(name, value)
    else jar.delete(name)
  }
  return jar
}

function hasSessionCookie(jar: Jar) {
  return [...jar.keys()].some((name) => name.endsWith('session_token'))
}

const newEmail = () => `auth-${createId()}@example.com`

async function verifiedUser() {
  const email = newEmail()
  const user = await prisma.user.create({
    data: {
      name: 'Auth User',
      email,
      username: `auth-${createId()}`.toLowerCase(),
      emailVerified: true,
    },
  })
  await prisma.account.create({
    data: {
      accountId: user.id,
      providerId: 'credential',
      userId: user.id,
      password: await hash(PASSWORD),
    },
  })
  return { id: user.id, email }
}

const signIn = (email: string, password = PASSWORD) =>
  post('/sign-in/email', { email, password })

const sessionsOf = (userId: string) =>
  prisma.session.count({ where: { userId } })

/** RFC 4648 base32, as Better Auth writes the secret in the TOTP URI. */
function base32Decode(input: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let value = 0
  let out = ''
  for (const char of input.replace(/=+$/, '').toUpperCase()) {
    value = ((value << 5) | alphabet.indexOf(char)) & 0xffff
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out += String.fromCharCode((value >>> bits) & 0xff)
    }
  }
  return out
}

/** RFC 6238 code (SHA-1, 30 s, 6 digits), what an authenticator app shows. */
function totpCode(secret: string, offsetSteps = 0): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(
    BigInt(Math.floor(Date.now() / 30_000) + offsetSteps),
  )
  const digest = createHmac('sha1', secret).update(counter).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const truncated = digest.readUInt32BE(offset) & 0x7fffffff
  return (truncated % 1_000_000).toString().padStart(6, '0')
}

async function twoFactorUser() {
  const user = await verifiedUser()
  const jar = jarFrom(await signIn(user.email))
  const res = await post('/two-factor/enable', { password: PASSWORD }, jar)
  expect(res.status).toBe(200)
  const body = (await res.json()) as {
    totpURI: string
    backupCodes: string[]
  }
  const encoded = new URL(body.totpURI).searchParams.get('secret') ?? ''
  return {
    ...user,
    secret: base32Decode(encoded),
    backupCodes: body.backupCodes,
  }
}

async function challenge(email: string) {
  const res = await signIn(email)
  expect(await res.json()).toMatchObject({ twoFactorRedirect: true })
  return jarFrom(res)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('sign-up', () => {
  it('creates an unverified account without a session and blocks sign-in until the e-mail code', async () => {
    const email = newEmail()

    const signUp = await post('/sign-up/email', {
      name: 'New User',
      email,
      password: PASSWORD,
    })
    expect(signUp.status).toBe(200)
    expect(hasSessionCookie(jarFrom(signUp))).toBe(false)
    const user = await prisma.user.findUniqueOrThrow({ where: { email } })
    expect(user.emailVerified).toBe(false)

    const blocked = await signIn(email)
    expect(blocked.status).toBe(403)
    expect(await blocked.json()).toMatchObject({ code: 'EMAIL_NOT_VERIFIED' })
    expect(await sessionsOf(user.id)).toBe(0)

    const otp = mail.verifyOtp.mock.calls[0][0].validationCode as string
    const verify = await post('/email-otp/verify-email', { email, otp })
    expect(verify.status).toBe(200)
    expect(hasSessionCookie(jarFrom(verify))).toBe(true)
    expect(mail.welcome).toHaveBeenCalledWith(
      expect.objectContaining({ email }),
    )
  })

  it('stores the password as an argon2 hash', async () => {
    const email = newEmail()

    await post('/sign-up/email', { name: 'A', email, password: PASSWORD })

    const account = await prisma.account.findFirstOrThrow({
      where: { user: { email } },
    })
    expect(account.password).toMatch(/^\$argon2/)
  })

  it('records consent with the server clock, not the client date', async () => {
    const email = newEmail()
    const tampered = new Date('1990-01-01T00:00:00.000Z')

    const res = await post('/sign-up/email', {
      name: 'A',
      email,
      password: PASSWORD,
      acceptedTermsAt: tampered,
      acceptedPrivacyAt: tampered,
    })
    expect(res.status).toBe(200)

    const user = await prisma.user.findUniqueOrThrow({ where: { email } })
    expect(user.acceptedTermsAt?.getTime()).toBeGreaterThan(Date.now() - 60_000)
    const events = await prisma.consentEvent.findMany({
      where: { userId: user.id },
      orderBy: { document: 'asc' },
    })
    expect(
      events.map((e) => [e.document, e.version, e.action, e.ipAddress]).sort(),
    ).toEqual([
      ['PRIVACY', PRIVACY_VERSION, 'GRANTED', '203.0.113.7'],
      ['TERMS', TERMS_VERSION, 'GRANTED', '203.0.113.7'],
    ])
  })

  it('records no consent when the request carries none', async () => {
    const email = newEmail()

    await post('/sign-up/email', { name: 'A', email, password: PASSWORD })

    const user = await prisma.user.findUniqueOrThrow({ where: { email } })
    expect(user.acceptedTermsAt).toBeNull()
    expect(user.acceptedPrivacyAt).toBeNull()
    expect(
      await prisma.consentEvent.count({ where: { userId: user.id } }),
    ).toBe(0)
  })

  it.each([{ username: 'admin' }, { twoFactorTotpEnabled: true }])(
    'refuses the server-owned field %o',
    async (field) => {
      const email = newEmail()

      const res = await post('/sign-up/email', {
        name: 'A',
        email,
        password: PASSWORD,
        ...field,
      })

      expect(res.status).toBe(400)
      expect(await prisma.user.count({ where: { email } })).toBe(0)
    },
  )

  it('answers a repeated e-mail like a new one without touching the account', async () => {
    const user = await verifiedUser()

    const res = await post('/sign-up/email', {
      name: 'Intruder',
      email: user.email,
      password: 'Other@12345678',
    })

    expect(res.status).toBe(200)
    expect(await prisma.user.count({ where: { email: user.email } })).toBe(1)
    expect((await signIn(user.email, 'Other@12345678')).status).toBe(401)
    expect((await signIn(user.email)).status).toBe(200)
  })
})

describe('sign-in', () => {
  it('issues a session for the right password', async () => {
    const user = await verifiedUser()

    const res = await signIn(user.email)

    expect(res.status).toBe(200)
    expect(hasSessionCookie(jarFrom(res))).toBe(true)
    expect(await sessionsOf(user.id)).toBe(1)
  })

  it('answers a wrong password and an unknown e-mail the same way', async () => {
    const user = await verifiedUser()

    const wrong = await signIn(user.email, 'Wrong@12345678')
    const unknown = await signIn(newEmail())

    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(await wrong.json()).toEqual(await unknown.json())
    expect(await sessionsOf(user.id)).toBe(0)
  })
})

describe('e-mail code on an existing account', () => {
  it('never sends a sign-in code nor accepts one', async () => {
    const user = await verifiedUser()

    await post('/email-otp/send-verification-otp', {
      email: user.email,
      type: 'sign-in',
    })
    const res = await post('/sign-in/email-otp', {
      email: user.email,
      otp: '000000',
    })

    expect(mail.verifyOtp).not.toHaveBeenCalled()
    expect(res.status).toBe(400)
    expect(await sessionsOf(user.id)).toBe(0)
  })

  it('does not open a session by verifying an already verified address', async () => {
    const user = await verifiedUser()
    await post('/email-otp/send-verification-otp', {
      email: user.email,
      type: 'email-verification',
    })
    const otp = mail.verifyOtp.mock.calls[0][0].validationCode as string

    const res = await post('/email-otp/verify-email', {
      email: user.email,
      otp,
    })

    expect(res.status).toBe(400)
    expect(hasSessionCookie(jarFrom(res))).toBe(false)
    expect(await sessionsOf(user.id)).toBe(0)
  })
})

describe('password reset', () => {
  it('changes the password, revokes every session and burns the link', async () => {
    const user = await verifiedUser()
    await signIn(user.email)

    const request = await post('/request-password-reset', {
      email: user.email,
      redirectTo: '/reset-password',
    })
    expect(request.status).toBe(200)
    const url = new URL(mail.resetPassword.mock.calls[0][0].redirectUrl)
    const token = url.pathname.split('/').pop()

    const reset = await post('/reset-password', {
      token,
      newPassword: 'Fresh@12345678',
    })

    expect(reset.status).toBe(200)
    expect(await sessionsOf(user.id)).toBe(0)
    expect((await signIn(user.email)).status).toBe(401)
    expect((await signIn(user.email, 'Fresh@12345678')).status).toBe(200)
    const replay = await post('/reset-password', {
      token,
      newPassword: 'Again@12345678',
    })
    expect(replay.status).toBe(400)
  })
})

describe('second factor at sign-in', () => {
  it('holds the session back until a valid authenticator code', async () => {
    const user = await twoFactorUser()
    const before = await sessionsOf(user.id)

    const jar = await challenge(user.email)
    expect(hasSessionCookie(jar)).toBe(false)
    expect(await sessionsOf(user.id)).toBe(before)

    const wrong = await post(
      '/two-factor/verify-totp',
      { code: totpCode(user.secret, 50) },
      jar,
    )
    expect(wrong.status).toBe(401)
    expect(await sessionsOf(user.id)).toBe(before)

    const right = await post(
      '/two-factor/verify-totp',
      { code: totpCode(user.secret) },
      jar,
    )
    expect(right.status).toBe(200)
    expect(hasSessionCookie(jarFrom(right))).toBe(true)
    expect(await sessionsOf(user.id)).toBe(before + 1)
  })

  it('locks the account after five wrong codes, even for the right one', async () => {
    const user = await twoFactorUser()
    const jar = await challenge(user.email)
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await post(
        '/two-factor/verify-totp',
        { code: totpCode(user.secret, 50) },
        jar,
      )
      expect(res.status).toBe(401)
    }

    const res = await post(
      '/two-factor/verify-totp',
      { code: totpCode(user.secret) },
      await challenge(user.email),
    )

    expect(res.status).toBe(429)
  })

  it('accepts a recovery code only once', async () => {
    const user = await twoFactorUser()
    const code = user.backupCodes[0]

    const first = await post(
      '/two-factor/verify-backup-code',
      { code },
      await challenge(user.email),
    )
    const second = await post(
      '/two-factor/verify-backup-code',
      { code },
      await challenge(user.email),
    )

    expect(first.status).toBe(200)
    expect(second.status).toBe(401)
  })

  it('mails a code, never stores it in clear text and accepts it', async () => {
    const user = await twoFactorUser()
    const jar = await challenge(user.email)

    const sent = await post('/two-factor/send-otp', {}, jar)
    expect(sent.status).toBe(200)
    const otp = mail.twoFactorOtp.mock.calls[0][0].validationCode as string
    const stored = await prisma.verification.findMany()
    expect(
      stored.filter(
        (row) => row.value === otp || row.value.startsWith(`${otp}:`),
      ),
    ).toEqual([])

    const res = await post('/two-factor/verify-otp', { code: otp }, jar)
    expect(res.status).toBe(200)
    expect(hasSessionCookie(jarFrom(res))).toBe(true)
  })
})
