import { z } from 'zod'
import {
  CreateCrmStickyNoteSchema,
  UpdateCrmStickyNoteSchema,
} from '@/src/schemas/crm-sticky-note.schema'
import type { RouteConfig } from '../../registry'
import { CrmStickyNoteDTO } from '../../schemas/crm/sticky-notes'
import { CRM_ERRORS, crmAccess, describe, notFoundError } from './shared'

/**
 * CRM · Notas adesivas — notas compartilhadas por todo o workspace. Qualquer
 * membro com acesso ao CRM lê, cria e edita; excluir é restrito ao autor e a
 * OWNER/ADMIN.
 */

const STICKY_PARAM = { description: 'ID da nota adesiva.' }
const STICKY_NOT_FOUND = notFoundError(
  'CrmStickyNote',
  'Nota adesiva inexistente',
)

export const crmStickyNoteRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: '/workspaces/{id}/crm/sticky-notes',
    tags: ['CRM · Notas adesivas'],
    summary: 'Listar notas adesivas',
    description: crmAccess('notes', 'VIEW'),
    responses: {
      200: {
        description: 'Notas do workspace.',
        schema: z.array(CrmStickyNoteDTO),
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/sticky-notes',
    tags: ['CRM · Notas adesivas'],
    summary: 'Criar nota adesiva',
    description: crmAccess('notes', 'CREATE'),
    consent: true,
    body: CreateCrmStickyNoteSchema,
    responses: {
      201: { description: 'Nota criada.', schema: CrmStickyNoteDTO },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'patch',
    path: '/workspaces/{id}/crm/sticky-notes/{stickyId}',
    tags: ['CRM · Notas adesivas'],
    summary: 'Atualizar nota adesiva',
    description: crmAccess('notes', 'EDIT'),
    consent: true,
    params: { stickyId: STICKY_PARAM },
    body: UpdateCrmStickyNoteSchema,
    responses: {
      200: { description: 'Nota atualizada.', schema: CrmStickyNoteDTO },
    },
    errors: [...CRM_ERRORS, STICKY_NOT_FOUND],
  },
  {
    method: 'delete',
    path: '/workspaces/{id}/crm/sticky-notes/{stickyId}',
    tags: ['CRM · Notas adesivas'],
    summary: 'Excluir nota adesiva',
    description: describe(
      'Só o autor da nota ou OWNER/ADMIN podem excluir.',
      crmAccess('notes', 'VIEW'),
    ),
    consent: true,
    params: { stickyId: STICKY_PARAM },
    responses: { 200: { description: 'Nota excluída.', schema: null } },
    errors: [...CRM_ERRORS, STICKY_NOT_FOUND],
  },
]
