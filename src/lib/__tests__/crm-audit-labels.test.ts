import { describe, expect, it } from 'vitest'
import {
  CRM_AUDIT_ENTITY_LABEL,
  CRM_AUDIT_EVENT_TO_ACTION,
  crmAuditActionLabel,
  crmAuditEntityLabel,
  crmAuditSummaryLabel,
} from '../crm-audit-labels'

describe('crm audit labels', () => {
  it('should label every entity in pt-BR', () => {
    expect(crmAuditEntityLabel('lead')).toBe('Lead')
    expect(crmAuditEntityLabel('person')).toBe('Pessoa')
    expect(crmAuditEntityLabel('company')).toBe('Empresa')
    expect(crmAuditEntityLabel('opportunity')).toBe('Oportunidade')
    expect(crmAuditEntityLabel('task')).toBe('Tarefa')
    expect(crmAuditEntityLabel('note')).toBe('Nota')
    expect(crmAuditEntityLabel('pipeline')).toBe('Funil')
    expect(crmAuditEntityLabel('custom_field')).toBe('Campo customizado')
    expect(crmAuditEntityLabel('communication_block')).toBe('Bloqueio')
    expect(crmAuditEntityLabel('settings')).toBe('Configuração')
    expect(crmAuditEntityLabel('document')).toBe('Documento')
    expect(crmAuditEntityLabel('workflow')).toBe('Automação')
  })

  it('should fall back to the raw entity for unknown values', () => {
    expect(crmAuditEntityLabel('legacy')).toBe('legacy')
  })

  it('should label every stored action in pt-BR', () => {
    for (const action of Object.values(CRM_AUDIT_EVENT_TO_ACTION)) {
      expect(crmAuditActionLabel(action)).not.toBe(action)
    }
    expect(crmAuditActionLabel('STAGE_CHANGED')).toBe('Etapa alterada')
    expect(crmAuditActionLabel('OTHER')).toBe('OTHER')
  })

  it('should keep one label per entity', () => {
    const labels = Object.values(CRM_AUDIT_ENTITY_LABEL)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('should translate fields and stage codes in a summary', () => {
    expect(crmAuditSummaryLabel('atualizou Documento X (title, status)')).toBe(
      'atualizou Documento X (Título, Status)',
    )
    expect(crmAuditSummaryLabel('mudou de etapa Lead (RECEIVED → WON)')).toBe(
      'mudou de etapa Lead (Lead recebido → Venda realizada)',
    )
    expect(crmAuditSummaryLabel('criou Documento Contrato')).toBe(
      'criou Documento Contrato',
    )
  })
})
