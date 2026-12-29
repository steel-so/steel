import { APIError, createAuthMiddleware } from 'better-auth/api'

const invalidOtp = () =>
  new APIError('BAD_REQUEST', { code: 'INVALID_OTP', message: 'Invalid OTP' })

/**
 * The e-mail code only confirms the address of a new account. The two paths
 * where it would open a session for an existing one skip both the password and
 * the second factor, so they are refused with the same answer as a wrong code.
 */
export const emailOtpSessionGuard = createAuthMiddleware(async (ctx) => {
  if (ctx.path === '/sign-in/email-otp') throw invalidOtp()

  if (ctx.path === '/email-otp/verify-email') {
    const email = (ctx.body as { email?: unknown } | undefined)?.email
    if (typeof email !== 'string') return
    const found = await ctx.context.internalAdapter.findUserByEmail(
      email.toLowerCase(),
    )
    if (found?.user.emailVerified) throw invalidOtp()
  }
})
