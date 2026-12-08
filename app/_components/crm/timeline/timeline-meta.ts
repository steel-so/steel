import {
  type Activity01Icon,
  CancelCircleIcon,
  ChartUpIcon,
  Comment01Icon,
  Cursor01Icon,
  File02Icon,
  ListViewIcon,
  Megaphone01Icon,
  PencilEdit02Icon,
  StarIcon,
  TargetDollarIcon,
  UndoIcon,
  UserAdd01Icon,
  UserBlock01Icon,
  ViewIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { TimelineCategory } from '@/src/lib/crm-timeline/types'

type IconType = typeof Activity01Icon

export const CATEGORY_ICONS: Record<TimelineCategory, IconType> = {
  CAPTURE: UserAdd01Icon,
  PROFILE_CHANGE: PencilEdit02Icon,
  LIST_MEMBERSHIP: ListViewIcon,
  CAMPAIGN_RECEIVED: Megaphone01Icon,
  CONTENT_ACCESSED: ViewIcon,
  CLICK_REPLY: Cursor01Icon,
  CONVERSATION: Comment01Icon,
  SCORE_CHANGE: StarIcon,
  COMMERCIAL_MOVE: ChartUpIcon,
  PROPOSAL_NEGOTIATION: File02Icon,
  SALE_WON_LOST: TargetDollarIcon,
  CANCELLATION: CancelCircleIcon,
  AUTOMATION_REVERTED: UndoIcon,
  COMMS_BLOCK_OPTOUT: UserBlock01Icon,
}

export const CATEGORY_TONES: Record<TimelineCategory, string> = {
  CAPTURE: 'text-emerald-600',
  PROFILE_CHANGE: 'text-blue-600',
  LIST_MEMBERSHIP: 'text-violet-600',
  CAMPAIGN_RECEIVED: 'text-primary',
  CONTENT_ACCESSED: 'text-primary',
  CLICK_REPLY: 'text-primary',
  CONVERSATION: 'text-sky-600',
  SCORE_CHANGE: 'text-amber-600',
  COMMERCIAL_MOVE: 'text-blue-600',
  PROPOSAL_NEGOTIATION: 'text-indigo-600',
  SALE_WON_LOST: 'text-emerald-600',
  CANCELLATION: 'text-rose-600',
  AUTOMATION_REVERTED: 'text-orange-600',
  COMMS_BLOCK_OPTOUT: 'text-rose-600',
}
