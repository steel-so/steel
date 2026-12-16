'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  UpdateApolloKeywordInput,
  UpdateApolloSegmentInput,
} from '@/src/schemas/apollo-catalog.schema'
import type {
  AdminApolloKeywordDTO,
  AdminApolloSegmentDTO,
} from '@/types/apollo-catalog'
import { apiFetchJson } from './_fetch'

export const apolloCatalogKeys = {
  all: ['admin', 'apollo-catalog'] as const,
  keywords: (segmentId: string) =>
    ['admin', 'apollo-catalog', 'keywords', segmentId] as const,
}

export function useAdminApolloSegments() {
  return useQuery({
    queryKey: apolloCatalogKeys.all,
    queryFn: () =>
      apiFetchJson<AdminApolloSegmentDTO[]>(
        '/api/admin/apollo-segments',
        'GET',
        undefined,
        'Erro ao carregar os segmentos',
      ),
  })
}

export function useAdminApolloKeywords(segmentId: string, enabled: boolean) {
  return useQuery({
    queryKey: apolloCatalogKeys.keywords(segmentId),
    queryFn: () =>
      apiFetchJson<AdminApolloKeywordDTO[]>(
        `/api/admin/apollo-segments/${segmentId}/keywords`,
        'GET',
        undefined,
        'Erro ao carregar as palavras-chave',
      ),
    enabled,
  })
}

export function useUpdateApolloSegment() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      ...input
    }: UpdateApolloSegmentInput & { id: string }) =>
      apiFetchJson<AdminApolloSegmentDTO>(
        `/api/admin/apollo-segments/${id}`,
        'PATCH',
        input,
        'Erro ao salvar o segmento',
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: apolloCatalogKeys.all }),
  })
}

export function useUpdateApolloKeyword() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      ...input
    }: UpdateApolloKeywordInput & { id: string }) =>
      apiFetchJson<AdminApolloKeywordDTO>(
        `/api/admin/apollo-keywords/${id}`,
        'PATCH',
        input,
        'Erro ao salvar a palavra-chave',
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: apolloCatalogKeys.all }),
  })
}

export type ApolloSeedSummary = { segments: number; keywordsCreated: number }

export function useSeedApolloSegments() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiFetchJson<ApolloSeedSummary>(
        '/api/admin/apollo-segments/seed',
        'POST',
        undefined,
        'Erro ao carregar os segmentos iniciais',
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: apolloCatalogKeys.all }),
  })
}
