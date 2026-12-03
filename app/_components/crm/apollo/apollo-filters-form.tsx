'use client'

import type { ReactNode } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  keywordFromApollo,
  keywordToApollo,
  locationFromApollo,
  locationToApollo,
} from '@/src/lib/integrations/apollo-translate'
import type { ApolloSearchFiltersDTO } from '@/src/schemas/crm-apollo.schema'
import {
  EMAIL_STATUS_OPTIONS,
  EMPLOYEE_RANGE_OPTIONS,
  KEYWORD_SUGGESTIONS,
  LOCATION_SUGGESTIONS,
  SENIORITY_OPTIONS,
} from './apollo-labels'
import { ApolloMultiSelect } from './apollo-multi-select'
import { ApolloTagInput } from './apollo-tag-input'

const toApolloLocations = (labels: string[]) => [
  ...new Set(labels.map(locationToApollo).filter(Boolean)),
]

/** One comma-separated string for Apollo: a term itself never holds a comma. */
const toApolloKeywords = (labels: string[]) =>
  [
    ...new Set(
      labels
        .map((label) => label.replace(/,/g, ' ').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .map(keywordToApollo),
    ),
  ]
    .join(', ')
    .slice(0, 200)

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
}: {
  value: ApolloSearchFiltersDTO
  onChange: (next: ApolloSearchFiltersDTO) => void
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
          hint='Escreva em português: o Steel envia à Apollo em inglês (Brasil → Brazil)'
        >
          <ApolloMultiSelect
            id='apollo-person-locations'
            options={LOCATION_SUGGESTIONS}
            value={value.personLocations.map(locationFromApollo)}
            onChange={(next) => set('personLocations', toApolloLocations(next))}
            placeholder='Adicionar localização'
          />
        </Field>
        <Field
          id='apollo-org-locations'
          label='Localização da empresa'
          hint='Escolha da lista ou digite um local próprio e tecle Enter. Ex.: Santos, Brasil'
        >
          <ApolloMultiSelect
            id='apollo-org-locations'
            options={LOCATION_SUGGESTIONS}
            value={value.organizationLocations.map(locationFromApollo)}
            onChange={(next) =>
              set('organizationLocations', toApolloLocations(next))
            }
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
          />
        </Field>
        <Field
          id='apollo-keywords'
          label='Palavras-chave'
          hint='Escolha da lista ou digite um termo próprio e tecle Enter. Termos da lista vão em inglês à Apollo; os seus vão como digitados.'
        >
          <ApolloMultiSelect
            id='apollo-keywords'
            options={KEYWORD_SUGGESTIONS}
            value={
              value.keywords
                ? value.keywords
                    .split(',')
                    .map((item) => keywordFromApollo(item.trim()))
                : []
            }
            onChange={(next) => set('keywords', toApolloKeywords(next))}
            placeholder='Ex.: telecom, ISP, SaaS'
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
