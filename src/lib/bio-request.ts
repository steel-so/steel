/**
 * Set by proxy.ts on requests to the public "Link da bio" pages (`/b/<slug>`):
 * a bio page is the customer's own page (no cookies and no trackers, so there
 * is nothing to consent to) and does not get Steel's cookie banner.
 */
export const BIO_REQUEST_HEADER = 'x-steel-bio'

export function isPublicBioPath(pathname: string): boolean {
  return pathname.startsWith('/b/') && pathname.length > 3
}
