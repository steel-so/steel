import { z } from 'zod'
import {
  ActivateCrmWorkflowSchema,
  ArchiveCrmWorkflowSchema,
  CancelCrmWorkflowSchema,
  CreateCrmWorkflowSchema,
  DuplicateCrmWorkflowSchema,
  ListCrmWorkflowRunsQuerySchema,
  PauseCrmWorkflowSchema,
  ResumeCrmWorkflowRunSchema,
  TriggerCrmWorkflowManualRunSchema,
  UpdateCrmWorkflowDraftSchema,
  UpdateCrmWorkflowSchema,
} from '@/src/schemas/crm-workflow.schema'
import type { ErrorEntry, RouteConfig } from '../../registry'
import {
  CrmWorkflowDefinitionDiffDTO,
  CrmWorkflowDTO,
  CrmWorkflowVersionDTO,
} from '../../schemas/crm/workflows'
import { CrmWorkflowRunDTO } from '../../schemas/public'
import { CRM_ERRORS, crmAccess, describe } from './shared'

/** CRM · Workflows — `workflows/**`. */

const TAG = ['CRM · Workflows'] as ['CRM · Workflows']

const WORKFLOW_ID = {
  description: 'Id do workflow.',
  example: 'ckw1wflw0000ab7d3k1e5xyz',
}
const RUN_ID = {
  description: 'Id da execução (run).',
  example: 'ckw1wrun0000ab7d3k1e5xyz',
}

const WORKFLOW_NOT_FOUND: ErrorEntry = {
  code: 'CRM_WORKFLOW_NOT_FOUND',
  when: 'Workflow inexistente, excluído ou de outro workspace',
}
const VERSION_ID = {
  description: 'Id da versão do workflow.',
  example: 'ckw1wver0000ab7d3k1e5xyz',
}
const CANCELED: ErrorEntry = {
  code: 'CRM_WORKFLOW_CANCELED',
  when: 'A automação foi cancelada e não aceita mais alterações',
}
const BAD_TRANSITION: ErrorEntry = {
  code: 'CRM_WORKFLOW_INVALID_TRANSITION',
  when: 'O status atual não permite esta mudança',
}
const NO_DRAFT: ErrorEntry = {
  code: 'CRM_WORKFLOW_VERSION_NOT_DRAFT',
  when: 'O workflow não tem versão DRAFT',
}

/** Erros de rota que opera sobre um workflow existente. */
const ON_WORKFLOW: ErrorEntry[] = [...CRM_ERRORS, WORKFLOW_NOT_FOUND]

export const crmWorkflowsRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: '/workspaces/{id}/crm/workflows',
    tags: TAG,
    summary: 'Listar workflows',
    description: describe(
      'Workflows do workspace (excluídos ficam de fora).',
      crmAccess('workflows', 'VIEW'),
    ),
    responses: {
      200: { description: 'Workflows.', schema: z.array(CrmWorkflowDTO) },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/workflow-triggers',
    tags: TAG,
    summary: 'Listar gatilhos de automação',
    description: describe(
      'Catálogo dos gatilhos disponíveis para os workflows: id, rótulo, família, entidade, campos de configuração e campos do payload entregues ao fluxo.',
      crmAccess('workflows', 'VIEW'),
    ),
    responses: {
      200: {
        description: 'Gatilhos.',
        schema: z.array(
          z.object({
            id: z.string(),
            kind: z.string(),
            label: z.string(),
            description: z.string(),
            entityType: z.string(),
            family: z.string(),
            emission: z.enum(['event', 'scan', 'existing']),
            configFields: z.array(z.record(z.string(), z.unknown())),
            defaultData: z.record(z.string(), z.unknown()),
            payloadFields: z.array(z.record(z.string(), z.unknown())),
          }),
        ),
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows',
    tags: TAG,
    summary: 'Criar workflow',
    description: describe(
      'Cria o workflow em `DRAFT` com uma versão DRAFT vazia (trigger sem configuração, sem nodes). Monte o fluxo com `PATCH .../draft` e ative com `POST .../activate`.',
      crmAccess('workflows', 'CREATE'),
    ),
    consent: true,
    body: CreateCrmWorkflowSchema,
    responses: {
      201: { description: 'Workflow criado.', schema: CrmWorkflowDTO },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/workflows/{workflowId}',
    tags: TAG,
    summary: 'Detalhe do workflow',
    description: crmAccess('workflows', 'VIEW'),
    params: { workflowId: WORKFLOW_ID },
    responses: { 200: { description: 'Workflow.', schema: CrmWorkflowDTO } },
    errors: ON_WORKFLOW,
  },
  {
    method: 'patch',
    path: '/workspaces/{id}/crm/workflows/{workflowId}',
    tags: TAG,
    summary: 'Atualizar workflow',
    description: describe(
      'Atualiza nome, descrição e/ou `status` (informe ao menos um). Para editar o fluxo use `PATCH .../draft`; para ativar com validação do trigger, prefira `POST .../activate`.',
      crmAccess('workflows', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    body: UpdateCrmWorkflowSchema,
    responses: {
      200: { description: 'Workflow atualizado.', schema: CrmWorkflowDTO },
    },
    errors: ON_WORKFLOW,
  },
  {
    method: 'delete',
    path: '/workspaces/{id}/crm/workflows/{workflowId}',
    tags: TAG,
    summary: 'Excluir workflow',
    description: describe(
      'Exclusão lógica (soft delete): o workflow some das listagens e deixa de ser disparado.',
      crmAccess('workflows', 'DELETE'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    responses: { 200: { description: 'Workflow excluído.', schema: null } },
    errors: ON_WORKFLOW,
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/activate',
    tags: TAG,
    summary: 'Ativar workflow',
    description: describe(
      'Promove a versão DRAFT a `ACTIVE` (a ativa anterior vira `ARCHIVED`), cria um novo DRAFT com a mesma definição para as próximas edições e marca o workflow como `ACTIVE`. Exige o trigger configurado e etapas válidas. Grava o snapshot da versão com a nota de mudança (`changeNote`). Em uma automação ativa, publica a próxima versão. Se estava pausada, retoma as execuções seguradas.',
      crmAccess('workflow-status', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    body: ActivateCrmWorkflowSchema,
    responses: {
      200: { description: 'Workflow ativado.', schema: CrmWorkflowDTO },
    },
    errors: [
      ...ON_WORKFLOW,
      NO_DRAFT,
      {
        code: 'CRM_WORKFLOW_INVALID_DEFINITION',
        message: 'Configure o trigger antes de ativar',
        when: 'Draft sem trigger configurado ou com etapas inválidas',
      },
      CANCELED,
    ],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/deactivate',
    tags: TAG,
    summary: 'Desativar workflow',
    description: describe(
      'Pausa a automação (`status` `PAUSED`, as execuções em andamento continuam) — os gatilhos param de disparar. As versões não são alteradas.',
      crmAccess('workflows', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    responses: {
      200: { description: 'Workflow desativado.', schema: CrmWorkflowDTO },
    },
    errors: ON_WORKFLOW,
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/discard',
    tags: TAG,
    summary: 'Descartar alterações do draft',
    description: describe(
      'Restaura a definição do DRAFT a partir da versão `ACTIVE` (ou para uma definição vazia, se nunca foi ativado). Devolve o draft resultante.',
      crmAccess('workflows', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    responses: {
      200: { description: 'Draft restaurado.', schema: CrmWorkflowVersionDTO },
    },
    errors: [...ON_WORKFLOW, NO_DRAFT],
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/draft',
    tags: TAG,
    summary: 'Obter draft do workflow',
    description: describe(
      'Versão DRAFT (editável) com a definição do canvas.',
      crmAccess('workflows', 'VIEW'),
    ),
    params: { workflowId: WORKFLOW_ID },
    responses: {
      200: { description: 'Draft.', schema: CrmWorkflowVersionDTO },
    },
    errors: [
      ...ON_WORKFLOW,
      {
        code: 'CRM_WORKFLOW_VERSION_NOT_FOUND',
        when: 'O workflow não tem versão DRAFT',
      },
    ],
  },
  {
    method: 'patch',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/draft',
    tags: TAG,
    summary: 'Salvar draft do workflow',
    description: describe(
      'Autosave do editor: substitui a `definition` (trigger, nodes e edges) do DRAFT. Ids de node duplicados, edges apontando para nodes inexistentes ou `leadEvent` fora da entidade `lead` respondem `422 VALIDATION_ERROR`. A versão `ACTIVE` só muda ao ativar.',
      crmAccess('workflows', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    body: UpdateCrmWorkflowDraftSchema,
    responses: {
      200: { description: 'Draft salvo.', schema: CrmWorkflowVersionDTO },
    },
    errors: [
      ...ON_WORKFLOW,
      NO_DRAFT,
      {
        code: 'CRM_WORKFLOW_INVALID_DEFINITION',
        message: 'Definição inválida',
        when: 'Definição rejeitada na revalidação do service',
      },
    ],
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/versions',
    tags: TAG,
    summary: 'Listar versões do workflow',
    description: describe(
      'Histórico de versões (DRAFT, ACTIVE e ARCHIVED) com as definições.',
      crmAccess('workflows', 'VIEW'),
    ),
    params: { workflowId: WORKFLOW_ID },
    responses: {
      200: {
        description: 'Versões.',
        schema: z.array(CrmWorkflowVersionDTO),
      },
    },
    errors: ON_WORKFLOW,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/runs',
    tags: TAG,
    summary: 'Listar execuções do workflow',
    description: describe(
      'Execuções (runs) mais recentes do workflow, sem os steps — use o detalhe da execução para vê-los. Filtros por status, período e registro.',
      crmAccess('workflows', 'VIEW'),
    ),
    params: { workflowId: WORKFLOW_ID },
    query: ListCrmWorkflowRunsQuerySchema,
    responses: {
      200: { description: 'Execuções.', schema: z.array(CrmWorkflowRunDTO) },
    },
    errors: ON_WORKFLOW,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/runs/{runId}',
    tags: TAG,
    summary: 'Detalhe da execução',
    description: describe(
      'Execução com os steps (entrada, saída e erro de cada node).',
      crmAccess('workflows', 'VIEW'),
    ),
    params: { workflowId: WORKFLOW_ID, runId: RUN_ID },
    responses: { 200: { description: 'Execução.', schema: CrmWorkflowRunDTO } },
    errors: [
      ...CRM_ERRORS,
      {
        code: 'CRM_WORKFLOW_NOT_FOUND',
        when: 'Workflow ou execução inexistente (ou execução de outro workflow)',
      },
    ],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/runs/{runId}/resume',
    tags: TAG,
    summary: 'Retomar execução pausada',
    description: describe(
      'Retoma uma execução em `WAITING` num node `form`, com as respostas do formulário em `payload`. A execução continua de forma síncrona e a resposta traz o estado final.',
      crmAccess('workflows', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID, runId: RUN_ID },
    consent: true,
    body: ResumeCrmWorkflowRunSchema,
    responses: {
      200: { description: 'Execução retomada.', schema: CrmWorkflowRunDTO },
    },
    errors: [
      ...CRM_ERRORS,
      {
        code: 'CRM_WORKFLOW_NOT_FOUND',
        when: 'Workflow ou execução inexistente',
      },
      {
        code: 'CRM_WORKFLOW_VERSION_NOT_FOUND',
        when: 'Versão usada pela execução não existe mais',
      },
      {
        code: 'CRM_WORKFLOW_EXECUTION_FAILED',
        message: 'A execução não está aguardando resposta',
        when: 'Execução não está em WAITING',
      },
      {
        code: 'CRM_WORKFLOW_EXECUTION_FAILED',
        message: 'Falha ao retomar o workflow',
        when: 'Erro durante a execução',
      },
    ],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/trigger',
    tags: TAG,
    summary: 'Executar workflow manualmente',
    description: describe(
      'Cria uma execução `launch-manually` e roda o fluxo de forma síncrona; a resposta traz a execução já processada. `test: true` executa a versão DRAFT em modo de teste (sem efeitos irreversíveis); senão, a versão `ACTIVE`.',
      crmAccess('workflows', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    body: TriggerCrmWorkflowManualRunSchema,
    responses: {
      201: { description: 'Execução criada.', schema: CrmWorkflowRunDTO },
    },
    errors: [
      ...ON_WORKFLOW,
      {
        code: 'CRM_WORKFLOW_VERSION_NOT_FOUND',
        when: 'Sem versão ACTIVE (ou DRAFT, em `test`)',
      },
      {
        code: 'CRM_WORKFLOW_EXECUTION_FAILED',
        when: 'Erro durante a execução',
      },
    ],
  },

  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/pause',
    tags: TAG,
    summary: 'Pausar automação',
    description: describe(
      'Para de iniciar novas execuções. As em andamento seguem (`KEEP`) ou ficam seguradas até a retomada (`HOLD`).',
      crmAccess('workflow-status', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    body: PauseCrmWorkflowSchema,
    responses: {
      200: { description: 'Automação pausada.', schema: CrmWorkflowDTO },
    },
    errors: [...ON_WORKFLOW, BAD_TRANSITION, CANCELED],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/resume',
    tags: TAG,
    summary: 'Retomar automação',
    description: describe(
      'Volta uma automação pausada para `ACTIVE` e continua as execuções seguradas.',
      crmAccess('workflow-status', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    responses: {
      200: { description: 'Automação retomada.', schema: CrmWorkflowDTO },
    },
    errors: [...ON_WORKFLOW, BAD_TRANSITION, CANCELED],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/cancel',
    tags: TAG,
    summary: 'Cancelar automação',
    description: describe(
      'Irreversível. Cancela as execuções pendentes, em andamento e em espera; o histórico fica. A automação não aceita mais edição nem ativação.',
      crmAccess('workflow-status', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    body: CancelCrmWorkflowSchema,
    responses: {
      200: { description: 'Automação cancelada.', schema: CrmWorkflowDTO },
    },
    errors: [...ON_WORKFLOW, CANCELED],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/duplicate',
    tags: TAG,
    summary: 'Duplicar automação',
    description: describe(
      'Cria "<nome> (cópia)" como rascunho inativo, sem histórico e com um novo token de webhook.',
      crmAccess('workflows', 'CREATE'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    body: DuplicateCrmWorkflowSchema,
    responses: {
      200: { description: 'Cópia criada.', schema: CrmWorkflowDTO },
    },
    errors: [...ON_WORKFLOW, NO_DRAFT],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/archive',
    tags: TAG,
    summary: 'Arquivar ou desarquivar automação',
    description: describe(
      'Tira a automação da lista (arquivamento lógico). O histórico é mantido e uma automação ativa é pausada.',
      crmAccess('workflow-status', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID },
    consent: true,
    body: ArchiveCrmWorkflowSchema,
    responses: {
      200: { description: 'Automação atualizada.', schema: CrmWorkflowDTO },
    },
    errors: ON_WORKFLOW,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/versions/{versionId}',
    tags: TAG,
    summary: 'Detalhe da versão',
    description: describe(
      'Versão com a definição, quem publicou, a nota de mudança e a versão de origem quando foi restaurada.',
      crmAccess('workflows', 'VIEW'),
    ),
    params: { workflowId: WORKFLOW_ID, versionId: VERSION_ID },
    responses: {
      200: { description: 'Versão.', schema: CrmWorkflowVersionDTO },
    },
    errors: [
      ...ON_WORKFLOW,
      {
        code: 'CRM_WORKFLOW_VERSION_NOT_FOUND',
        when: 'Versão inexistente neste workflow',
      },
    ],
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/versions/diff',
    tags: TAG,
    summary: 'Comparar versões',
    description: describe(
      'Resumo do que mudou de `from` para `to`: etapas adicionadas, removidas e alteradas.',
      crmAccess('workflows', 'VIEW'),
    ),
    params: { workflowId: WORKFLOW_ID },
    query: z.object({ from: z.string(), to: z.string() }),
    responses: {
      200: { description: 'Diferenças.', schema: CrmWorkflowDefinitionDiffDTO },
    },
    errors: [
      ...ON_WORKFLOW,
      {
        code: 'CRM_WORKFLOW_VERSION_NOT_FOUND',
        when: 'Versão inexistente neste workflow',
      },
    ],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/versions/{versionId}/restore',
    tags: TAG,
    summary: 'Restaurar versão',
    description: describe(
      'Copia a definição da versão para o rascunho. Nada vai ao ar até publicar (ativar), o que gera o próximo número de versão.',
      crmAccess('workflows', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID, versionId: VERSION_ID },
    consent: true,
    responses: {
      200: {
        description: 'Rascunho restaurado.',
        schema: CrmWorkflowVersionDTO,
      },
    },
    errors: [
      ...ON_WORKFLOW,
      CANCELED,
      {
        code: 'CRM_WORKFLOW_VERSION_NOT_FOUND',
        when: 'Versão inexistente neste workflow',
      },
    ],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/workflows/{workflowId}/runs/{runId}/rerun',
    tags: TAG,
    summary: 'Reexecutar execução com falha',
    description: describe(
      'Reexecuta a partir da etapa que falhou, na versão original. As etapas concluídas não rodam de novo (nada é enviado duas vezes).',
      crmAccess('workflows', 'EDIT'),
    ),
    params: { workflowId: WORKFLOW_ID, runId: RUN_ID },
    consent: true,
    responses: { 200: { description: 'Execução.', schema: CrmWorkflowRunDTO } },
    errors: [
      ...ON_WORKFLOW,
      CANCELED,
      {
        code: 'CRM_WORKFLOW_RUN_NOT_RERUNNABLE',
        when: 'A execução não está com falha',
      },
    ],
  },
]
