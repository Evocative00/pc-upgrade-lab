import type { CatalogSpecification } from '../catalog/catalogTypes.ts'
import type { PartInput } from '../pc-scan/types.ts'

// Win32_PhysicalMemory.SMBIOSMemoryType은 SMBIOS Type 17의 원시 값(십진수)이다.
// https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-physicalmemory
// DMTF DSP0134 3.7.1 §7.18.2 Table 77, Memory Device — Type
// https://www.dmtf.org/sites/default/files/standards/documents/DSP0134_3.7.1.pdf#page=103
const SMBIOS_DDR = new Map([[24, 3], [26, 4], [34, 5]])
// 구형 DDR, 버퍼드 메모리, LPDDR, 비휘발성 메모리, HBM은 일반 DDR3~5 후보와 구분한다.
const UNSUPPORTED_SMBIOS = new Set([18, 19, 20, 25, 27, 28, 29, 30, 31, 32, 33, 35, 36])
const UNSUPPORTED_RAM = /\b(?:LP[-\s]?DDR|GDDR|HBM|DDR[-\s]?(?:[12]\b|3L)|(?:SO|LR|R|FB)[-\s_]?DIMM\b)|노트북/i

export function memoryEvidence(name: string, specs: CatalogSpecification, board: boolean) {
  const text = [name, specs.memoryType, specs.moduleFormFactor, specs.memoryFormFactor,
    board ? null : specs.formFactor].join(' / ')
  const values = [...text.matchAll(/\bDDR[-\s]?([345])\b/gi)].map((match) => Number(match[1]))
  if (board) {
    // 예: ASUS PRIME B760M-A D4. B760 칩셋 자체만으로는 DDR4/5를 구분할 수 없다.
    for (const match of name.matchAll(/\bD([45])\b/gi)) values.push(Number(match[1]))
  }
  const code = Number(specs.smbiosMemoryType)
  const generation = SMBIOS_DDR.get(code)
  if (generation) values.push(generation)
  const buffered = /^(?:REGISTERED|LOAD_REDUCED)$/i.test(String(specs.bufferType))
  return { values, unsupported: UNSUPPORTED_RAM.test(text) || UNSUPPORTED_SMBIOS.has(code) || buffered }
}

export function ddrGeneration(name: string): number | null {
  const { values, unsupported } = memoryEvidence(name, {}, false)
  return !unsupported && new Set(values).size === 1 ? values[0] : null
}

export type InstalledMemory = {
  generation: number | null
  quantity: number | null
  capacityBytes: number | null
  status: 'KNOWN' | 'UNKNOWN' | 'CONFLICT' | 'UNSUPPORTED'
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

/** 기존 모듈을 새 보드에 옮길 때의 총량. 입력 행과 장치 한 개의 capacityBytes는 그대로 둔다. */
export function installedMemory(parts: PartInput[]): InstalledMemory {
  const modules = parts.filter((part) => part.type === 'RAM')
  if (!modules.length) return { generation: null, quantity: null, capacityBytes: null, status: 'UNKNOWN' }

  const generations = new Set<number>()
  let unsupported = false
  let missingType = false
  let quantity: number | null = 0
  let capacityBytes: number | null = 0
  for (const part of modules) {
    const found = memoryEvidence(part.displayName, part.specs, false)
    if (found.unsupported) unsupported = true
    if (!found.values.length) missingType = true
    for (const generation of found.values) generations.add(generation)

    const count = part.quantity
    const bytes = part.specs.capacityBytes
    if (!positiveInteger(count) || count > 64) quantity = null
    if (quantity !== null) quantity += count
    if (quantity === null || !positiveInteger(bytes)) capacityBytes = null
    else if (capacityBytes !== null) {
      capacityBytes += count * bytes
      if (!Number.isSafeInteger(capacityBytes)) capacityBytes = null
    }
  }

  // 기존 보드 표기는 충돌 검사용이다. 보드의 D4 표기나 옆 슬롯 모듈로 미확인 RAM의 규격을 채우지 않는다.
  for (const board of parts.filter((part) => part.type === 'MOTHERBOARD')) {
    const found = memoryEvidence(board.displayName, board.specs, true)
    if (found.unsupported) unsupported = true
    for (const generation of found.values) generations.add(generation)
  }
  const conflict = generations.size > 1
  const generation = unsupported || conflict || missingType ? null : [...generations][0]
  const status = conflict ? 'CONFLICT' : unsupported ? 'UNSUPPORTED'
    : generation === null || quantity === null || capacityBytes === null ? 'UNKNOWN' : 'KNOWN'
  return { generation, quantity, capacityBytes, status }
}

/** 카탈로그가 명시한 DIMM 세대, 슬롯 수, 총량 한도를 모두 확인한다. 개별 모듈 QVL 판정은 별개다. */
export function boardFitsMemory(
  spec: CatalogSpecification, generation: number, quantity: number, capacityBytes: number,
): boolean {
  const { memoryType, memoryFormFactor, memorySlotCount, maxMemoryBytes } = spec
  return [3, 4, 5].includes(generation) && typeof memoryType === 'string' &&
    memoryType.trim().toUpperCase() === 'DDR' + generation &&
    typeof memoryFormFactor === 'string' && memoryFormFactor.trim().toUpperCase() === 'DIMM' &&
    positiveInteger(quantity) && positiveInteger(memorySlotCount) && quantity <= memorySlotCount &&
    positiveInteger(capacityBytes) && positiveInteger(maxMemoryBytes) && capacityBytes <= maxMemoryBytes
}
