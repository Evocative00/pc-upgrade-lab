import type { PartType } from '../pc-scan/types.ts'
import { getPartTypeInfo } from '../pc/partCategories.ts'
import { getPartStatus } from '../pc/partDraft.ts'
import type { PartDraft } from '../pc/types.ts'
import type { CompatibilityCheck } from './compatibility.ts'
import type { CompatibilityState } from './useCompatibility.ts'

export type CompatibilityScope = { missing: PartType[]; unlinked: PartType[] }
export type GuideItem = { message: string; types: PartType[]; checks: CompatibilityCheck[] }
export type CheckDisplayStatus = CompatibilityCheck['status'] | 'INFO' | 'WAITING'
export type CompatibilityGuide = {
  status: CompatibilityState['status']
  displayStatus: (check: CompatibilityCheck) => CheckDisplayStatus
  summary: { tone: 'good' | 'caution' | 'danger' | 'neutral'; title: string; detail: string }
  conflicts: GuideItem[]
  actions: GuideItem[]
  caseFitConfirmed: boolean
  references: GuideItem[]
  waiting: GuideItem | null
  scope: CompatibilityScope
  checks: CompatibilityCheck[]
  error?: string
}

export const checkedTypes: readonly PartType[] = ['CPU', 'MOTHERBOARD', 'RAM', 'GPU', 'PSU', 'CASE']
const fields = new Map<string, PartType>([
  ['cpuProductId', 'CPU'], ['motherboardProductId', 'MOTHERBOARD'], ['ram', 'RAM'],
  ['gpuProductId', 'GPU'], ['psuProductId', 'PSU'], ['caseProductId', 'CASE'],
])

export function compatibilityScope(drafts: PartDraft[]): CompatibilityScope {
  const filled = drafts.filter((draft) => getPartStatus(draft) !== 'empty')
  return {
    missing: checkedTypes.filter((type) => !filled.some((draft) => draft.type === type)),
    unlinked: checkedTypes.filter((type) => filled.some((draft) => draft.type === type && !draft.catalogProductId)),
  }
}

function partTypes(names: string[]): PartType[] {
  return [...new Set(names.map((name) => fields.get(name.replace(/^ram\[\d+\].*$/, 'ram')))
    .filter((type) => type !== undefined))]
}

function onlyRequires(check: CompatibilityCheck, key: string) {
  return check.requiredInformation?.length === 1 && check.requiredInformation[0] === key
}

// 필요한 근거가 명확한 경우에만 자료 공백으로 분류한다. BIOS 버전·리비전·스테핑은 직접 확인 대상이다.
function referenceMessage(check: CompatibilityCheck): string | null {
  if (check.status !== 'NEEDS_CHECK') return null
  const { code } = check
  if ((code === 'CPU_MANUFACTURER_SUPPORT' || code === 'CPU_BIOS') && onlyRequires(check, 'manufacturerCpuSupport'))
    return '메인보드 제조사의 CPU 지원 목록과 BIOS 조건을 확인하세요.'
  if (code === 'CPU_RAM_CAPACITY' && onlyRequires(check, 'cpuMemorySupport.maxMemoryBytes'))
    return 'CPU 제조사에서 최대 메모리 용량을 확인하세요.'
  if (code === 'MOTHERBOARD_RAM_CAPACITY' && onlyRequires(check, 'motherboardSpecification.maxMemoryBytes'))
    return '메인보드 제조사에서 최대 메모리 용량을 확인하세요.'
  if (/^CPU_RAM_TYPE_\d+$/.test(code) && onlyRequires(check, 'cpuMemorySupport.supportedTypes'))
    return 'CPU의 DDR 지원 목록을 확인하세요.'
  // 비교할 상품이 모두 연결돼도 공표 규격이 비어 있을 수 있다. 입력 대기는 이 분류보다 먼저 적용한다.
  const required = check.requiredInformation
  if (required?.length === 2) {
    const ram = required.some(isRamField)
    if (code === 'CPU_SOCKET' && required.includes('cpuProductId') && required.includes('motherboardProductId'))
      return 'CPU와 메인보드의 소켓 규격을 확인하세요.'
    if (ram && /^CPU_RAM_TYPE_\d+$/.test(code) && required.includes('cpuMemorySupport.supportedTypes'))
      return 'CPU의 DDR 지원 목록을 확인하세요.'
    if (ram && required.includes('motherboardProductId')) {
      if (/^MOTHERBOARD_RAM_TYPE_\d+$/.test(code)) return '메인보드와 메모리의 DDR 종류를 확인하세요.'
      if (/^MOTHERBOARD_RAM_FORM_\d+$/.test(code)) return '메인보드와 메모리의 장착 규격을 확인하세요.'
    }
  }
  return null
}

const isLink = (code: string) => code.startsWith('CATALOG_LINK_') || code === 'CPU_CATALOG_LINK' || code === 'MOTHERBOARD_CATALOG_LINK'
const isPair = (code: string) => code === 'GPU_PAIR_SELECTION' || code === 'PSU_PAIR_SELECTION'
const isRamField = (field: string) => /^ram\[\d+\]/.test(field)
const dependentChecks = new Set([
  'CPU_SOCKET', 'CPU_MANUFACTURER_SUPPORT', 'CPU_RAM_CAPACITY', 'MOTHERBOARD_RAM_CAPACITY', 'RAM_SLOT_COUNT',
  'MOTHERBOARD_CASE_FORM', 'GPU_CASE_LENGTH', 'GPU_CASE_HEIGHT', 'GPU_CASE_THICKNESS', 'GPU_CASE_SLOTS',
  'GPU_CASE_INSTALLATION', 'PSU_CASE_FORM', 'PSU_CASE_LENGTH', 'PSU_CASE_INSTALLATION',
  'GPU_PSU_WATTAGE', 'GPU_PSU_CONNECTORS', 'GPU_PSU_CABLE_POWER',
])
const ramCheck = /^(CPU_RAM_TYPE|MOTHERBOARD_RAM_TYPE|MOTHERBOARD_RAM_FORM|RAM_MODULE_FEATURES)_\d+$/

// 한 부품을 입력하면 함께 해소되는 검사만 묶는다. 다른 RAM 행과 새 서버 규칙은 추정하지 않는다.
function inputDependencies(checks: CompatibilityCheck[], scope: CompatibilityScope) {
  const links = checks.filter((check) => isLink(check.code) && check.status === 'NEEDS_CHECK')
  const linkFields = new Set(links.flatMap((check) => check.affectedFields))
  const unlinkedRam = [...linkFields].some(isRamField)
  const unavailable = new Set([...scope.missing, ...scope.unlinked, ...partTypes([...linkFields])])
  const invalid = checks.filter((check) => /^(CPU|MOTHERBOARD|GPU|PSU|CASE)_(SELECTION|QUANTITY)$/.test(check.code))
  const invalidTypes = new Set(invalid.flatMap((check) => partTypes(check.affectedFields)))
  const noRam = checks.some(check => check.code === 'RAM_SELECTION')
  if (noRam) unavailable.add('RAM')
  if (!unlinkedRam && checks.some(check => /^RAM_(QUANTITY_|SELECTION_COUNT)/.test(check.code))) invalidTypes.add('RAM')
  function blockedBy(check: CompatibilityCheck): PartType[] | null {
    const { code, affectedFields } = check
    if (isPair(code)) return []
    if (isLink(code) || code === 'RAM_SELECTION') {
      const types = partTypes(affectedFields)
      return types.length ? types.filter(type => !invalidTypes.has(type)) : null
    }
    const biosDependency = code === 'CPU_BIOS' && onlyRequires(check, 'manufacturerCpuSupport')
    if (!biosDependency && !dependentChecks.has(code) && !ramCheck.test(code)) return null
    const requiredFields = biosDependency ? ['cpuProductId', 'motherboardProductId'] : affectedFields
    const blocked = requiredFields.filter((field) => {
      if (isRamField(field)) return linkFields.has(field)
      const type = fields.get(field)
      // 일부 RAM의 수량 오류가 요청에 포함된 정상 행 전체의 용량·슬롯 검사를 가리지 않게 한다.
      if (type === 'RAM' && !noRam && invalidTypes.has('RAM')) return false
      return type && (unavailable.has(type) || invalidTypes.has(type))
    })
    return blocked.length ? partTypes(blocked).filter(type => !invalidTypes.has(type)) : null
  }
  return { blockedBy, invalidTypes }
}

const clean = (text: string) => text.trim().replace(/\s+/g, ' ')
const labels = (types: PartType[]) => types.map((type) => getPartTypeInfo(type).label).join('·')

function waitingItem(unlinked: PartType[], checks: CompatibilityCheck[], targets: Set<PartType>): GuideItem | null {
  if (unlinked.length) return {
    message: `${labels(unlinked)} 항목을 카탈로그에 연결하면 관련 규격을 검사할 수 있습니다.`,
    types: unlinked, checks,
  }
  const pair = checks.find((check) => isPair(check.code))
  if (pair && !targets.size) return {
    message: clean(pair.message), types: pair.code === 'GPU_PAIR_SELECTION' ? ['PSU', 'CASE'] : ['GPU', 'CASE'], checks,
  }
  const types = checkedTypes.filter((type) => targets.has(type))
  if (!types.length) return null
  let message = `${labels(types)} 정보를 입력하면 관련 규격을 검사할 수 있습니다.`
  if (types.join() === 'MOTHERBOARD,RAM') message = '메인보드와 메모리를 선택하면 CPU 호환성을 확인할 수 있습니다.'
  if (types.join() === 'GPU') message = '별도 그래픽카드를 사용한다면 모델을 입력하세요.'
  return { message, types, checks }
}

// 판정이 끝난 뒤 단위·수치를 보존하면서 긴 안내만 다듬는다. 알 수 없는 문구는 원문을 사용한다.
function itemMessage(check: CompatibilityCheck) {
  const message = clean(check.message)
  if (check.status === 'INCOMPATIBLE') {
    if (check.code === 'GPU_PSU_WATTAGE') {
      return message.replace(/^파워 정격 (\d+ W) \/ 그래픽카드 제조사 최소 시스템 출력 (\d+ W): 공표 최소 출력에 미달합니다\.$/,
        '파워 정격 $1 · 그래픽카드 최소 요구 출력 $2')
    }
    if (/^(GPU|PSU)_CASE_/.test(check.code)) {
      return message.replace(/^(.+ [\d.]+ (?:mm|슬롯)) \/ 케이스 허용값 ([\d.]+ (?:mm|슬롯)): 허용 공간을 초과합니다\.$/,
        '$1 · 케이스 한도 $2')
    }
    if (check.code === 'CPU_SOCKET') return message.replace('소켓가 다릅니다', '소켓이 다릅니다')
  }
  if (check.status === 'NEEDS_CHECK' && check.code === 'CPU_BIOS' && check.requiredInformation?.includes('currentBiosVersion') &&
    message.startsWith('현재 BIOS를 확인해 주세요. 메인보드 리비전')) {
    return '현재 BIOS와 보드 리비전·CPU 스테핑별 최소 지원 버전을 대조하세요.'
  }
  return message
}

function installationGroup(check: CompatibilityCheck) {
  const { code, requiredInformation: required } = check
  if (!dependentChecks.has(code) || !required?.length) return null
  const pair = /^(GPU_CASE|PSU_CASE)_(LENGTH|HEIGHT|THICKNESS|SLOTS|INSTALLATION)$/.exec(code)?.[1]
  if (!pair) return null
  const part = pair === 'GPU_CASE' ? 'gpu' : 'psu'
  if (onlyRequires(check, 'caseInstallationConditions') || onlyRequires(check, `${part}InstallationConditions`)) return pair
  return required.length === 2 && required.includes('caseProductId') && required.includes(`${part}ProductId`) ? pair : null
}

// 동일한 규격을 여러 RAM에서 확인한 경우에만 행 번호를 제거한다. 길이·두께·출력 등 서로 다른 충돌은 유지한다.
function groupItems(checks: CompatibilityCheck[], kind: 'conflict' | 'action' | 'reference'): GuideItem[] {
  const groups = new Map<string, GuideItem>()
  for (const check of checks) {
    const code = check.code.replace(ramCheck, '$1')
    const message = (kind === 'reference' && referenceMessage(check)) || itemMessage(check) ||
      (kind === 'conflict' ? '맞지 않는 부품 조합을 변경하세요.' : '부품의 지원 조건을 확인하세요.')
    const installation = kind === 'action' ? installationGroup(check) : null
    const key = installation ?? (kind === 'reference' ? message : code + '\n' + message)
    const group = groups.get(key)
    if (!group) groups.set(key, { message, checks: [check], types: partTypes(check.affectedFields) })
    else group.checks.push(check)
  }
  for (const [key, item] of groups) {
    if (item.checks.length < 2 || (key !== 'GPU_CASE' && key !== 'PSU_CASE')) continue
    const detail = item.checks.find((check) => check.code.endsWith('_INSTALLATION'))
    item.message = detail ? clean(detail.message) : key === 'GPU_CASE'
      ? '그래픽카드의 크기와 케이스의 장착 공간을 비교하세요.' : '파워 길이와 케이스의 장착 공간을 비교하세요.'
  }
  return [...groups.values()]
}

type Findings = Pick<CompatibilityGuide, 'conflicts' | 'actions' | 'waiting' | 'references' | 'checks'>

function summarize(state: CompatibilityState, { conflicts, actions, waiting, references, checks }: Findings,
  unchecked: boolean): CompatibilityGuide['summary'] {
  if (state.status === 'loading') return {
    tone: 'neutral', title: '검사 중…', detail: '선택한 부품의 규격을 비교하고 있습니다.',
  }
  if (state.status === 'error') return {
    tone: 'caution', title: '검사 실패', detail: '호환 여부를 확인하지 못했습니다. 다시 검사해 주세요.',
  }
  if (state.status === 'idle' || !checks.length) return {
    tone: 'neutral', title: state.status === 'idle' ? '검사 전' : '검사 결과 없음',
    detail: waiting?.message ?? '카탈로그에서 부품을 선택하면 관련 규격을 자동으로 검사합니다.',
  }
  if (conflicts.length) return { tone: 'danger', title: `비호환 ${conflicts.length}건`, detail: conflicts[0].message }
  if (actions.length) return { tone: 'caution', title: `확인 필요 ${actions.length}건`, detail: actions[0].message }
  if (waiting) return { tone: 'neutral', title: '입력 대기', detail: waiting.message }
  if (references.length) return { tone: 'neutral', title: '일부 미확인', detail: references[0].message }
  if (!checks.some((check) => check.code === 'CPU_SOCKET' && check.status === 'COMPATIBLE')) {
    return { tone: 'caution', title: '소켓 확인 필요', detail: 'CPU와 메인보드의 소켓 일치를 검사 결과에서 확인할 수 없습니다.' }
  }
  if (unchecked) return { tone: 'neutral', title: '일부 검사 제외', detail: '검사 결과가 없는 부품의 규격은 따로 확인하세요.' }
  return {
    tone: 'good', title: '검사 항목 호환', detail: '검사한 규격이 일치합니다. 쿨러와 저장장치 등은 별도 확인이 필요합니다.',
  }
}

/** 원문과 서버 판정은 그대로 보존하고 화면에서 처리할 일의 개수만 계산한다. */
export function buildCompatibilityGuide(state: CompatibilityState, scope: CompatibilityScope, unchecked = false): CompatibilityGuide {
  const checks = state.status === 'done' ? state.result.checks : []
  const conflicts = groupItems(checks.filter(check => check.status === 'INCOMPATIBLE'), 'conflict')
  const { blockedBy, invalidTypes } = inputDependencies(checks, scope)
  const inputs: CompatibilityCheck[] = []
  const targets = new Set<PartType>()
  const pending: CompatibilityCheck[] = []
  const gaps: CompatibilityCheck[] = []
  for (const check of checks) {
    if (check.status !== 'NEEDS_CHECK') continue
    const blocked = blockedBy(check)
    if (blocked) {
      inputs.push(check)
      blocked.forEach(type => targets.add(type))
    } else if (referenceMessage(check)) gaps.push(check)
    else if (check.code === 'CPU_BIOS') pending.unshift(check)
    else pending.push(check)
  }

  // 리비전 또는 스테핑을 먼저 확인해야 하는 BIOS는 같은 조치에 종속된다.
  const support = pending.find(check => check.code === 'CPU_MANUFACTURER_SUPPORT')
  const actions = groupItems(pending, 'action')
  const references = groupItems(gaps.filter(check => !support || check.code !== 'CPU_BIOS'), 'reference')
  if (support) actions.find(item => item.checks.includes(support))?.checks.push(...gaps.filter(check => check.code === 'CPU_BIOS'))

  if (checks.length && !inputs.length && !actions.length && !conflicts.length) {
    scope.missing.forEach(type => targets.add(type))
  }
  const unlinked = scope.unlinked.filter(type => !invalidTypes.has(type))
  const waiting = state.status === 'loading' || state.status === 'error' ? null : waitingItem(unlinked, inputs, targets)
  const findings = { conflicts, actions, waiting, references, checks }
  const waitingChecks = new Set(inputs)
  const referenceChecks = new Set(references.flatMap(item => item.checks))
  const covered = new Set(checks.flatMap(check => partTypes(check.affectedFields)))
  const partial = unchecked || checkedTypes.some(type => !covered.has(type))
  // 충돌이 사라진 것만으로는 통과가 아니다. 부품을 빼거나 제원이 없는 제품으로 바꿀 수도 있다.
  const caseFitConfirmed = state.status === 'done' && state.result.status !== 'INCOMPATIBLE' &&
    !partial && !waiting && !scope.missing.length && !scope.unlinked.length && !invalidTypes.size && !conflicts.length &&
    ['CPU_SOCKET', 'MOTHERBOARD_CASE_FORM', 'PSU_CASE_FORM', 'PSU_CASE_LENGTH'].every(code =>
      checks.some(check => check.code === code && check.status === 'COMPATIBLE'))
  return {
    ...findings, status: state.status, scope, caseFitConfirmed,
    displayStatus: check => waitingChecks.has(check) ? 'WAITING' : referenceChecks.has(check) ? 'INFO' : check.status,
    summary: summarize(state, findings, partial), error: state.status === 'error' ? state.message : undefined,
  }
}
