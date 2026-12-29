import type { AiModelDefinition } from '@/src/lib/ai/models'
import { DOCUMENTS_BUCKET } from '@/src/lib/document-export/storage'

/**
 * AI import of CRM > Documentos (ADR 0063, docs/documents/README.md): the
 * shared names of the upload, the worker and the UI.
 */

/** Private MinIO bucket of the documents module (shared with PDF exports). */
export const DOCUMENT_FILES_BUCKET = DOCUMENTS_BUCKET

export const DOCUMENT_IMPORT_PDF_TYPE = 'application/pdf'
export const DOCUMENT_IMPORT_DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** `accept` of the file input. */
export const DOCUMENT_IMPORT_ACCEPT = [
  DOCUMENT_IMPORT_PDF_TYPE,
  DOCUMENT_IMPORT_DOCX_TYPE,
  '.pdf',
  '.docx',
].join(',')

/** `<workspaceId>/imports/<importId>/<file>` — the name kept readable. */
export function documentImportKey(
  workspaceId: string,
  importId: string,
  fileName: string,
): string {
  const safe = fileName.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80) || 'file'
  return `${workspaceId}/imports/${importId}/${safe}`
}

/** Display name without path, at most 255 chars. */
export function documentImportFileName(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, '').trim()
  return (base || 'arquivo').slice(0, 255)
}

/**
 * Extracted text sent to the model, at most (~75k tokens). A 60-page
 * document rarely gets close; past it the end is cut and the user is told.
 */
export const DOCUMENT_IMPORT_MAX_TEXT_CHARS = 300_000

/**
 * Models that read a PDF natively (text and page images): every current
 * Claude model, and the OpenAI models with vision in the catalog. Any other
 * model gets the text of each page instead.
 */
const OPENAI_PDF_MODELS = new Set([
  'gpt-6-luna',
  'gpt-6.1-terra',
  'gpt-6.2-sol',
])

export function acceptsPdfInput(
  model: Pick<AiModelDefinition, 'provider' | 'model'>,
): boolean {
  if (model.provider === 'anthropic') return model.model.startsWith('claude-')
  return OPENAI_PDF_MODELS.has(model.model)
}

/**
 * Output cap of the outline call: a faithful 60-page document is long, so it
 * is well above the usual 16k. Every catalog model allows it.
 */
export const OUTLINE_MAX_TOKENS = 48_000

/** Model calls per import: the first answer plus one repair turn. */
export const DOCUMENT_AI_MAX_ATTEMPTS = 2
