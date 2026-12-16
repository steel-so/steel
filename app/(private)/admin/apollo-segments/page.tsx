import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ApolloCatalogPanel } from '@/app/_components/admin/apollo-catalog/apollo-catalog-panel'
import {
  AdminPage,
  AdminPageHeader,
} from '@/app/_components/admin/shell/admin-page'
import { getAuthSession } from '@/src/lib/auth-session'

// Página de sessão (admin): bloqueia de propósito; `loading.tsx` cobre.
export const instant = false

export const metadata: Metadata = {
  title: 'Segmentos Apollo | Admin | Steel',
  description: 'Catálogo global de segmentos e palavras-chave da Apollo',
}

export default async function AdminApolloSegmentsPage() {
  const session = await getAuthSession()
  if (!session.ok) redirect('/sign-in')

  return (
    <AdminPage>
      <AdminPageHeader
        title='Segmentos Apollo'
        crumbs={[{ label: 'Segmentos Apollo' }]}
        description='Catálogo global usado na busca da Apollo em todos os workspaces. Revise os candidatos e ative só o que estiver aprovado.'
      />
      <ApolloCatalogPanel />
    </AdminPage>
  )
}
