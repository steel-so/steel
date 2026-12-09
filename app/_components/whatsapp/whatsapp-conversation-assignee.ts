/**
 * Who the conversation is with, for the header subtitle. `null` while the
 * member list is unknown: a wrong "outro atendente" is worse than no label.
 */
export function conversationAssigneeLabel({
  assignedUserId,
  assignee,
  membersLoaded,
  currentUserId,
}: {
  assignedUserId: string | null
  assignee: { id: string; name: string } | null | undefined
  membersLoaded: boolean
  currentUserId: string | undefined
}): string | null {
  if (!assignedUserId) return 'Sem responsável (na fila)'
  if (assignedUserId === currentUserId) return 'Com você'
  if (assignee) return `Com ${assignee.name}`
  return membersLoaded ? 'Com outro atendente' : null
}
