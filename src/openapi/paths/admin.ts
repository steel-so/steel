import { z } from 'zod'
import {
  BackupDownloadQuerySchema,
  ChangeWorkspacePlanSchema,
  ConfirmedWorkspaceActionSchema,
  DeleteWorkspaceSchema,
  ListBackupsQuerySchema,
  SetWorkspaceAllowedIpsSchema,
  SetWorkspaceStatusSchema,
  TriggerBackupSchema,
} from '@/src/schemas/admin.schema'
import {
  UpdateApolloKeywordSchema,
  UpdateApolloSegmentSchema,
} from '@/src/schemas/apollo-catalog.schema'
import { AnalyticsQuerySchema } from '@/src/schemas/admin-analytics.schema'
import { CreateChangelogSchema } from '@/src/schemas/changelog.schema'
import { UpdateCrmNewsletterSettingsSchema } from '@/src/schemas/crm-newsletter.schema'
import { SetFeatureOverrideSchema } from '@/src/schemas/feature-flag.schema'
import { UpdatePlatformAiSettingsSchema } from '@/src/schemas/platform-ai-settings.schema'
import {
  CreatePlatformFlagSchema,
  ListFlagWorkspacesQuerySchema,
  SetFlagWorkspaceSchema,
  SetWorkspaceBetaSchema,
  UpdatePlatformFlagSchema,
} from '@/src/schemas/platform-flag.schema'
import {
  PlatformZapiLineActionSchema,
  SavePlatformZapiLineSchema,
} from '@/src/schemas/platform-zapi-line.schema'
import {
  CreateProfileSchema,
  UpdateProfileSchema,
} from '@/src/schemas/profile.schema'
import { ReleaseDraftRequestSchema } from '@/src/schemas/release-notes.schema'
import { UpdateWhatsAppAgentReportSettingsSchema } from '@/src/schemas/whatsapp-agent-report.schema'
import {
  TriggerWhatsAppArchiveSchema,
  UpdateWhatsAppArchiveSettingsSchema,
} from '@/src/schemas/whatsapp-archive.schema'
import { SetWorkspaceModuleAccessSchema } from '@/src/schemas/workspace-module-access.schema'
import { flag, PLATFORM_ADMIN_ERRORS } from '../common'
import type { ErrorEntry, OpenApiRegistry, RouteConfig } from '../registry'
import {
  AdminAnalyticsDTO,
  AdminApolloKeywordDTO,
  AdminApolloSegmentDTO,
  AdminAuditEntryDTO,
  AdminBackupDTO,
  AdminFeatureDTO,
  AdminMetricsDTO,
  AdminOperationDTO,
  AdminOverviewDTO,
  AdminServerDTO,
  AdminWorkspaceDetailDTO,
  AdminWorkspaceRecordDTO,
  AdminWorkspaceSummaryDTO,
  ChangelogDetailDTO,
  ChangelogReleaseDraftDTO,
  ChangelogSummaryDTO,
  PlatformAiSettingsDTO,
  PlatformFlagDTO,
  PlatformFlagWorkspaceDTO,
  PlatformZapiLineDTO,
  PlatformZapiLineQrCodeDTO,
} from '../schemas/admin'
import {
  MediaUrlDTO,
  ModuleAccessDTO,
  ModuleAccessSummaryDTO,
  ProfileDTO,
  WorkspaceMemberDTO,
} from '../schemas/core'
import { CrmNewsletterUsageDTO } from '../schemas/crm/newsletter-issues'
import { WhatsAppAgentReportSettingsDTO } from '../schemas/whatsapp-agent-report'
import {
  WhatsAppArchiveDTO,
  WhatsAppArchiveOverviewDTO,
  WhatsAppArchiveSettingsDTO,
} from '../schemas/whatsapp-archive'

/**
 * Painel do admin global (`/admin`). Todas as rotas exigem sessão de um
 * admin da plataforma (`assertPlatformAdmin`); as ações destrutivas exigem
 * motivo (vai para a auditoria) e, quando irreversíveis, a confirmação do slug.
 */

const ADMIN_NOTE = 'Só admin global da plataforma.'
const WORKSPACE_NOT_FOUND: ErrorEntry = {
  code: 'RESOURCE_NOT_FOUND',
  message: 'Workspace not found',
  when: 'Workspace inexistente',
}

function admin(
  route: Omit<RouteConfig, 'errors'> & { errors?: ErrorEntry[] },
): RouteConfig {
  return {
    ...route,
    description: route.description
      ? `${route.description}\n\n${ADMIN_NOTE}`
      : ADMIN_NOTE,
    errors: [...PLATFORM_ADMIN_ERRORS, ...(route.errors ?? [])],
  }
}

const SetProfileSchema = z.object({
  profileId: z
    .string()
    .min(1)
    .nullable()
    .meta({ description: '`null` remove o perfil.' }),
})

const routes: RouteConfig[] = [
  admin({
    method: 'get',
    path: '/admin/server',
    tags: ['Admin · Servidor'],
    summary: 'Análise do servidor',
    description:
      'Foto atual do servidor: CPU, memória, disco e rede do host, containers Docker (quando o socket está montado), PostgreSQL e Redis.',
    responses: { 200: { description: 'Snapshot.', schema: AdminServerDTO } },
  }),
  admin({
    method: 'get',
    path: '/admin/feature-flags',
    tags: ['Admin · Feature flags'],
    summary: 'Listar flags da plataforma',
    responses: {
      200: { description: 'Flags.', schema: z.array(PlatformFlagDTO) },
    },
  }),
  admin({
    method: 'post',
    path: '/admin/feature-flags',
    tags: ['Admin · Feature flags'],
    summary: 'Criar flag da plataforma',
    consent: true,
    body: {
      schema: CreatePlatformFlagSchema,
      example: {
        key: 'crm.new-editor',
        name: 'Novo editor',
        enabled: false,
        betaEnabled: true,
      },
    },
    responses: {
      201: { description: 'Flag criada.', schema: PlatformFlagDTO },
    },
    errors: ['CONFLICT'],
  }),
  admin({
    method: 'patch',
    path: '/admin/feature-flags/{id}',
    params: { id: 'ID da flag.' },
    tags: ['Admin · Feature flags'],
    summary: 'Atualizar flag da plataforma',
    consent: true,
    body: UpdatePlatformFlagSchema,
    responses: {
      200: { description: 'Flag atualizada.', schema: PlatformFlagDTO },
    },
    errors: ['RESOURCE_NOT_FOUND'],
  }),
  admin({
    method: 'delete',
    path: '/admin/feature-flags/{id}',
    params: { id: 'ID da flag.' },
    tags: ['Admin · Feature flags'],
    summary: 'Excluir flag da plataforma',
    consent: true,
    responses: {
      200: {
        description: 'Flag excluída.',
        schema: z.object({ id: z.string() }),
      },
    },
    errors: ['RESOURCE_NOT_FOUND'],
  }),
  admin({
    method: 'put',
    path: '/admin/feature-flags/{id}/workspaces',
    params: { id: 'ID da flag.' },
    tags: ['Admin · Feature flags'],
    summary: 'Liberar ou retirar a flag de um workspace',
    consent: true,
    body: SetFlagWorkspaceSchema,
    responses: {
      200: { description: 'Flag atualizada.', schema: PlatformFlagDTO },
    },
    errors: ['RESOURCE_NOT_FOUND'],
  }),
  admin({
    method: 'get',
    path: '/admin/feature-flags/workspaces',
    tags: ['Admin · Feature flags'],
    summary: 'Workspaces para liberar flags',
    description:
      'Busca por nome ou slug. Com `flagId`, cada item traz `granted` (a flag está liberada para ele).',
    query: ListFlagWorkspacesQuerySchema,
    responses: {
      200: {
        description: 'Workspaces.',
        schema: z.array(PlatformFlagWorkspaceDTO),
      },
    },
  }),
  admin({
    method: 'patch',
    path: '/admin/feature-flags/workspaces',
    tags: ['Admin · Feature flags'],
    summary: 'Marcar ou desmarcar um workspace como beta',
    consent: true,
    body: SetWorkspaceBetaSchema,
    responses: {
      200: { description: 'Workspace.', schema: PlatformFlagWorkspaceDTO },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'get',
    path: '/admin/apollo-segments',
    tags: ['Admin · Catálogo Apollo'],
    summary: 'Listar segmentos do catálogo da Apollo',
    description:
      'Catálogo global (igual para todos os workspaces), com a contagem de palavras-chave. Segmentos inativos estão pendentes de revisão.',
    responses: {
      200: {
        description: 'Segmentos.',
        schema: z.array(AdminApolloSegmentDTO),
      },
    },
  }),
  admin({
    method: 'patch',
    path: '/admin/apollo-segments/{id}',
    params: { id: 'ID do segmento.' },
    tags: ['Admin · Catálogo Apollo'],
    summary: 'Editar, ativar ou desativar um segmento',
    consent: true,
    body: UpdateApolloSegmentSchema,
    responses: {
      200: { description: 'Segmento.', schema: AdminApolloSegmentDTO },
    },
    errors: ['RESOURCE_NOT_FOUND'],
  }),
  admin({
    method: 'post',
    path: '/admin/apollo-segments/seed',
    tags: ['Admin · Catálogo Apollo'],
    summary: 'Carregar os segmentos iniciais do catálogo',
    description:
      'Cria os segmentos candidatos (inativos) e suas palavras-chave de origem. Idempotente: não altera nem reativa o que já existe, inclusive palavras-chave desligadas.',
    consent: true,
    responses: {
      200: {
        description: 'Quantos segmentos foram avaliados e palavras criadas.',
        schema: z.object({
          segments: z.number().int(),
          keywordsCreated: z.number().int(),
        }),
      },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/apollo-segments/{id}/keywords',
    params: { id: 'ID do segmento.' },
    tags: ['Admin · Catálogo Apollo'],
    summary: 'Palavras-chave de um segmento',
    description: 'Com a última contagem (sem custo) de cada uma.',
    responses: {
      200: {
        description: 'Palavras-chave.',
        schema: z.array(AdminApolloKeywordDTO),
      },
    },
  }),
  admin({
    method: 'patch',
    path: '/admin/apollo-keywords/{id}',
    params: { id: 'ID da palavra-chave.' },
    tags: ['Admin · Catálogo Apollo'],
    summary: 'Ligar ou desligar uma palavra-chave',
    consent: true,
    body: UpdateApolloKeywordSchema,
    responses: {
      200: { description: 'Palavra-chave.', schema: AdminApolloKeywordDTO },
    },
    errors: ['RESOURCE_NOT_FOUND'],
  }),
  admin({
    method: 'get',
    path: '/admin/overview',
    tags: ['Admin · Métricas'],
    summary: 'Visão geral da plataforma',
    description:
      'Mesmos dados da página `/admin`: workspaces, usuários, MRR, cadastros e ações recentes, filas, status, backups e operações.',
    responses: {
      200: { description: 'Visão geral.', schema: AdminOverviewDTO },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/metrics',
    tags: ['Admin · Métricas'],
    summary: 'Métricas de uso e receita',
    description:
      'Clientes ativos, MRR, churn por mês e uso por módulo/workspace na janela.',
    responses: { 200: { description: 'Métricas.', schema: AdminMetricsDTO } },
  }),
  admin({
    method: 'get',
    path: '/admin/analytics',
    tags: ['Admin · Métricas'],
    summary: 'Analytics de requisições (Axiom) e filas',
    description:
      'Uma aba por chamada: `overview` (req/min, erros 4xx/5xx, latência p50/p95/p99, usuários/workspaces únicos), `routes` (rotas normalizadas), `route` (detalhe de uma rota — exige `route`), `errors`, `access` (país/cidade, navegador, dispositivo) e `jobs` (BullMQ). Os dados vêm dos logs de requisição no Axiom (APL) com cache de 45 s; cada painel falha sozinho. Sem `AXIOM_QUERY_TOKEN` responde `unconfigured: true`.',
    query: AnalyticsQuerySchema,
    responses: {
      200: { description: 'Aba do painel.', schema: AdminAnalyticsDTO },
    },
    errors: [
      {
        code: 'RESOURCE_NOT_FOUND',
        message: 'Workspace not found',
        when: 'Filtro `workspace` inexistente (aba `access`)',
      },
    ],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces',
    tags: ['Admin · Workspaces'],
    summary: 'Listar todos os workspaces',
    responses: {
      200: {
        description: 'Workspaces.',
        schema: z.array(AdminWorkspaceSummaryDTO),
      },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}',
    tags: ['Admin · Workspaces'],
    summary: 'Detalhe de um workspace',
    responses: {
      200: { description: 'Workspace.', schema: AdminWorkspaceRecordDTO },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}/members',
    tags: ['Admin · Workspaces'],
    summary: 'Membros de um workspace',
    responses: {
      200: { description: 'Membros.', schema: z.array(WorkspaceMemberDTO) },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'patch',
    path: '/admin/workspaces/{id}/members/{userId}/profile',
    tags: ['Admin · Workspaces'],
    summary: 'Atribuir perfil a um membro',
    params: { userId: 'ID do usuário membro.' },
    consent: true,
    body: SetProfileSchema,
    responses: {
      200: { description: 'Perfil atribuído.', schema: flag('updated') },
    },
    errors: ['PROFILE_NOT_FOUND', WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}/profiles',
    tags: ['Admin · Workspaces'],
    summary: 'Perfis de acesso de um workspace',
    responses: { 200: { description: 'Perfis.', schema: z.array(ProfileDTO) } },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'post',
    path: '/admin/workspaces/{id}/profiles',
    tags: ['Admin · Workspaces'],
    summary: 'Criar perfil de acesso num workspace',
    consent: true,
    body: CreateProfileSchema,
    responses: { 201: { description: 'Perfil criado.', schema: ProfileDTO } },
    errors: ['PROFILE_NAME_TAKEN', WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'patch',
    path: '/admin/workspaces/{id}/profiles/{profileId}',
    tags: ['Admin · Workspaces'],
    summary: 'Atualizar perfil de acesso',
    params: { profileId: 'ID do perfil.' },
    consent: true,
    body: UpdateProfileSchema,
    responses: {
      200: { description: 'Perfil atualizado.', schema: ProfileDTO },
    },
    errors: [
      'PROFILE_NOT_FOUND',
      'PROFILE_NAME_TAKEN',
      'PROFILE_SYSTEM_PROTECTED',
    ],
  }),
  admin({
    method: 'delete',
    path: '/admin/workspaces/{id}/profiles/{profileId}',
    tags: ['Admin · Workspaces'],
    summary: 'Excluir perfil de acesso',
    params: { profileId: 'ID do perfil.' },
    consent: true,
    responses: { 200: { description: 'Perfil excluído.', schema: null } },
    errors: ['PROFILE_NOT_FOUND', 'PROFILE_SYSTEM_PROTECTED', 'PROFILE_IN_USE'],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}/module-access',
    tags: ['Admin · Workspaces'],
    summary: 'Módulos do workspace',
    description:
      'Os três módulos (SERVICE_DESK, CRM, COMMUNICATION), incluindo os nunca concedidos.',
    responses: {
      200: {
        description: 'Acesso por módulo.',
        schema: z.array(ModuleAccessSummaryDTO),
      },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'patch',
    path: '/admin/workspaces/{id}/module-access',
    tags: ['Admin · Workspaces'],
    summary: 'Habilitar/desabilitar módulo',
    consent: true,
    body: SetWorkspaceModuleAccessSchema,
    responses: {
      200: { description: 'Acesso atualizado.', schema: ModuleAccessDTO },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}/features',
    tags: ['Admin · Workspaces'],
    summary: 'Feature flags do workspace',
    description:
      'Catálogo de features com o default do plano, o override vigente (ou expirado) e o valor efetivo.',
    responses: {
      200: { description: 'Features.', schema: z.array(AdminFeatureDTO) },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'patch',
    path: '/admin/workspaces/{id}/features',
    tags: ['Admin · Workspaces'],
    summary: 'Override de feature flag',
    description:
      '`enabled: true|false` força a feature; `enabled: null` remove o override (volta ao default do plano). `expiresAt` opcional (no futuro) faz o override deixar de valer sozinho.',
    consent: true,
    body: {
      schema: SetFeatureOverrideSchema,
      example: {
        key: 'crm.aiAssistant',
        enabled: true,
        note: 'Piloto comercial',
        expiresAt: '2026-12-31T23:59:59-03:00',
      },
    },
    responses: {
      200: {
        description: 'Features atualizadas.',
        schema: z.array(AdminFeatureDTO),
      },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'patch',
    path: '/admin/workspaces/{id}/plan',
    tags: ['Admin · Workspaces'],
    summary: 'Trocar plano manualmente',
    description:
      'Para contratos fora da AbacatePay. Motivo obrigatório (auditoria).',
    consent: true,
    body: ChangeWorkspacePlanSchema,
    responses: {
      200: {
        description: 'Workspace com o novo plano.',
        schema: AdminWorkspaceDetailDTO,
      },
    },
    errors: [WORKSPACE_NOT_FOUND, 'WORKSPACE_STATUS_CONFLICT'],
  }),
  admin({
    method: 'patch',
    path: '/admin/workspaces/{id}/allowed-ips',
    tags: ['Admin · Workspaces'],
    summary: 'Definir IPs permitidos do workspace',
    description:
      'Allowlist de IPs/CIDRs de origem. Fora dela, app e API respondem `WORKSPACE_IP_NOT_ALLOWED`; lista vazia libera qualquer rede. Motivo obrigatório (auditoria).',
    consent: true,
    body: {
      schema: SetWorkspaceAllowedIpsSchema,
      example: {
        allowedIps: ['200.1.2.3', '200.1.2.0/24'],
        reason: 'Cliente bancário: acesso só pelas redes internas',
      },
    },
    responses: {
      200: {
        description: 'Workspace com a allowlist atualizada.',
        schema: AdminWorkspaceDetailDTO,
      },
    },
    errors: [WORKSPACE_NOT_FOUND, 'WORKSPACE_STATUS_CONFLICT'],
  }),
  admin({
    method: 'patch',
    path: '/admin/workspaces/{id}/status',
    tags: ['Admin · Workspaces'],
    summary: 'Suspender ou reativar workspace',
    description:
      '`suspend` bloqueia todos os membros (UI e API respondem `WORKSPACE_SUSPENDED`); `reactivate` libera. Motivo obrigatório (auditoria).',
    consent: true,
    body: {
      schema: SetWorkspaceStatusSchema,
      example: { action: 'suspend', reason: 'Inadimplência há 60 dias' },
    },
    responses: {
      200: {
        description: 'Workspace atualizado.',
        schema: AdminWorkspaceDetailDTO,
      },
    },
    errors: [
      WORKSPACE_NOT_FOUND,
      'WORKSPACE_STATUS_CONFLICT',
      'WORKSPACE_OPERATION_IN_PROGRESS',
    ],
  }),
  admin({
    method: 'post',
    path: '/admin/workspaces/{id}/deletion',
    tags: ['Admin · Workspaces'],
    summary: 'Excluir workspace definitivamente',
    description:
      'Assíncrono (202): o worker faz um backup de segurança do workspace, cancela as assinaturas ativas na AbacatePay e só então apaga dados e arquivos. Se algum cancelamento falhar a operação é barrada e nada é apagado — reenvie com `ignoreSubscriptionCancelFailure: true` para seguir mesmo assim (as assinaturas ficam registradas para cancelamento manual). Confirme digitando o slug em `confirmSlug`. Acompanhe por `GET /admin/operations/{id}`.',
    consent: true,
    body: {
      schema: DeleteWorkspaceSchema,
      example: {
        confirmSlug: 'acme',
        reason: 'Encerramento de contrato a pedido do cliente',
        ignoreSubscriptionCancelFailure: false,
      },
    },
    responses: {
      202: { description: 'Exclusão enfileirada.', schema: AdminOperationDTO },
    },
    errors: [
      WORKSPACE_NOT_FOUND,
      'WORKSPACE_CONFIRMATION_MISMATCH',
      'WORKSPACE_OPERATION_IN_PROGRESS',
      'WORKSPACE_STATUS_CONFLICT',
    ],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}/audit',
    tags: ['Admin · Workspaces'],
    summary: 'Trilha de auditoria do admin no workspace',
    description:
      'Ações do admin global sobre o workspace, mais recentes primeiro.',
    responses: {
      200: {
        description: 'Entradas de auditoria.',
        schema: z.array(AdminAuditEntryDTO),
      },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/operations',
    tags: ['Admin · Backups e operações'],
    summary: 'Operações recentes',
    description:
      'Exclusões e restaurações de workspace, mais recentes primeiro.',
    query: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string', description: 'Filtra por workspace.' },
      },
    },
    responses: {
      200: { description: 'Operações.', schema: z.array(AdminOperationDTO) },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/operations/{id}',
    tags: ['Admin · Backups e operações'],
    summary: 'Progresso de uma operação',
    description: 'Usado em polling pela UI durante exclusões/restaurações.',
    params: { id: 'ID da operação.' },
    responses: { 200: { description: 'Operação.', schema: AdminOperationDTO } },
    errors: ['RESOURCE_NOT_FOUND'],
  }),
  admin({
    method: 'get',
    path: '/admin/backups',
    tags: ['Admin · Backups e operações'],
    summary: 'Listar backups',
    description:
      'Backups FULL e por workspace, mais recentes primeiro, com a localização (MinIO local e/ou cópia offsite).',
    query: ListBackupsQuerySchema,
    responses: {
      200: {
        description: 'Backups.',
        schema: z.object({
          backups: z.array(AdminBackupDTO),
          offsiteConfigured: z
            .boolean()
            .meta({ description: '`BACKUP_OFFSITE_*` configurado.' }),
        }),
      },
    },
  }),
  admin({
    method: 'post',
    path: '/admin/backups',
    tags: ['Admin · Backups e operações'],
    summary: 'Disparar backup',
    description:
      '`{ "scope": "FULL" }` ou `{ "scope": "WORKSPACE", "workspaceId": "..." }`. Assíncrono (202): o worker roda o `pg_dump`.',
    consent: true,
    body: {
      schema: TriggerBackupSchema,
      example: { scope: 'WORKSPACE', workspaceId: 'ckv9x2p0h0000ws7d3k1e5abc' },
    },
    responses: {
      202: {
        description: 'Backup enfileirado.',
        schema: z.object({ jobId: z.string() }),
      },
    },
    errors: [
      WORKSPACE_NOT_FOUND,
      { code: 'CONFLICT', when: 'Já há backup em andamento' },
      'INTERNAL_SERVER_ERROR',
    ],
  }),
  admin({
    method: 'post',
    path: '/admin/backups/{id}/download-link',
    tags: ['Admin · Backups e operações'],
    summary: 'Gerar link de download',
    description:
      'Link assinado (`exp` + `sig`), válido por 5 minutos, para `GET /admin/backups/{id}/download`.',
    params: { id: 'ID do backup.' },
    responses: {
      200: {
        description: 'Link assinado.',
        schema: z.object({ url: z.string(), expiresAt: z.iso.datetime() }),
      },
    },
    errors: ['BACKUP_NOT_FOUND'],
  }),
  admin({
    method: 'get',
    path: '/admin/backups/{id}/download',
    tags: ['Admin · Backups e operações'],
    summary: 'Baixar arquivo do backup',
    description:
      'Transmite o arquivo como está no MinIO (cifrado com `CONNECTION_SECRETS`). Exige a sessão do admin **e** a assinatura gerada em `download-link`.',
    params: { id: 'ID do backup.' },
    query: BackupDownloadQuerySchema,
    queryValidationError: false,
    responses: {
      200: {
        description: 'Arquivo do backup (`Content-Disposition: attachment`).',
        envelope: false,
        contentType: 'application/octet-stream',
        schema: { type: 'string', format: 'binary' },
      },
    },
    errors: [
      {
        code: 'BACKUP_DOWNLOAD_LINK_INVALID',
        message: 'Link de download inválido ou expirado',
      },
      'BACKUP_NOT_FOUND',
      { code: 'STORAGE_ERROR', message: 'Arquivo do backup indisponível' },
    ],
  }),
  admin({
    method: 'post',
    path: '/admin/backups/{id}/restore',
    tags: ['Admin · Backups e operações'],
    summary: 'Restaurar workspace a partir de backup',
    description:
      'Só backups `WORKSPACE` concluídos. Assíncrono (202): o worker faz um backup de segurança do estado atual e restaura. Confirme com o slug em `confirmSlug`.',
    params: { id: 'ID do backup.' },
    consent: true,
    body: ConfirmedWorkspaceActionSchema,
    responses: {
      202: {
        description: 'Restauração enfileirada.',
        schema: AdminOperationDTO,
      },
    },
    errors: [
      'BACKUP_NOT_FOUND',
      'BACKUP_NOT_RESTORABLE',
      'WORKSPACE_CONFIRMATION_MISMATCH',
      'WORKSPACE_OPERATION_IN_PROGRESS',
      'WORKSPACE_STATUS_CONFLICT',
    ],
  }),
  admin({
    method: 'get',
    path: '/admin/changelog',
    tags: ['Admin · Changelog'],
    summary: 'Listar e-mails de novidades',
    responses: {
      200: { description: 'Changelogs.', schema: z.array(ChangelogSummaryDTO) },
    },
  }),
  admin({
    method: 'post',
    path: '/admin/changelog',
    tags: ['Admin · Changelog'],
    summary: 'Criar e-mail de novidades (rascunho)',
    description:
      'Destinatários por `userIds` e/ou `emails` avulsos (até 5.000 cada). Fica em `DRAFT` até `POST /admin/changelog/{id}/start`.',
    body: CreateChangelogSchema,
    responses: {
      201: { description: 'Rascunho criado.', schema: ChangelogDetailDTO },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/changelog/{id}',
    tags: ['Admin · Changelog'],
    summary: 'Detalhe do e-mail de novidades',
    description: 'Itens e destinatários com o status de envio de cada um.',
    params: { id: 'ID do changelog.' },
    responses: {
      200: { description: 'Changelog.', schema: ChangelogDetailDTO },
    },
    errors: ['CHANGELOG_NOT_FOUND'],
  }),
  admin({
    method: 'post',
    path: '/admin/changelog/{id}/start',
    tags: ['Admin · Changelog'],
    summary: 'Disparar envio',
    description:
      'Enfileira o envio (`QUEUED`); o worker envia e atualiza os contadores.',
    params: { id: 'ID do changelog.' },
    responses: {
      200: { description: 'Envio iniciado.', schema: ChangelogDetailDTO },
    },
    errors: [
      'CHANGELOG_NOT_FOUND',
      { code: 'CHANGELOG_LOCKED', when: 'Já disparado' },
    ],
  }),
  admin({
    method: 'post',
    path: '/admin/changelog/release-draft',
    tags: ['Admin · Changelog'],
    summary: 'Gerar rascunho a partir de release',
    description:
      '`source: github` usa a última release do GitHub (ou os commits, se as notas estiverem vazias); `source: manual` converte notas coladas. Não grava nada — o admin revisa antes de criar.',
    body: ReleaseDraftRequestSchema,
    responses: {
      200: { description: 'Rascunho.', schema: ChangelogReleaseDraftDTO },
    },
    errors: ['RELEASE_NOTES_UNAVAILABLE'],
  }),
  admin({
    method: 'post',
    path: '/admin/changelog/images/upload',
    tags: ['Admin · Changelog'],
    summary: 'Enviar imagem para item de changelog',
    description:
      'Corpo **binário** (não multipart) com o `Content-Type` da imagem. JPEG, PNG ou WebP até 5 MB.',
    rateLimit: 'upload',
    body: {
      contentType: 'image/*',
      schema: { type: 'string', format: 'binary' },
      description: 'Bytes da imagem.',
    },
    responses: { 201: { description: 'Imagem salva.', schema: MediaUrlDTO } },
    errors: [
      { code: 'BAD_REQUEST', message: 'Arquivo muito grande. Máximo 5 MB' },
      {
        code: 'VALIDATION_ERROR',
        message: 'Formato não suportado. Use JPEG, PNG ou WebP',
      },
      'STORAGE_ERROR',
    ],
  }),
  admin({
    method: 'get',
    path: '/admin/changelog/users/search',
    tags: ['Admin · Changelog'],
    summary: 'Buscar usuários para destinatários',
    description: 'Busca global por nome ou e-mail.',
    query: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Termo de busca (vazio lista os primeiros).',
        },
      },
    },
    responses: {
      200: {
        description: 'Usuários.',
        schema: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            email: z.string(),
            image: z.string().nullable(),
          }),
        ),
      },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/ai',
    tags: ['Admin · Steel IA'],
    summary: 'Ajustes de IA da plataforma',
    description:
      'Margem da plataforma e o preço de cada modelo do catálogo (do provedor e cobrado, por 1M tokens).',
    responses: {
      200: { description: 'Ajustes.', schema: PlatformAiSettingsDTO },
    },
  }),
  admin({
    method: 'patch',
    path: '/admin/ai',
    tags: ['Admin · Steel IA'],
    summary: 'Alterar a margem de IA',
    description:
      'Custo de cada chamada = preço do provedor × margem, congelado no consumo. Vale para as chamadas seguintes (até 1 min para todos os processos).',
    consent: true,
    body: {
      schema: UpdatePlatformAiSettingsSchema,
      example: { costMargin: 1.3, reason: 'Cobrir impostos e infraestrutura' },
    },
    responses: {
      200: {
        description: 'Ajustes atualizados.',
        schema: PlatformAiSettingsDTO,
      },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/zapi-line',
    tags: ['Admin · Linha de verificação'],
    summary: 'Linha de verificação da plataforma',
    description:
      'Estado da linha Z-API que responde o "tem WhatsApp?" de todos os workspaces (ADR 0069). Só o ID da instância mascarado e o estado: os tokens nunca saem do servidor.',
    responses: {
      200: {
        description: 'Estado salvo da linha.',
        schema: PlatformZapiLineDTO,
      },
    },
  }),
  admin({
    method: 'put',
    path: '/admin/zapi-line',
    tags: ['Admin · Linha de verificação'],
    summary: 'Salvar ou substituir as credenciais da linha',
    description:
      'ID da instância, token e Client-Token copiados do painel da Z-API (criptografados). A linha volta a desconectada até a leitura do QR Code.',
    consent: true,
    body: {
      schema: SavePlatformZapiLineSchema,
      example: { instanceId: '3C4A5B6C7D8E9F00', token: 'abc123' },
    },
    responses: {
      200: { description: 'Linha salva.', schema: PlatformZapiLineDTO },
    },
  }),
  admin({
    method: 'delete',
    path: '/admin/zapi-line',
    tags: ['Admin · Linha de verificação'],
    summary: 'Remover a linha',
    description:
      'Apaga as credenciais do Steel (a instância segue na Z-API). Sem linha a validação de números fica indisponível. O motivo vai para a auditoria.',
    consent: true,
    body: {
      schema: PlatformZapiLineActionSchema,
      example: { reason: 'Linha aposentada' },
    },
    responses: {
      200: { description: 'Linha removida.', schema: PlatformZapiLineDTO },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/zapi-line/status',
    tags: ['Admin · Linha de verificação'],
    summary: 'Status ao vivo da linha',
    description:
      'Consulta a Z-API e grava o estado (conectada, aguardando QR Code, desconectada ou erro) e o número pareado.',
    responses: {
      200: { description: 'Estado atualizado.', schema: PlatformZapiLineDTO },
    },
  }),
  admin({
    method: 'get',
    path: '/admin/zapi-line/qr-code',
    tags: ['Admin · Linha de verificação'],
    summary: 'QR Code para conectar o número',
    description:
      'Devolve o QR Code enquanto o celular não foi pareado (a tela consulta a cada poucos segundos) ou `connected` quando já está.',
    responses: {
      200: {
        description: 'QR Code ou conexão confirmada.',
        schema: PlatformZapiLineQrCodeDTO,
      },
    },
    errors: [
      {
        code: 'WHATSAPP_PROVIDER_ERROR',
        message: 'Falha ao comunicar com o provedor do WhatsApp',
        when: 'A Z-API recusou as credenciais ou está fora do ar',
      },
      {
        code: 'RESOURCE_NOT_FOUND',
        message: 'Registro não encontrado',
        when: 'Ainda não há credenciais salvas',
      },
    ],
  }),
  admin({
    method: 'post',
    path: '/admin/zapi-line/restart',
    tags: ['Admin · Linha de verificação'],
    summary: 'Reiniciar a linha',
    description:
      'Reinicia a sessão da instância na Z-API e lê o estado de volta. O motivo vai para a auditoria.',
    consent: true,
    body: {
      schema: PlatformZapiLineActionSchema,
      example: { reason: 'Sessão travada' },
    },
    responses: {
      200: {
        description: 'Estado após o reinício.',
        schema: PlatformZapiLineDTO,
      },
    },
    errors: [
      {
        code: 'WHATSAPP_PROVIDER_ERROR',
        message: 'Falha ao comunicar com o provedor do WhatsApp',
        when: 'A Z-API recusou a chamada',
      },
    ],
  }),
  admin({
    method: 'post',
    path: '/admin/zapi-line/disconnect',
    tags: ['Admin · Linha de verificação'],
    summary: 'Desconectar a linha',
    description:
      'Desvincula o celular na Z-API. Os workspaces ficam sem validação até um novo QR Code ser lido; validações em andamento terminam com os números restantes como "não checado". O motivo vai para a auditoria.',
    consent: true,
    body: {
      schema: PlatformZapiLineActionSchema,
      example: { reason: 'Trocar o número da linha' },
    },
    responses: {
      200: { description: 'Linha desconectada.', schema: PlatformZapiLineDTO },
    },
    errors: [
      {
        code: 'WHATSAPP_PROVIDER_ERROR',
        message: 'Falha ao comunicar com o provedor do WhatsApp',
        when: 'A Z-API recusou a chamada',
      },
    ],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}/whatsapp-agent-report',
    tags: ['Admin · Workspaces'],
    summary: 'Relatório de atendentes do workspace',
    description:
      'Se o relatório de desempenho dos atendentes (ADR 0062) está ligado no workspace.',
    responses: {
      200: {
        description: 'Ajuste do workspace.',
        schema: WhatsAppAgentReportSettingsDTO,
      },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'patch',
    path: '/admin/workspaces/{id}/whatsapp-agent-report',
    tags: ['Admin · Workspaces'],
    summary: 'Ligar/desligar o relatório de atendentes',
    description:
      'Liga ou desliga a aba Atendentes em Comunicação › Relatórios. Desligado por padrão. Auditado.',
    consent: true,
    body: {
      schema: UpdateWhatsAppAgentReportSettingsSchema,
      example: { enabled: true },
    },
    responses: {
      200: {
        description: 'Ajuste salvo.',
        schema: WhatsAppAgentReportSettingsDTO,
      },
    },
    errors: [WORKSPACE_NOT_FOUND, 'VALIDATION_ERROR'],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}/whatsapp-archive',
    tags: ['Admin · Workspaces'],
    summary: 'Arquivamento de conversas do workspace',
    description:
      'Arquivamento do WhatsApp para bancos (ADR 0052): se está ativo, a pasta raiz e os pacotes gerados.',
    responses: {
      200: {
        description: 'Arquivamento do workspace.',
        schema: WhatsAppArchiveOverviewDTO,
      },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'patch',
    path: '/admin/workspaces/{id}/whatsapp-archive',
    tags: ['Admin · Workspaces'],
    summary: 'Ligar/desligar o arquivamento de conversas',
    description:
      'Liga ou desliga a geração semanal (segunda 02:00) e completa (dia 1, 02:30) e define a pasta raiz do .zip. Auditado.',
    consent: true,
    body: {
      schema: UpdateWhatsAppArchiveSettingsSchema,
      example: { enabled: true, rootFolderName: 'FIDELIZZAMAIS' },
    },
    responses: {
      200: {
        description: 'Ajustes salvos.',
        schema: WhatsAppArchiveSettingsDTO,
      },
    },
    errors: [WORKSPACE_NOT_FOUND, 'VALIDATION_ERROR'],
  }),
  admin({
    method: 'post',
    path: '/admin/workspaces/{id}/whatsapp-archive/generate',
    tags: ['Admin · Workspaces'],
    summary: 'Gerar pacote do arquivamento agora',
    description:
      '`WEEKLY` (semana anterior) ou `MONTHLY_FULL` (todo o histórico até o fim do mês anterior). Assíncrono (202): o worker monta o .zip. Auditado.',
    consent: true,
    body: { schema: TriggerWhatsAppArchiveSchema, example: { kind: 'WEEKLY' } },
    responses: {
      202: { description: 'Pacote na fila.', schema: WhatsAppArchiveDTO },
    },
    errors: [
      WORKSPACE_NOT_FOUND,
      'VALIDATION_ERROR',
      {
        code: 'WHATSAPP_ARCHIVE_DISABLED',
        when: 'O arquivamento não está ativo no workspace',
      },
      {
        code: 'WHATSAPP_ARCHIVE_IN_PROGRESS',
        when: 'Já há um pacote do mesmo tipo na fila ou em geração',
      },
      {
        code: 'WHATSAPP_ARCHIVE_NOT_READY',
        when: 'A fila não aceitou o job',
      },
    ],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}/whatsapp-archive/{archiveId}/download',
    tags: ['Admin · Workspaces'],
    summary: 'Baixar pacote do arquivamento',
    description:
      'Transmite o .zip (para entregar ao banco). Auditado no histórico do admin.',
    params: { archiveId: 'ID do pacote.' },
    responses: {
      200: {
        description: 'Arquivo ZIP (`Content-Disposition: attachment`).',
        envelope: false,
        contentType: 'application/zip',
        schema: { type: 'string', format: 'binary' },
      },
    },
    errors: [
      WORKSPACE_NOT_FOUND,
      'WHATSAPP_ARCHIVE_NOT_FOUND',
      {
        code: 'WHATSAPP_ARCHIVE_NOT_READY',
        when: 'Ainda na fila ou em geração, falhou ou passou do prazo de guarda',
      },
      { code: 'STORAGE_ERROR', message: 'Arquivo do pacote indisponível' },
    ],
  }),
  admin({
    method: 'get',
    path: '/admin/workspaces/{id}/newsletter-settings',
    tags: ['Admin · Workspaces'],
    summary: 'Limite mensal da newsletter do workspace',
    description:
      'Uso do mês (fuso de São Paulo) e o limite de e-mails de newsletter: o ajuste manual ou o do plano (ADR 0054).',
    responses: {
      200: { description: 'Uso e limite.', schema: CrmNewsletterUsageDTO },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
  admin({
    method: 'put',
    path: '/admin/workspaces/{id}/newsletter-settings',
    tags: ['Admin · Workspaces'],
    summary: 'Ajustar o limite mensal da newsletter',
    description:
      'Substitui o `newsletterEmailsPerMonth` do plano; `null` volta ao do plano. Auditado no histórico do admin.',
    consent: true,
    body: {
      schema: UpdateCrmNewsletterSettingsSchema,
      example: { monthlyEmailLimitOverride: 50000 },
    },
    responses: {
      200: { description: 'Uso e limite.', schema: CrmNewsletterUsageDTO },
    },
    errors: [WORKSPACE_NOT_FOUND],
  }),
]

export function registerAdminPaths(registry: OpenApiRegistry): void {
  for (const route of routes) registry.registerRoute(route)
}
