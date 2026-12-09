'use client'

import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import type { FeatureKey } from '@/src/config/features'
import { useWorkspaceFeatures } from '@/src/hooks/use-feature-flags'
import { QueryStatusView } from './whatsapp/query-error-state'

/**
 * Esconde UI de uma feature desligada para o workspace (catálogo em
 * src/config/features.ts). É só apresentação — o bloqueio real está no
 * service (`assertFeature`). Enquanto carrega (ou tenta de novo depois de um
 * 429) mostra um esqueleto e o estado de nova tentativa, e se a leitura falhar
 * mostra o erro com "Tentar de novo": nunca uma página em branco nem um falso
 * "não está disponível".
 */
export function FeatureGate({
  workspaceId,
  feature,
  children,
  fallback = null,
}: {
  workspaceId: string
  feature: FeatureKey
  children: ReactNode
  fallback?: ReactNode
}) {
  const features = useWorkspaceFeatures(workspaceId)
  return (
    <QueryStatusView
      query={features}
      fallback='Não foi possível carregar as funcionalidades do workspace.'
      skeleton={<Skeleton className='h-40 w-full' />}
    >
      {features.data?.[feature] ? children : fallback}
    </QueryStatusView>
  )
}

/** Aviso padrão para páginas inteiras de uma feature desligada. */
export function FeatureUnavailable({ title }: { title: string }) {
  return (
    <div className='mx-auto flex max-w-md flex-col items-center gap-1 rounded-lg border border-dashed p-8 text-center'>
      <p className='font-medium text-sm'>{title} não está disponível</p>
      <p className='text-muted-foreground text-sm'>
        Esta funcionalidade não está ativada neste workspace. Peça a um
        administrador para ativá-la em Ajustes, ou fale com a Stratus Telecom se
        ela não aparecer por lá.
      </p>
    </div>
  )
}
