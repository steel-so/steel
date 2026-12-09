import { describe, expect, it } from 'vitest'
import { BIO_REQUEST_HEADER, isPublicBioPath } from '@/src/lib/bio-request'

describe('BIO_REQUEST_HEADER', () => {
  it('uses a dedicated request header', () => {
    expect(BIO_REQUEST_HEADER).toBe('x-steel-bio')
  })
})

describe('isPublicBioPath', () => {
  it('matches the public bio pages only', () => {
    expect(isPublicBioPath('/b/minha-loja')).toBe(true)
    expect(isPublicBioPath('/b/minha-loja/l/abc')).toBe(true)
    expect(isPublicBioPath('/b')).toBe(false)
    expect(isPublicBioPath('/b/')).toBe(false)
    expect(isPublicBioPath('/blog/x')).toBe(false)
    expect(isPublicBioPath('/stratus-lab/crm/bio-links')).toBe(false)
  })
})
