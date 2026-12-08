import { withAxiom } from '@/lib/axiom/server'
import { timelineGetHandler } from '@/src/lib/crm-timeline/route-handler'

/** History of the person: source tables + recorded changes (`?format=csv` exports). */
export const GET = withAxiom(timelineGetHandler('PERSON', 'personId'))
