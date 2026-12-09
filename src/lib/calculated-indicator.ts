export const CALCULATED_OPERATIONS = [
  'divide',
  'multiply',
  'subtract',
  'add',
] as const
export type CalculatedOperation = (typeof CALCULATED_OPERATIONS)[number]

export const CALCULATED_FORMATS = ['number', 'percent', 'currency'] as const
export type CalculatedFormat = (typeof CALCULATED_FORMATS)[number]

export const NO_DATA_LABEL = 'Sem dados'

/**
 * Aplica a operação sobre os dois operandos. `null` quando não há resultado
 * (divisão por zero ou valor não finito): nunca Infinity nem NaN.
 */
export function applyOperation(
  operation: CalculatedOperation,
  a: number,
  b: number,
): number | null {
  let result: number
  switch (operation) {
    case 'divide':
      if (b === 0) return null
      result = a / b
      break
    case 'multiply':
      result = a * b
      break
    case 'subtract':
      result = a - b
      break
    case 'add':
      result = a + b
      break
  }
  return Number.isFinite(result) ? result : null
}

const DEFAULT_MAX_DECIMALS: Record<CalculatedFormat, number> = {
  number: 2,
  percent: 1,
  currency: 2,
}

/**
 * Texto do indicador em pt-BR: número, percentual (resultado × 100 com "%")
 * ou real ("R$ 1.234,56"). Sem `decimals`, o número usa até 2 casas, o
 * percentual até 1 e a moeda sempre 2. `null` vira "Sem dados".
 */
export function formatIndicator(
  value: number | null,
  format: CalculatedFormat,
  decimals?: number,
): string {
  if (value === null || !Number.isFinite(value)) return NO_DATA_LABEL
  const fraction =
    decimals !== undefined
      ? { minimumFractionDigits: decimals, maximumFractionDigits: decimals }
      : {
          minimumFractionDigits: format === 'currency' ? 2 : 0,
          maximumFractionDigits: DEFAULT_MAX_DECIMALS[format],
        }
  if (format === 'currency') {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      ...fraction,
    }).format(value)
  }
  const shown = format === 'percent' ? value * 100 : value
  const text = new Intl.NumberFormat('pt-BR', fraction).format(shown)
  return format === 'percent' ? `${text}%` : text
}
