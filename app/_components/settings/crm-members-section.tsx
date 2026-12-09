'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CRM_TABLE_TOUR_ANCHORS,
  CrmRecordTable,
  type RecordColumn,
} from '@/app/_components/crm/records/crm-record-table'
import { useRecordSearch } from '@/app/_components/crm/records/use-record-search'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { notify } from '@/lib/notify'
import { setMemberProfile, useProfiles } from '@/src/hooks/use-profile'
import type { WorkspaceMemberDTO } from '@/types/membership'

type ApiResponse<T> = { success: boolean; data?: T; message?: string }

const ROLE_LABEL: Record<string, string> = {
  OWNER: 'Proprietário',
  ADMIN: 'Administrador',
  MEMBER: 'Membro',
}

type MemberRow = WorkspaceMemberDTO & { id: string }

const NO_PROFILE = '__none__'
const DEFAULT_PROFILE_LABEL = 'Padrão do papel'

const memberSearchText = (member: MemberRow) =>
  `${member.name} ${member.email} ${ROLE_LABEL[member.role] ?? member.role}`

export function CrmMembersSection({
  workspaceId,
  basePath = '/api/workspaces',
}: {
  workspaceId: string
  basePath?: string
}) {
  const [members, setMembers] = useState<WorkspaceMemberDTO[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { profiles } = useProfiles(workspaceId, basePath)

  const refetch = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const res = await fetch(`${basePath}/${workspaceId}/members`)
      const json: ApiResponse<WorkspaceMemberDTO[]> = await res.json()
      if (json.success && json.data) setMembers(json.data)
      else setError(json.message ?? 'Não foi possível carregar os membros.')
    } catch {
      setError('Erro de rede. Tente novamente.')
    } finally {
      setIsLoading(false)
    }
  }, [workspaceId, basePath])

  useEffect(() => {
    refetch()
  }, [refetch])

  async function handleProfileChange(userId: string, profileId: string) {
    const nextId = profileId === NO_PROFILE ? null : profileId
    const result = await setMemberProfile(workspaceId, userId, nextId, basePath)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível atualizar o perfil.')
      return
    }
    setMembers((prev) =>
      prev.map((m) => (m.userId === userId ? { ...m, profileId: nextId } : m)),
    )
  }

  const rows = useMemo(
    () => members.map((member) => ({ ...member, id: member.userId })),
    [members],
  )
  const { search, setSearch, filtered } = useRecordSearch(
    rows,
    memberSearchText,
  )
  const profileName = (profileId: string | null) =>
    profiles.find((profile) => profile.id === profileId)?.name ??
    DEFAULT_PROFILE_LABEL

  const columns: RecordColumn<MemberRow>[] = [
    {
      key: 'name',
      header: 'Membro',
      cell: (member) => (
        <div>
          <p className='font-medium text-sm'>{member.name}</p>
          <p className='text-muted-foreground text-xs'>{member.email}</p>
        </div>
      ),
      sortValue: (member) => member.name,
    },
    {
      key: 'role',
      header: 'Papel',
      cell: (member) => (
        <Badge variant='secondary'>
          {ROLE_LABEL[member.role] ?? member.role}
        </Badge>
      ),
      sortValue: (member) => ROLE_LABEL[member.role] ?? member.role,
    },
    {
      key: 'profile',
      header: 'Perfil de acesso',
      cell: (member) => (
        <Select
          value={member.profileId ?? NO_PROFILE}
          onValueChange={(value) =>
            value && handleProfileChange(member.userId, value)
          }
        >
          <SelectTrigger
            className='w-48'
            aria-label={`Perfil de acesso de ${member.name}`}
          >
            <SelectValue placeholder={DEFAULT_PROFILE_LABEL} />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              <SelectItem value={NO_PROFILE}>
                {DEFAULT_PROFILE_LABEL}
              </SelectItem>
              {profiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      ),
      sortValue: (member) => profileName(member.profileId),
    },
  ]

  return (
    <div className='flex max-h-[28rem] min-h-0 flex-col overflow-hidden rounded-lg border border-border'>
      <CrmRecordTable
        title='Membros'
        total={rows.length}
        rows={filtered}
        columns={columns}
        search={search}
        onSearch={setSearch}
        searchPlaceholder='Buscar membros'
        isLoading={isLoading}
        emptyLabel='Nenhum membro encontrado.'
        error={error}
        onRetry={() => void refetch()}
        tourAnchors={CRM_TABLE_TOUR_ANCHORS}
      />
    </div>
  )
}
