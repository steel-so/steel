import { withAxiom } from '@/lib/axiom/server'
import { timelineGetHandler } from '@/src/lib/crm-timeline/route-handler'

/**
 * History of a customer. A customer is a company or a person with a won deal
 * (no table of its own): pass `?kind=COMPANY` (default) or `?kind=PERSON`.
 */
export const GET = withAxiom(timelineGetHandler('CUSTOMER', 'customerId'))
