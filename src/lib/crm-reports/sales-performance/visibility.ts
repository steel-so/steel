export type ReportsMemberVisibility = 'ALL' | 'OWN'

/**
 * Users named by the user and team filters: both narrow, so with both set it
 * is their intersection. `null` = no restriction asked.
 */
export function requestedUserIds(input: {
  userIds?: readonly string[]
  teamIds?: readonly string[]
  teams: readonly { id: string; memberIds: readonly string[] }[]
}): string[] | null {
  const { userIds, teamIds, teams } = input
  const fromTeams = teamIds?.length
    ? new Set(
        teams
          .filter((team) => teamIds.includes(team.id))
          .flatMap((team) => team.memberIds),
      )
    : null
  if (userIds?.length) {
    return fromTeams ? userIds.filter((id) => fromTeams.has(id)) : [...userIds]
  }
  return fromTeams ? [...fromTeams] : null
}

/**
 * Whose numbers the actor gets. Managers (OWNER/ADMIN) see everyone; a member
 * sees everyone only when the manager enabled it, otherwise just themselves.
 * `null` = every user.
 */
export function resolveVisibleUserIds(input: {
  isPrivileged: boolean
  visibility: ReportsMemberVisibility
  actorId: string
  requested: readonly string[] | null
}): string[] | null {
  const { isPrivileged, visibility, actorId, requested } = input
  if (isPrivileged || visibility === 'ALL') {
    return requested ? [...requested] : null
  }
  if (requested && !requested.includes(actorId)) return []
  return [actorId]
}

export function canSeeTeamTable(input: {
  isPrivileged: boolean
  visibility: ReportsMemberVisibility
}): boolean {
  return input.isPrivileged || input.visibility === 'ALL'
}
