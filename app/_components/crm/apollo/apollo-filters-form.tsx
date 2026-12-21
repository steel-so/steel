'use client'

import type { ReactNode } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  APOLLO_DOMAIN_ERROR,
  normalizeApolloDomain,
} from '@/src/lib/integrations/apollo-domain'
import {
  DECISION_MAKER_SENIORITIES,
  titleToEnglish,
} from '@/src/lib/integrations/apollo-search-strategy'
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

  const translatedTitles = value.personTitles
    .map((typed) => ({ typed, sent: titleToEnglish(typed) }))
    .filter(({ typed, sent }) => sent !== typed.trim())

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
        <button
          type='button'
          className='self-start rounded-md border px-2.5 py-1 text-sm hover:bg-muted'
          onClick={() =>
            onChange({
              ...value,
              seniorities: [
                ...new Set([
                  ...value.seniorities,
                  ...DECISION_MAKER_SENIORITIES,
                ]),
              ],
            })
          }
        >
          Tomadores de decisão
        </button>
        <p className='text-muted-foreground text-xs'>
          Marca Proprietário, C-level, VP, Diretor, Fundador, Sócio e Head.
        </p>
        {translatedTitles.length > 0 && (
          <p className='text-muted-foreground text-xs'>
            Traduzimos cargos que conhecemos; os outros seguem como digitados.
            Busca na Apollo:{' '}
            {translatedTitles
              .map(({ typed, sent }) => `${typed} → ${sent}`)
              .join(', ')}
          </p>
        )}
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
            value={value.keywordTags}
            onChange={(next) =>
              set(
                'keywordTags',
                next
                  .map((item) => item.replace(/\s+/g, ' ').trim().slice(0, 80))
                  .filter(Boolean),
              )
            }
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
