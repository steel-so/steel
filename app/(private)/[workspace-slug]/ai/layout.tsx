import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import {
  ContextHeader,
  ContextSidebar,
} from '@/app/_components/navigation/sidebar-context'
import { SteelAiProvider } from '@/app/_components/steel-ai/steel-ai-context'
import { SteelAiNewAgentButton } from '@/app/_components/steel-ai/steel-ai-new-agent-button'
import { SteelAiSidebar } from '@/app/_components/steel-ai/steel-ai-sidebar'
import { getAuthSession } from '@/src/lib/auth-session'
import { isPrivilegedRole } from '@/src/services/authz'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Steel AI | Steel',
  description: 'Converse com o Steel AI para consultar e executar tarefas.',
}

export default async function AiLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ 'workspace-slug': string }>
}) {
  const { 'workspace-slug': slug } = await params
  const session = await getAuthSession()
  if (!session.ok) redirect('/sign-in')

  const membership = await MembershipService.getByUserAndSlug(
    session.value.user.id,
    slug,
  )
  if (!membership.ok || !membership.value) notFound()

  const firstName = (session.value.user.name ?? '').trim().split(/\s+/)[0] ?? ''

  return (
    <SteelAiProvider
      value={{
        workspaceId: membership.value.workspaceId,
        slug,
        firstName,
        userId: session.value.user.id,
        isAdmin: isPrivilegedRole(membership.value.role),
      }}
    >
      <div className='hidden h-full shrink-0 md:block'>
        <ContextSidebar>
          <ContextHeader
            title='Steel AI'
            actions={<SteelAiNewAgentButton />}
          />
          <SteelAiSidebar />
        </ContextSidebar>
      </div>
      {children}
    </SteelAiProvider>
  )
}
