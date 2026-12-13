import type { CatalogSpecification } from '../catalog/catalogTypes.ts'
import type { PartInput } from '../pc-scan/types.ts'
import { memoryEvidence } from './platformMemory.ts'

export { ddrGeneration } from './platformMemory.ts'

export type PlatformMatch = 'MATCH' | 'UNKNOWN_PC' | 'CONFLICT_PC' | 'UNSUPPORTED_PC' | 'UNKNOWN_PRODUCT' | 'MISMATCH'

// 데스크톱 소켓 추정용. 카탈로그 seed/week2-*/manifest.json의 chipset·socketCode와
// 대조한다. 일치해도 개별 보드의 BIOS·CPU 지원 목록까지 확인한 것은 아니다.
const LGA1200_CHIPSET = /\b(h410|b460|h470|z490|h510|b560|h570|z590)[mi]?\b/i
const CHIPSET_SOCKETS: [RegExp, string][] = [
  [/\b(?:a320|b350|x370|b450|x470|a520|b550|x570)[mi]?\b/i, 'AM4'],
  [/\b(?:a620|b650e?|x670e?|b840|b850|x870e?)[mi]?\b/i, 'AM5'],
  [/\b(?:h610|b660|h670|z690|b760|h770|z790)[mi]?\b/i, 'LGA1700'],
  [LGA1200_CHIPSET, 'LGA1200'],
  [/\b(?:h310|b360|b365|h370|z370|z390)[mi]?\b/i, 'LGA1151-2'],
  [/\b(?:h110|b150|h170|z170|b250|h270|z270)[mi]?\b/i, 'LGA1151'],
  [/\b(?:b860|z890)[mi]?\b/i, 'LGA1851'],
]

const NON_DESKTOP_CPU = /threadripper|\b(?:mobile|laptop)\b|노트북|\b\d{3,5}(?:HX3D|HX|HS|HK|HQ|H|U|P|V|G[147])\b/i
const SUPPORTED_SOCKETS = new Set(CHIPSET_SOCKETS.map(([, socket]) => socket))

/** 이름과 제원을 함께 살펴 서로 다른 소켓 근거가 사라지지 않게 한다. */
function socketEvidence(name: string, specs: CatalogSpecification, board: boolean) {
  const values: string[] = []
  let unsupported = !board && NON_DESKTOP_CPU.test(name)
  const text = [name, specs.socketCode, board ? specs.chipset : null].join(' / ')
  for (const match of text.matchAll(/\b(AM|LGA)[-\s]?(\d{1,4}(?:-2)?)\b/gi)) {
    const socket = match[1].toUpperCase() + match[2]
    if (SUPPORTED_SOCKETS.has(socket)) values.push(socket)
    else unsupported = true
  }
  if (board) {
    for (const [pattern, socket] of CHIPSET_SOCKETS) {
      if (pattern.test(text)) values.push(socket)
    }
    return { values, unsupported }
  }
  for (const match of name.matchAll(/\bryzen(?:™|\(tm\))?\s+[3579]\s+(?:pro\s+)?(\d)\d{3}(?:X3D|XT?|F|G[ET]?)?\b/gi)) {
    if (/[1-5]/.test(match[1])) values.push('AM4')
    if (/[7-9]/.test(match[1])) values.push('AM5')
  }
  if (/\bcore\s*(?:\(tm\)\s*)?ultra\s+[579]\s+2\d{2}(?:KF?|F|T)?\b/i.test(name)) values.push('LGA1851')
  for (const match of name.matchAll(/\bi[3579][-\s](1[0-4]|[6-9])\d{3}(?:K[FS]?|F|T)?\b/gi)) {
    const generation = Number(match[1])
    values.push(generation >= 12 ? 'LGA1700' : generation >= 10 ? 'LGA1200' : generation >= 8 ? 'LGA1151-2' : 'LGA1151')
  }
  return { values, unsupported }
}

function onlyValue<T>(values: Set<T>): T | null {
  return values.size === 1 ? [...values][0] : null
}

export function cpuSocket(name: string): string | null {
  const { values, unsupported } = socketEvidence(name, {}, false)
  return unsupported ? null : onlyValue(new Set(values))
}

export function currentSocket(parts: PartInput[]): string | null {
  const { values, unsupported } = currentEvidence('CPU', parts, socketEvidence)
  return unsupported ? null : onlyValue(values)
}

// Intel 11세대는 H410·B460과 호환되지 않는다. 나머지 보드도 BIOS 확인은 별도다.
// https://www.intel.com/content/www/us/en/support/articles/000056574/processors.html
// PRIME B460M-A는 B460, 이름이 비슷한 PRIME B460M-A R2.0은 H470이다.
// https://www.asus.com/motherboards-components/motherboards/prime/prime-b460m-a/techspec/
// https://www.asus.com/motherboards-components/motherboards/prime/prime-b460m-a-r2-0/techspec/
function lga1200Match(parts: PartInput[], name: string, spec: CatalogSpecification): PlatformMatch {
  const generations = new Set([...name.matchAll(/\bi[3579][-\s](1[01])\d{3}(?:K[FS]?|F|T)?\b/gi)]
    .map((match) => Number(match[1])))
  if (spec.generation != null) generations.add(Number(spec.generation))
  const generation = onlyValue(generations)
  if (generation === 10) return 'MATCH'
  if (generation !== 11) return 'UNKNOWN_PRODUCT'

  const chipsets = new Set<string>()
  const collectChipsets = (text: string) => {
    for (const match of text.matchAll(new RegExp(LGA1200_CHIPSET, 'gi'))) chipsets.add(match[1].toUpperCase())
  }
  for (const board of parts.filter((part) => part.type === 'MOTHERBOARD')) {
    const { model, chipset, revision, hardwareRevision } = board.specs
    const label = [board.displayName, model].join(' / ')
    collectChipsets(String(chipset ?? ''))
    const r2 = /\bPRIME\s+B460M-A\s+R2\.0\b/i.test(label) ||
      (/\bPRIME\s+B460M-A\b/i.test(label) && /^R2\.0$/i.test(String(revision ?? hardwareRevision)))
    if (r2) {
      chipsets.add('H470')
      continue
    }
    // 다른 리비전은 제품명과 실제 칩셋이 다를 수 있어 명시된 칩셋만 사용한다.
    if (revision || hardwareRevision || /\b(?:R|REV(?:ISION)?\.?|V(?:ER(?:SION)?)?\.?)\s*\d/i.test(label)) continue
    collectChipsets(label)
  }
  if (chipsets.size > 1) return 'CONFLICT_PC'
  if (!chipsets.size) return 'UNKNOWN_PC'
  return chipsets.has('B460') || chipsets.has('H410') ? 'MISMATCH' : 'MATCH'
}

function currentEvidence<T>(
  kind: 'CPU' | 'RAM',
  parts: PartInput[],
  inspect: (name: string, specs: CatalogSpecification, board: boolean) => { values: T[]; unsupported: boolean },
) {
  const values = new Set<T>()
  let unsupported = false
  for (const { type, displayName, specs } of parts) {
    if (type !== kind && type !== 'MOTHERBOARD') continue
    const found = inspect(displayName, specs, type === 'MOTHERBOARD')
    if (found.unsupported) unsupported = true
    for (const value of found.values) values.add(value)
  }
  return { values, unsupported }
}

export function platformMatch(
  kind: 'CPU' | 'GPU' | 'RAM',
  parts: PartInput[],
  product: { name: string; specification?: CatalogSpecification },
): PlatformMatch {
  if (kind === 'GPU') return 'MATCH'
  const inspect = kind === 'CPU' ? socketEvidence : memoryEvidence
  const current = currentEvidence<string | number>(kind, parts, inspect)
  if (current.values.size > 1) return 'CONFLICT_PC'
  if (current.unsupported) return 'UNSUPPORTED_PC'
  if (!current.values.size) return 'UNKNOWN_PC'

  const candidate = inspect(product.name, product.specification ?? {}, false)
  if (candidate.unsupported) return 'MISMATCH'
  const value = onlyValue(new Set<string | number>(candidate.values))
  if (value === null) return 'UNKNOWN_PRODUCT'
  if (!current.values.has(value)) return 'MISMATCH'
  return value === 'LGA1200' ? lga1200Match(parts, product.name, product.specification ?? {}) : 'MATCH'
}
