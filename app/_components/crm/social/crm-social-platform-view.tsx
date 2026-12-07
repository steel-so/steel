'use client'

import { useState } from 'react'
import { CrmFacebookStudio } from './crm-facebook-studio'
import { CrmGoogleAdsStudio } from './crm-google-ads-studio'
import { CrmGoogleAnalyticsStudio } from './crm-google-analytics-studio'
import { CrmInstagramStudio } from './crm-instagram-studio'
import { CrmSocialAccountSwitcher } from './crm-social-account-switcher'
import { CrmTiktokStudio } from './crm-tiktok-studio'
import { CrmYoutubeStudio } from './crm-youtube-studio'
import type { CrmSocialPlatformMeta } from './social-platform-meta'

/** Plataformas com suporte a múltiplas contas conectadas (ver crm-social multi-account). */
const MULTI_ACCOUNT_PLATFORMS = new Set(['FACEBOOK', 'INSTAGRAM'])

export function CrmSocialPlatformView({
  workspaceId,
  meta,
}: {
  workspaceId: string
  meta: CrmSocialPlatformMeta
}) {
  // Persiste a conta escolhida por workspace+plataforma — sem isso, trocar
  // de página reseta a seleção pra "primária" a cada visita.
  const storageKey = `steel:crm-social-connection:${workspaceId}:${meta.platform}`
  const [connectionId, setConnectionId] = useState<string | undefined>(() => {
    if (typeof window === 'undefined') return undefined
    return window.localStorage.getItem(storageKey) ?? undefined
  })

  function handleConnectionChange(next: string | undefined) {
    setConnectionId(next)
    if (next) window.localStorage.setItem(storageKey, next)
    else window.localStorage.removeItem(storageKey)
  }

  const supportsMultiAccount = MULTI_ACCOUNT_PLATFORMS.has(meta.platform)

  const studio = (
    <>
      {meta.platform === 'FACEBOOK' && (
        <CrmFacebookStudio
          workspaceId={workspaceId}
          connectionId={connectionId}
        />
      )}
      {meta.platform === 'TIKTOK' && (
        <CrmTiktokStudio workspaceId={workspaceId} />
      )}
      {meta.platform === 'YOUTUBE' && (
        <CrmYoutubeStudio workspaceId={workspaceId} />
      )}
      {meta.platform === 'GOOGLE_ANALYTICS' && (
        <CrmGoogleAnalyticsStudio workspaceId={workspaceId} />
      )}
      {meta.platform === 'GOOGLE_ADS' && (
        <CrmGoogleAdsStudio workspaceId={workspaceId} />
      )}
    </>
  )

  return (
    <div className='flex h-full w-full min-h-0 flex-col'>
      {supportsMultiAccount && (
        <div className='flex h-11 shrink-0 items-center justify-end border-b border-border/70 px-5'>
          <CrmSocialAccountSwitcher
            workspaceId={workspaceId}
            platform={meta.platform}
            platformSlug={meta.slug}
            connectionId={connectionId}
            onConnectionChange={handleConnectionChange}
          />
        </div>
      )}
      {meta.platform === 'INSTAGRAM' ? (
        <div className='min-h-0 flex-1'>
          <CrmInstagramStudio
            workspaceId={workspaceId}
            connectionId={connectionId}
          />
        </div>
      ) : (
        <div className='h-full min-h-0 flex-1 overflow-y-scroll p-6'>
          {studio}
        </div>
      )}
    </div>
  )
}
