'use client'

import type { ReactNode } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  APOLLO_DOMAIN_ERROR,
  normalizeApolloDomain,
} from '@/src/lib/integrations/apollo-domain'
import { APOLLO_KEYWORDS_MAX_CHARS } from '@/src/lib/integrations/apollo-catalog'
import type { ApolloSearchFiltersDTO } from '@/src/schemas/crm-apollo.schema'
import {
  EMAIL_STATUS_OPTIONS,
  EMPLOYEE_RANGE_OPTIONS,
  KEYWORD_OPTIONS,
  LOCATION_OPTIONS,
  SENIORITY_OPTIONS,
} from './apollo-labels'
import { ApolloMultiSelect } from './apollo-multi-select'
import { ApolloSegmentPicker } from './apollo-segment-picker'
import { ApolloTagInput } from './apollo-tag-input'

function Field({
  id,
  label,
  hint,
  children,
  className,
}: {
  id: string
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className ?? ''}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className='text-muted-foreground text-xs'>{hint}</p> : null}
    </div>
  )
}

function CheckboxGroup({
  legend,
  options,
  value,
  onChange,
  prefix,
}: {
  legend: string
  options: readonly { value: string; label: string }[]
  value: string[]
  onChange: (next: string[]) => void
  prefix: string
}) {
  return (
    <fieldset className='flex min-w-0 flex-col gap-2'>
      <legend className='mb-1 font-medium text-sm'>{legend}</legend>
      <div className='grid grid-cols-2 gap-x-3 gap-y-2'>
        {options.map((option) => {
          const id = `${prefix}-${option.value.replace(/\W+/g, '-')}`
          return (
            <div key={option.value} className='flex min-w-0 items-center gap-2'>
              <Checkbox
                id={id}
                checked={value.includes(option.value)}
                onCheckedChange={(checked) =>
                  onChange(
                    checked
                      ? [...value, option.value]
                      : value.filter((v) => v !== option.value),
                  )
                }
              />
              <Label htmlFor={id} className='min-w-0 truncate font-normal'>
                {option.label}
              </Label>
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}

/** Filters of the Apollo people search, all in pt-BR. */
export function ApolloFiltersForm({
  value,
  onChange,
  workspaceId,
}: {
  value: ApolloSearchFiltersDTO
  onChange: (next: ApolloSearchFiltersDTO) => void
  /** Enables the catalog "Segmento" picker. */
  workspaceId?: string
}) {
  const set = <K extends keyof ApolloSearchFiltersDTO>(
    key: K,
    next: ApolloSearchFiltersDTO[K],
  ) => onChange({ ...value, [key]: next })

  return (
    <div className='grid min-w-0 gap-4 md:grid-cols-2'>
      <div className='flex min-w-0 flex-col gap-3'>
        <Field
          id='apollo-titles'
          label='Cargos'
          hint='Digite e tecle Enter. Ex.: Diretor de TI, CTO'
        >
          <ApolloTagInput
            id='apollo-titles'
            value={value.personTitles}
            onChange={(next) => set('personTitles', next)}
            placeholder='Adicionar cargo'
          />
        </Field>
        <div className='flex items-center gap-2'>
          <Switch
            id='apollo-similar'
            checked={value.includeSimilarTitles}
            onCheckedChange={(checked) => set('includeSimilarTitles', checked)}
          />
          <Label htmlFor='apollo-similar' className='font-normal'>
            Incluir cargos semelhantes
          </Label>
        </div>
        <CheckboxGroup
          legend='Senioridade'
          prefix='apollo-seniority'
          options={SENIORITY_OPTIONS}
          value={value.seniorities}
          onChange={(next) => set('seniorities', next)}
        />
      </div>
      <div className='flex min-w-0 flex-col gap-3'>
        <Field
          id='apollo-person-locations'
          label='Localização da pessoa'
          hint='Em inglês, como a Apollo grava: "Brazil", "São Paulo, Brazil"'
        >
          <ApolloMultiSelect
            id='apollo-person-locations'
            options={LOCATION_OPTIONS}
            value={value.personLocations}
            onChange={(next) => set('personLocations', next)}
            placeholder='Adicionar localização'
          />
        </Field>
        <Field
          id='apollo-org-locations'
          label='Localização da empresa'
          hint='Escolha da lista ou digite um local próprio e tecle Enter. Ex.: Santos, Brazil'
        >
          <ApolloMultiSelect
            id='apollo-org-locations'
            options={LOCATION_OPTIONS}
            value={value.organizationLocations}
            onChange={(next) => set('organizationLocations', next)}
            placeholder='Adicionar localização'
          />
        </Field>
        <Field
          id='apollo-domains'
          label='Domínios da empresa'
          hint='Ex.: empresa.com.br'
        >
          <ApolloTagInput
            id='apollo-domains'
            value={value.organizationDomains}
            onChange={(next) => set('organizationDomains', next)}
            placeholder='Adicionar domínio'
            normalize={normalizeApolloDomain}
            invalidMessage={APOLLO_DOMAIN_ERROR}
          />
        </Field>
        {workspaceId ? (
          <ApolloSegmentPicker
            workspaceId={workspaceId}
            value={value}
            onChange={onChange}
          />
        ) : null}
        <Field
          id='apollo-keywords'
          label='Palavras-chave da empresa'
          hint='Escolha da lista ou digite um termo próprio e tecle Enter. Ex.: Health Care'
        >
          <ApolloMultiSelect
            id='apollo-keywords'
            options={KEYWORD_OPTIONS}
            value={
              value.keywords
                ? value.keywords.split(',').map((item) => item.trim())
                : []
            }
            onChange={(next) =>
              set(
                'keywords',
                next
                  .map((item) =>
                    item.replace(/,/g, ' ').replace(/\s+/g, ' ').trim(),
                  )
                  .filter(Boolean)
                  .join(', ')
                  .slice(0, APOLLO_KEYWORDS_MAX_CHARS),
              )
            }
            placeholder='Ex.: telecom, ISP, SaaS'
          />
        </Field>
        <Field
          id='apollo-naics'
          label='Códigos NAICS'
          hint='De 2 a 6 dígitos ou faixa (ex.: 62, 31-33). Restringe o setor.'
        >
          <ApolloTagInput
            id='apollo-naics'
            value={value.organizationNaicsCodes}
            onChange={(next) => set('organizationNaicsCodes', next)}
            placeholder='Adicionar NAICS'
            normalize={(raw) => {
              const code = raw.trim()
              return /^\d{2,6}(-\d{2,6})?$/.test(code) ? code : null
            }}
            invalidMessage='Use de 2 a 6 dígitos ou uma faixa, ex.: 31-33.'
          />
        </Field>
        <Field
          id='apollo-sic'
          label='Códigos SIC'
          hint='4 dígitos (ex.: 8062).'
        >
          <ApolloTagInput
            id='apollo-sic'
            value={value.organizationSicCodes}
            onChange={(next) => set('organizationSicCodes', next)}
            placeholder='Adicionar SIC'
            normalize={(raw) => {
              const code = raw.trim()
              return /^\d{4}$/.test(code) ? code : null
            }}
            invalidMessage='Use exatamente 4 dígitos.'
          />
        </Field>
      </div>
      <CheckboxGroup
        legend='Tamanho da empresa (funcionários)'
        prefix='apollo-size'
        options={EMPLOYEE_RANGE_OPTIONS}
        value={value.employeeRanges}
        onChange={(next) => set('employeeRanges', next)}
      />
      <CheckboxGroup
        legend='Status do e-mail'
        prefix='apollo-email-status'
        options={EMAIL_STATUS_OPTIONS}
        value={value.emailStatuses}
        onChange={(next) => set('emailStatuses', next)}
      />
    </div>
  )
}
