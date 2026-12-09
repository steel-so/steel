import { redirect } from 'next/navigation'

export default async function CrmPipelinesPage({
  params,
}: {
  params: Promise<{ 'workspace-slug': string }>
}) {
  const { 'workspace-slug': slug } = await params
  redirect(`/${slug}/crm/settings/pipelines`)
}
