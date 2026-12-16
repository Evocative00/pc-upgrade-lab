import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { isPriceStatus } from '../src/features/catalog/catalogClient.ts'

// 실제 TSX 이벤트를 실행한다. 서버·카탈로그·수집기만 대체하고 화면별 훅 상태와
// 자식 컴포넌트의 마운트/정리를 유지해 목록 이동과 검사 결과 보존을 확인한다.
const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url))
const GIB = 1024 ** 3

test('추천 행에는 비교 가격 하나만 표시한다', () => {
  const h = harness()
  const { PriceLine } = h.load('features/planner/UpgradeRecommendationPanel.tsx')
  assert.equal(text(h.paint(PriceLine, { product: { priceKrw: 200000 } })), '₩200,000')
})

test('게임 진단에는 VRAM 비교 추정과 공식 예시 모델 확인을 구분해 표시한다', () => {
  const h = harness({ realPlanner: true })
  const { GameRequirementsDiagnosis } = h.load('features/planner/GameRequirementsDiagnosis.tsx')
  const diagnose = (gpu) => text(h.paint(GameRequirementsDiagnosis, {
    games: ['배틀그라운드'], resolution: 'FHD', targetFps: 60,
    parts: [part('CPU', 'Ryzen 5 7600'), part('GPU', gpu), part('RAM', 'DDR5', { capacityBytes: 16 * GIB })],
  }))
  const other = diagnose('GeForce RTX 4060')
  assert.match(other, /충족 추정.*비교 추정.*4GiB/)
  const example = diagnose('GeForce GTX 1060 6GB')
  assert.match(example, /공식 예시 모델과 필요한 VRAM을 같은 GPU에서 확인/)
  assert.doesNotMatch(example, /비교 추정.*4GiB 이상입니다/)
})

test('화질별로 목표 미달이 같으면 결과는 한 번만 쓰고 추정 근거는 상세에 둔다', () => {
  const h = harness({ realPlanner: true })
  const { GameRequirementsDiagnosis } = h.load('features/planner/GameRequirementsDiagnosis.tsx')
  const tree = h.paint(GameRequirementsDiagnosis, {
    games: ['사이버펑크 2077'], resolution: 'FHD', targetFps: 60,
    parts: [part('CPU', 'Core i7-12700F'), part('GPU', 'GeForce GTX 1660 SUPER'), part('RAM', 'DDR4', { capacityBytes: 16 * GIB })],
  })
  assert.equal(text(tree).match(/목표 미달 예상/g)?.length, 1)
  const range = text(find(tree, node => node.props?.className === 'planner-frame-estimate'))
  assert.match(range, /화질 낮음.*fps.*화질 높음.*fps/)
  assert.doesNotMatch(range, /기준점/)
  assert.match(text(find(tree, node => node.type === 'details')), /기준점/)
})

test('오버워치 2 진단은 목표별 CPU 한계와 공식 비교 보류를 구분해 표시한다', () => {
  const h = harness({ realPlanner: true })
  const { GameRequirementsDiagnosis } = h.load('features/planner/GameRequirementsDiagnosis.tsx')
  const diagnose = (targetFps, cpu = 'Core i5-10400F') => text(h.paint(GameRequirementsDiagnosis, {
    games: ['오버워치 2'], resolution: 'FHD', targetFps,
    parts: [part('CPU', cpu), part('GPU', 'GeForce RTX 4090'), part('RAM', 'DDR4', { capacityBytes: 16 * GIB })],
  }))
  const meets = diagnose(120)
  assert.match(meets, /CPU 예상 한계.*136~170fps.*목표 충족 예상/)
  assert.match(meets, /공식 권장 CPU.*직접 비교를 보류/)
  assert.match(diagnose(144), /일부 확인 필요.*CPU 예상 한계.*목표 경계/)
  assert.match(diagnose(240), /목표 미달 예상.*부족: CPU.*CPU 예상 한계.*목표 미달 예상/)
  assert.doesNotMatch(diagnose(120, 'Core i3-4150'), /목표 충족 예상|CPU 예상 한계약/)
})

test('오버워치 2 CPU 입력 확인만 필요하면 카탈로그를 기다리지 않고 안내를 표시한다', async () => {
  let requests = 0
  const h = harness({ realPlanner: true, searchCatalog: async () => { requests++ } })
  const { useUpgradePlan } = h.load('features/planner/useUpgradePlan.ts')
  const { UpgradeRecommendationPanel } = h.load('features/planner/UpgradeRecommendationPanel.tsx')
  const { defaultGoal } = h.load('features/planner/plannerGoal.ts')
  const props = { parts: [part('GPU', 'GeForce RTX 4090'), part('RAM', 'DDR4', { capacityBytes: 16 * GIB })],
    goal: { ...defaultGoal(), purpose: 'GAME', games: ['오버워치 2'] }, option: 'BALANCED',
    overrides: {}, excludedIds: [], enabled: true }
  function Probe() {
    return UpgradeRecommendationPanel({ ...props, state: useUpgradePlan(props) })
  }
  const rendered = text(h.paint(Probe))
  await new Promise(setImmediate)
  assert.equal(requests, 0)
  assert.match(rendered, /CPU 모델명/)
  assert.doesNotMatch(rendered, /불러오는 중|목표 충족 예상|부품별 후보와 제외 사유/)
})

test('추천 목록 조회 실패 후 다시 불러오면 현재 플랜을 복구한다', async () => {
  let fail = true
  const h = harness({ searchCatalog: async () => {
    if (fail) throw new Error('temporary catalog failure')
    return { items: [], page: 0, size: 100, totalElements: 0, totalPages: 0, attributions: [] }
  } })
  const { useUpgradePlan } = h.load('features/planner/useUpgradePlan.ts')
  const { defaultGoal } = h.load('features/planner/plannerGoal.ts')
  let state
  function Probe() {
    state = useUpgradePlan({ parts: [], goal: defaultGoal(), option: 'VALUE', overrides: {}, excludedIds: [], enabled: true })
    return null
  }
  h.paint(Probe)
  await new Promise(setImmediate)
  h.paint(Probe)
  assert.equal(state.load.status, 'error')
  fail = false
  state.retry()
  h.paint(Probe)
  await new Promise(setImmediate)
  h.paint(Probe)
  assert.equal(state.load.status, 'ready')
  assert.ok(state.plan)
})

test('잘못된 예산 초안은 남아 있고 버튼·단계 링크·이전 진단 주소로 진행하지 않는다', () => {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=2' })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const props = { stateKey: 'pc:1:', pcName: '내 PC', parts: [part('CPU', 'Ryzen 5 5600')], onBackToPc() {} }
  const budgetInput = (tree) => find(tree, (node) => node.props?.['aria-label'] === '업그레이드 예산')
  const stepButton = (tree, label) => find(tree, (node) => node.type === 'button' && text(node) === label)
  button(h.paint(UpgradePlanner, props), '게임').props.onClick()
  button(h.paint(UpgradePlanner, props), '발로란트').props.onClick()
  let tree = h.paint(UpgradePlanner, props)
  assert.equal(button(tree, '진단 결과 보기 →').props.disabled, false)
  budgetInput(tree).props.onChange({ target: { value: '99999' } })
  tree = h.paint(UpgradePlanner, props)
  budgetInput(tree).props.onBlur?.()
  assert.equal(button(tree, '진단 결과 보기 →').props.disabled, true)
  assert.equal(stepButton(tree, '3 진단').props.disabled, true)
  assert.equal(stepButton(tree, '4 추천 플랜').props.disabled, true)
  assert.equal(budgetInput(tree).props['aria-invalid'], true)
  assert.match(text(tree), /10만 원부터 500만 원까지/)
  h.window.location.hash = '#/upgrade/pcs/1?step=3'
  tree = h.paint(UpgradePlanner, props)
  assert.equal(budgetInput(tree).props.value, '99999')
  assert.doesNotMatch(text(tree), /현재 구성 진단/)
  assert.match(h.window.location.hash, /step=2$/)
  button(h.paint(UpgradePlanner, props), '50만').props.onClick()
  tree = h.paint(UpgradePlanner, props)
  assert.equal(budgetInput(tree).props.value, '500000')
  const summary = find(tree, (node) => node.props?.['aria-label'] === '진단 기준')
  assert.match(text(summary), /₩500,000.*발로란트/)
  assert.equal(button(summary, '진단 결과 보기 →').props.disabled, false)
})

test('직접 입력한 게임은 조합 완료 후 Enter로 추가하고 선택 목록에서 바로 해제한다', () => {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=2' })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const props = { stateKey: 'pc:1:', pcName: '내 PC', parts: [part('CPU', 'Ryzen 5 5600')], onBackToPc() {} }
  const input = (tree) => find(tree, (node) => node.type === 'input' && node.props.id === 'planner-custom-game')
  const remove = (tree) => elements(tree).find((node) => node.props?.['aria-label'] === '직접 입력한 게임 선택 해제')
  button(h.paint(UpgradePlanner, props), '게임').props.onClick()
  input(h.paint(UpgradePlanner, props)).props.onChange({ target: { value: ' 직접 입력한 게임 ' } })
  let tree = h.paint(UpgradePlanner, props)
  input(tree).props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: true }, preventDefault() { assert.fail('조합을 막지 않는다') } })
  assert.equal(remove(h.paint(UpgradePlanner, props)), undefined)
  let prevented = false
  input(tree).props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: false }, preventDefault() { prevented = true } })
  assert.equal(prevented, true)
  tree = h.paint(UpgradePlanner, props)
  assert.equal(input(tree).props.value, '')
  assert.equal(button(tree, '진단 결과 보기 →').props.disabled, false)
  assert.match(text(tree), /목록에 없는 게임은 사양 자료가 없어.*전체 목표 충족 여부는 확인할 수 없습니다/)
  remove(tree).props.onClick()
  tree = h.paint(UpgradePlanner, props)
  assert.equal(remove(tree), undefined)
  assert.equal(button(tree, '진단 결과 보기 →').props.disabled, true)
})

// 후보가 없는 상태와 직접 편집 가능한 추천 상태를 구별한다.
function catalogWithCpu(type) {
  const time = '2026-11-02T00:00:00Z'
  const items = type === 'CPU' ? [{ id: 'cpu3900', type, manufacturer: 'AMD', modelName: 'Ryzen 9 3900X',
    currentPrice: { amountKrw: 400_000, sourceName: 'TEST', sourceUrl: 'https://example.com', observedAt: time },
    priceStatus: { origin: 'SHARED', lookupStatus: 'OK', freshness: 'FRESH', catalogVersion: 'test',
      checkedAt: time, lastSuccessAt: time, includedInTotal: true } }] : []
  return { items, page: 0, size: 100, totalElements: items.length, totalPages: items.length, attributions: [],
    specifications: items.length ? { cpu3900: { socketCode: 'AM4', coreCount: 12 } } : {} }
}

test('같은 GPU 상품을 재사용해도 Blender와 영상 편집의 추천과 배율 기준이 바뀐다', async () => {
  const h = harness({ realPlanner: true, searchCatalog: async type => {
    assert.equal(type, 'GPU')
    const sample = catalogWithCpu('CPU').items[0]
    const items = [
      { ...sample, type, manufacturer: 'MSI', id: 'render', modelName: 'GeForce RTX 5060' },
      { ...sample, type, manufacturer: 'Sapphire', id: 'video', modelName: 'Radeon RX 7700 XT' },
    ]
    return { items, page: 0, size: 100, totalElements: 2, totalPages: 1, attributions: [],
      specifications: { render: { vramBytes: 8 * GIB }, video: { vramBytes: 12 * GIB } } }
  } })
  const { useUpgradePlan } = h.load('features/planner/useUpgradePlan.ts')
  const { UpgradeRecommendationPanel } = h.load('features/planner/UpgradeRecommendationPanel.tsx')
  const { defaultGoal } = h.load('features/planner/plannerGoal.ts')
  const parts = [part('CPU', 'Ryzen 7 5800X', { cores: 8 }), part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GIB }),
    part('RAM', 'DDR4', { capacityBytes: 32 * GIB })]
  function Probe({ program }) {
    const goal = { ...defaultGoal(), purpose: 'CREATION', programs: [program] }
    const props = { parts, goal, option: 'BALANCED', overrides: {}, excludedIds: [], excludedCount: 0 }
    return UpgradeRecommendationPanel({ ...props, state: useUpgradePlan({ ...props, enabled: true }) })
  }
  const paint = program => h.paint(Probe, { program })
  paint('Blender')
  await settle()
  const render = paint('Blender')
  assert.match(text(byLabel(render, '선택한 플랜 교체 내역')), /RTX 5060/)
  assert.match(text(byLabel(render, '예상 성능')), /GPU 약 5~9초/)
  assert.match(text(openPlanDialog(() => paint('Blender'), '구성 조정')), /GPU 렌더 점수 약 8\.7배/)
  finishAdjustment(() => paint('Blender'))
  const video = paint('Premiere Pro')
  assert.match(text(byLabel(video, '선택한 플랜 교체 내역')), /RX 7700 XT/)
  assert.match(text(openPlanDialog(() => paint('Premiere Pro'), '구성 조정')), /GPU 상대 점수 약 4\.2배/)
  assert.deepEqual(h.calls.map(call => call.type), ['GPU'])
})

test('개발 추가 비교는 CPU만 조회하며 Docker의 동시 실행 수 대신 컴파일 시간을 보여 준다', async () => {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async type => catalogWithCpu(type) })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  const stateKey = 'pc:1:'
  pageStateStore().write(`${stateKey}goal`, { ...defaultGoal(), purpose: 'DEVELOPMENT', programs: ['Docker·가상 머신'] },
    defaultGoal, isUpgradeGoal)
  const paint = () => h.paint(UpgradePlanner, { stateKey, pcName: '개발 PC', onBackToPc() {},
    parts: [part('CPU', 'Ryzen 5 5600', { cores: 6 }), part('RAM', 'DDR4', { capacityBytes: 32 * GIB })] })
  button(paint(), '추가 성능 향상 비교').props.onClick()
  paint()
  paint()
  await settle()
  const tree = paint()
  assert.deepEqual(h.calls.map(call => call.type), ['CPU'])
  assert.match(text(tree), /Docker·가상 머신 · 컴파일 시간/)
  assert.match(text(openPlanDialog(paint, '구성 조정')), /예상 컴파일 처리량 약 1\.8배/)
  assert.doesNotMatch(text(tree), /CPU와 그래픽카드의 추가 성능/)
})

test('빈 상품 목록에는 0원 비교안 대신 재조회가 보이고, 다시 조회해 상품을 받으면 비교한다', async () => {
  let ready = false
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4',
    searchCatalog: async (type) => catalogWithCpu(ready ? type : '') })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  const stateKey = 'pc:1:'
  pageStateStore().write(`${stateKey}goal`, { ...defaultGoal(), purpose: 'OFFICE', programs: ['브라우저 탭'] }, defaultGoal, isUpgradeGoal)
  const props = { stateKey, pcName: '내 PC', parts: [part('CPU', 'Ryzen 5 5600')], onBackToPc() {} }
  h.paint(UpgradePlanner, props)
  await settle()
  let tree = h.paint(UpgradePlanner, props)
  assert.match(text(tree), /비교할 상품 정보가 부족합니다/)
  assert.match(text(tree), /선택한 용도의 진단 자료가 없어/)
  assert.doesNotMatch(text(tree), /₩0|최종 구성/)
  assert.equal(elements(tree).some(item => item.type === 'button' && text(item) === '플랜 비교'), false)
  ready = true
  button(tree, '다시 조회').props.onClick()
  h.paint(UpgradePlanner, props)
  await settle()
  tree = h.paint(UpgradePlanner, props)
  const paint = () => h.paint(UpgradePlanner, props)
  assert.match(text(byLabel(tree, '선택한 플랜 요약')), /400,000원/)
  const modal = openPlanDialog(paint, '플랜 비교')
  assert.match(text(modal), /가성비 · 추천 · 최고 성능 플랜은 교체 부품이 같아/)
  assert.equal(comparisonColumns(modal).length, 1)
  assert.match(text(comparisonColumns(modal)[0]), /400,000원/)
  const choices = ['가성비', '추천', '최고 성능'].map(label => planButton(modal, label))
  assert.deepEqual(choices.map(item => item.props['aria-pressed']), [false, true, false])
  let focused, prevented = false
  const buttons = choices.map((_, i) => ({
    focus() { focused = i }, closest: () => ({ querySelectorAll: () => buttons }),
  }))
  choices[1].props.onKeyDown({ key: 'ArrowRight', preventDefault() { prevented = true }, currentTarget: buttons[1] })
  assert.equal(focused, 2)
  assert.ok(prevented)
  assert.equal(text(byLabel(paint(), '선택한 플랜')), '추천')
  choices[focused].props.onClick()
  tree = paint()
  assert.equal(elements(tree).some(node => node.type === 'dialog'), false)
  assert.equal(text(byLabel(tree, '선택한 플랜')), '최고 성능')
})

async function gamePlanner({ parts, game, resolution, products }) {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async type => {
    const entry = products[type]
    if (!entry) return catalogWithCpu('')
    const sample = catalogWithCpu('CPU').items[0]
    const { id, manufacturer, modelName, amountKrw, spec } = entry
    const item = { ...sample, type, id, manufacturer, modelName, currentPrice: { ...sample.currentPrice, amountKrw } }
    return { items: [item], page: 0, size: 100, totalElements: 1, totalPages: 1, attributions: [], specifications: { [id]: spec } }
  } })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  const stateKey = 'pc:1:'
  const goal = { ...defaultGoal(), purpose: 'GAME', games: [game], resolution, targetFps: 60, budgetWon: 800_000 }
  pageStateStore().write(`${stateKey}goal`, goal, defaultGoal, isUpgradeGoal)
  const props = { stateKey, pcName: '게임 PC', parts, onBackToPc() {} }
  const paint = () => h.paint(UpgradePlanner, props)
  paint()
  await settle()
  return { paint, calls: h.calls, summary: tree => text(find(tree, node => node.props?.['aria-label'] === '선택한 플랜 요약')) }
}

test('발로란트 4K 60 FPS는 예산 증액 없이 CPU를 유지하고 목표를 채우는 GPU를 먼저 추천한다', async () => {
  const { paint, summary } = await gamePlanner({
    game: '발로란트', resolution: '4K',
    parts: [part('CPU', 'Ryzen 5 7600', { cores: 6 }), part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GIB }),
      part('RAM', 'DDR5', { capacityBytes: 8 * GIB }, 2)],
    products: {
      CPU: { id: 'cpu9800', manufacturer: 'AMD', modelName: 'Ryzen 7 9800X3D', amountKrw: 729_000,
        spec: { socketCode: 'AM5', coreCount: 8 } },
      GPU: { id: 'gpu5060', manufacturer: 'MSI', modelName: 'GeForce RTX 5060 8G VENTUS 2X OC', amountKrw: 668_760,
        spec: { vramBytes: 8 * GIB } },
    },
  })
  const tree = paint()
  assert.match(summary(tree), /668,760원/)
  assert.match(summary(tree), /목표 충족 예상/)
  assert.equal(text(byLabel(tree, '선택한 플랜')), '추천')
  const selected = byLabel(tree, '선택한 플랜 교체 내역')
  assert.match(text(selected), /RTX 5060/)
  assert.doesNotMatch(text(selected), /9800X3D/)
  assert.ok(!elements(tree).some(node => node.props?.['aria-label'] === '추천 조건 안내'))
})

test('목표를 확인할 수 없는 GPU만 남으면 자동 구매를 보류하고 직접 선택은 허용한다', async () => {
  const { paint, summary } = await gamePlanner({
    game: '발로란트', resolution: '4K',
    parts: [part('CPU', 'Ryzen 5 5600', { cores: 6 }), part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GIB }),
      part('RAM', 'DDR4', { capacityBytes: 8 * GIB }, 2)],
    products: {
      GPU: { id: 'rx7600', manufacturer: 'Sapphire', modelName: 'PULSE Radeon RX 7600 8GB', amountKrw: 493_440,
        spec: { vramBytes: 8 * GIB } },
    },
  })
  const tree = paint()
  assert.match(summary(tree), /교체 없음/)
  assert.match(summary(tree), /자동 교체를 보류/)
  const swap = byLabel(openPlanDialog(paint, '구성 조정'), '그래픽카드 변경')
  swap.props.onChange({ target: { value: 'rx7600' } })
  const manual = finishAdjustment(paint)
  assert.match(summary(manual), /493,440원/)
  assert.match(summary(manual), /추가 확인 필요/)
})

test('배틀그라운드에서 메모리 부족과 GPU 측정 자료 공백을 함께 해결하고 직접 유지 후 복원한다', async () => {
  const { paint, calls, summary } = await gamePlanner({
    game: '배틀그라운드', resolution: 'FHD',
    parts: [part('CPU', 'Core i5-10400F', { cores: 6 }), part('GPU', 'GeForce GTX 1060 6GB', { vramBytes: 6 * GIB }),
      part('RAM', 'DDR4', { capacityBytes: 4 * GIB }, 2)],
    products: {
      GPU: { id: 'gpu3060', manufacturer: 'MSI', modelName: 'GeForce RTX 3060 VENTUS 2X 8G OC', amountKrw: 472_590,
        spec: { vramBytes: 8 * GIB } },
      RAM: { id: 'ram16', manufacturer: 'Kingston', modelName: 'DDR4-2666 16GB', amountKrw: 172_000,
        spec: { moduleCount: 1, moduleCapacityBytes: 16 * GIB, memoryType: 'DDR4' } },
    },
  })
  const tree = paint()
  assert.deepEqual(calls.map(call => call.type).sort(), ['GPU', 'RAM'])
  assert.match(summary(tree), /644,590원/)
  assert.match(summary(tree), /목표 충족 예상/)
  const swap = byLabel(openPlanDialog(paint, '구성 조정'), '그래픽카드 변경')
  assert.equal(swap.props.value, 'gpu3060')
  const keep = find(swap, node => node.type === 'option' && text(node) === '지금 부품 유지')
  swap.props.onChange({ target: { value: keep.props.value } })
  const manual = finishAdjustment(paint)
  assert.match(summary(manual), /172,000원/)
  assert.match(summary(manual), /추가 확인 필요/)
  button(manual, '추천대로 되돌리기').props.onClick()
  const restored = paint()
  assert.match(summary(restored), /644,590원/)
  assert.match(summary(restored), /목표 충족 예상/)
  assert.equal(calls.length, 2)
})

test('검사 실패와 재시도 중에는 상품과 가격만 유지하고 완료 시 목표 경계를 보여 준다', async () => {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4',
    searchCatalog: async (type) => catalogWithCpu(type) })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  const stateKey = 'pc:1:'
  pageStateStore().write(`${stateKey}goal`, { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'] }, defaultGoal, isUpgradeGoal)
  const props = { stateKey, pcName: '내 PC', parts: [part('CPU', 'Ryzen 5 1600'),
    part('GPU', 'GeForce RTX 4070', { vramBytes: 12 * GIB }), part('RAM', 'DDR4', { capacityBytes: 16 * GIB })], onBackToPc() {} }
  const estimates = h.load('features/planner/frameEstimate.ts')
  estimates.estimateGameFrames = () => [{ preset: { label: '높음' }, low: 54, high: 66, target: 'BORDERLINE' }]
  const compatibility = h.load('features/builder/useCompatibility.ts')
  compatibility.useCompatibility = () => ({ status: 'error', message: '호환성 검사 실패' })
  h.paint(UpgradePlanner, props)
  await settle()
  let tree = h.paint(UpgradePlanner, props)
  const summary = (value) => text(find(value, (item) => item.props?.['aria-label'] === '선택한 플랜 요약'))
  assert.match(summary(tree), /성능 판정을 보류/)
  assert.doesNotMatch(summary(tree), /목표 경계|목표 미달|\d+fps/)
  assert.match(summary(tree), /검사 실패/)
  const before = h.calls.length
  compatibility.useCompatibility = () => ({ status: 'loading' })
  button(tree, '호환성 다시 검사').props.onClick()
  tree = h.paint(UpgradePlanner, props)
  assert.match(summary(tree), /검사 중/)
  assert.match(summary(tree), /400,000원/)
  assert.doesNotMatch(summary(tree), /목표 경계|목표 미달|\d+fps/)
  compatibility.useCompatibility = () => ({ status: 'done', result: { status: 'COMPATIBLE', checks: [] } })
  tree = h.paint(UpgradePlanner, props)
  assert.match(summary(tree), /목표 경계/)
  assert.doesNotMatch(summary(tree), /검사 중|검사 실패|목표 미달/)
  assert.equal(h.calls.length, before)
})

test('같은 PC에서 조건 초기화는 동의한 경우에만 예산·목적·직접 선택·제외 내역을 비우고 다른 PC와 부품은 유지한다', () => {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=2' })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const store = h.load('lib/pageState.ts').pageStateStore()
  const stateKey = 'pc:1:'
  const saved = { ...defaultGoal(), purpose: 'GAME', games: ['오버워치 2'], budgetWon: 750000 }
  const inputs = {
    goal: saved, budgetText: '750000', planOption: 'BEST', planOverrides: { GPU: 'gpu1' },
    otherPlanOverrides: { BALANCED: { RAM: 'ram1' } }, excludedProducts: ['gpu2'], compareMore: true, gameInput: '검색 중',
  }
  const read = key => store.read(stateKey + key, null, () => true)
  for (const [key, value] of Object.entries(inputs)) store.write(stateKey + key, value, null, () => true)
  store.write('pc:2:goal', saved, defaultGoal, isUpgradeGoal)
  const parts = [part('GPU', 'GeForce GTX 1660 SUPER')]
  const original = structuredClone(parts)
  const paint = () => h.paint(UpgradePlanner, { stateKey, pcName: '리허설', parts, onBackToPc() {} })
  button(paint(), '조건 초기화').props.onClick()
  button(paint(), '취소').props.onClick()
  for (const [key, value] of Object.entries(inputs)) assert.deepEqual(read(key), value)
  button(paint(), '조건 초기화').props.onClick()
  button(paint(), '추천 조건 초기화').props.onClick()
  const reset = paint()
  assert.equal(byLabel(reset, '업그레이드 예산').props.value, String(defaultGoal().budgetWon))
  assert.match(text(reset), /사용 목적 미선택.*리허설.*GTX 1660 SUPER/)
  assert.equal(button(reset, '진단 결과 보기 →').props.disabled, true)
  for (const [key, value] of Object.entries({ goal: defaultGoal(), budgetText: String(defaultGoal().budgetWon),
    planOption: 'BALANCED', planOverrides: {}, otherPlanOverrides: {}, excludedProducts: [], compareMore: false, gameInput: '' })) {
    assert.deepEqual(read(key), value, key)
  }
  assert.deepEqual(store.read('pc:2:goal', defaultGoal, isUpgradeGoal), saved)
  assert.deepEqual(parts, original)
})

test('결과에서 조건을 수정할 때 취소와 같은 값은 보존하고 유효한 적용만 예산과 직접 선택에 반영한다', async () => {
  const { paint, store, stateKey, load, goal } = premierePlanner({ budgetWon: 900_000, ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }) })
  const { KEEP, isPlanOverrides } = load('features/planner/upgradeRecommendation.ts')
  const overrides = () => store.read(`${stateKey}planOverrides`, {}, isPlanOverrides)
  const initial = goal()
  store.write(`${stateKey}planOverrides`, { RAM: KEEP }, {}, isPlanOverrides)
  paint()
  await settle()
  const open = () => button(paint(), '조건 변경').props.onClick()
  const edit = value => byLabel(paint(), '업그레이드 예산').props.onChange({ target: { value } })
  const apply = () => button(paint(), '추천 결과 보기').props
  open()
  edit('990')
  assert.ok(apply().disabled)
  edit('1500000')
  assert.deepEqual(goal(), initial)
  button(paint(), '취소').props.onClick()
  assert.deepEqual(goal(), initial)
  open()
  assert.equal(byLabel(paint(), '업그레이드 예산').props.value, '900000')
  button(paint(), 'FHD(1080p)').props.onClick()
  button(paint(), '4K(2160p)').props.onClick()
  apply().onClick()
  assert.deepEqual(overrides(), { RAM: KEEP })
  open()
  edit('1500000')
  apply().onClick()
  assert.deepEqual(goal(), { ...initial, budgetWon: 1_500_000 })
  assert.deepEqual(overrides(), {})
  assert.equal(elements(paint()).some(node => node.type === 'dialog'), false)
})

test('선택된 추천 안을 다시 눌러도 직접 바꾼 부품을 유지하며 되돌리기에서만 초기화한다', async () => {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async (type) => catalogWithCpu(type) })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { KEEP, isPlanOverrides } = h.load('features/planner/upgradeRecommendation.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  const stateKey = 'pc:1:'
  const overrides = { CPU: KEEP }
  pageStateStore().write(`${stateKey}goal`, { ...defaultGoal(), purpose: 'OFFICE', programs: ['브라우저 탭'] }, defaultGoal, isUpgradeGoal)
  pageStateStore().write(`${stateKey}planOverrides`, overrides, {}, isPlanOverrides)
  const props = { stateKey, pcName: '내 PC', parts: [part('CPU', 'Ryzen 5 5600')], onBackToPc() {} }
  h.paint(UpgradePlanner, props)
  await new Promise(setImmediate)
  const paint = () => h.paint(UpgradePlanner, props)
  const modal = openPlanDialog(paint, '플랜 비교')
  const selected = planButton(modal, '추천')
  assert.equal(selected.props['aria-pressed'], true)
  assert.match(text(selected), /직접 수정/)
  const column = columnFor(modal, '추천')
  assert.match(text(column), /현재 구성 유지/)
  assert.doesNotMatch(text(column), /400,000원/)
  selected.props.onClick()
  const tree = paint()
  assert.deepEqual(pageStateStore().read(`${stateKey}planOverrides`, {}, isPlanOverrides), overrides)
  button(tree, '추천대로 되돌리기').props.onClick()
  assert.deepEqual(pageStateStore().read(`${stateKey}planOverrides`, {}, isPlanOverrides), {})
})

test('진단에서 먼저 시작한 상품 조회를 추천 단계와 세 가지 추천 안에서 이어 쓴다', async () => {
  let release
  const pending = new Promise((resolve) => { release = resolve })
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=3', searchCatalog: async (type) => {
    await pending
    return catalogWithCpu(type)
  } })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  const stateKey = 'pc:1:'
  pageStateStore().write(`${stateKey}goal`, { ...defaultGoal(), purpose: 'OFFICE', programs: ['브라우저 탭'] }, defaultGoal, isUpgradeGoal)
  const recommendations = h.load('features/planner/upgradeRecommendation.ts')
  const buildOptions = recommendations.buildUpgradeOptions
  let calculations = 0
  recommendations.buildUpgradeOptions = (input) => { calculations++; return buildOptions(input) }

  const props = { stateKey, pcName: '내 PC', parts: [part('CPU', 'Ryzen 5 5600')], onBackToPc() {} }
  let tree = h.paint(UpgradePlanner, props)
  assert.match(text(tree), /부품 비교 기준/)
  assert.match(text(tree), /Ryzen 5 5600/)
  assert.match(text(tree), /렌더링 점수/)
  assert.doesNotMatch(text(tree), /준비 중/)
  await Promise.resolve()
  assert.deepEqual(h.calls.map((call) => call.type), ['CPU', 'GPU'])
  button(tree, '추천 플랜 보기 →').props.onClick()
  assert.match(text(h.paint(UpgradePlanner, props)), /제품과 가격을 불러오는 중/)
  release()
  await new Promise(setImmediate)
  for (const label of ['가성비', '최고 성능', '추천']) {
    tree = choosePlan(() => h.paint(UpgradePlanner, props), label)
    assert.equal(text(byLabel(tree, '선택한 플랜')), label)
  }
  assert.equal(calculations, 1)
  assert.deepEqual(h.calls.map((call) => call.type), ['CPU', 'GPU'])
})

for (const status of ['loading', 'error']) {
  test(`추천 ${status}에서는 기존 부품을 최종 구성 검사 결과로 표시하지 않는다`, () => {
    const h = harness()
    // 호환성 결과는 추천 플랜의 최종 구성 목록 안에서만 보여 준다.
    const { UpgradeRecommendationPanel } = h.load('features/planner/UpgradeRecommendationPanel.tsx')
    const { defaultGoal } = h.load('features/planner/plannerGoal.ts')
    const tree = h.paint(UpgradeRecommendationPanel, { parts: [part('CPU', 'Ryzen 5 5600')], goal: defaultGoal(),
      state: { load: { status, message: 'x' }, plan: null, options: null, selected: [], targets: {}, retry() {} },
      option: 'BALANCED', onOptionChange() {}, overrides: {}, onOverride() {}, excludedCount: 0, onResetExcluded() {},
      onExclude() {}, onLinkParts() {} })
    assert.doesNotMatch(text(tree), /최종 구성|호환성 (호환|비호환|확인 필요)|검사 제외/)
  })
}

test('호환성 보고서는 조치를 한 번만 보여 주고 검사 원문과 범위는 닫힌 상세에 둔다', () => {
  const h = harness()
  const { CompatibilityReport } = h.load('features/builder/CompatibilityReport.tsx')
  const { buildCompatibilityGuide } = h.load('features/builder/compatibilityGuide.ts')
  const checks = [
    { code: 'CPU_BIOS', status: 'NEEDS_CHECK', message: '현재 BIOS를 확인하세요.', affectedFields: ['motherboardProductId'] },
    { code: 'RAM_SELECTION', status: 'NEEDS_CHECK', message: '실제 장착할 RAM을 지정해 주세요.', affectedFields: ['ram'] },
    { code: 'CPU_RAM_CAPACITY', status: 'NEEDS_CHECK', message: '총 RAM 용량 정보가 부족합니다.', affectedFields: ['cpuProductId', 'ram'] },
    { code: 'CPU_SOCKET', status: 'COMPATIBLE', message: '소켓이 일치합니다.', affectedFields: ['cpuProductId', 'motherboardProductId'] },
  ]
  let edits = 0
  const render = state => h.paint(CompatibilityReport, {
    guide: buildCompatibilityGuide(state, { missing: ['RAM'], unlinked: [] }), onLinkParts: () => edits++,
  })
  const report = render({ status: 'done', result: { status: 'NEEDS_CHECK', checks } })
  const details = find(report, node => node.type === 'details')
  assert.ok(!details.props.open)
  assert.equal(elements(details).filter(node => node.type === 'li').length, checks.length)
  for (const check of checks) assert.ok(text(details).includes(check.message))
  const visible = text(report.props.children.filter(node => node !== details))
  assert.match(visible, /확인 필요 1건.*현재 BIOS.*RAM.*입력/)
  assert.doesNotMatch(visible, /부족합니다|소켓이 일치|지정해 주세요|0건/)
  assert.equal(visible.match(/현재 BIOS/g).length, 1)
  button(report, '내 PC에서 부품 정보 보완하기').props.onClick()
  button(render({ status: 'idle' }), '내 PC에서 부품 정보 보완하기').props.onClick()
  assert.equal(edits, 2)
  assert.doesNotMatch(text(render({ status: 'loading' })), /현재 BIOS|검사 내역/)
})

test('케이스 장착 규격 통과와 배선 확인 필요를 분리하고 재검사 중에는 통과 문구를 지운다', () => {
  const h = harness()
  const { CompatibilityReport } = h.load('features/builder/CompatibilityReport.tsx')
  const { buildCompatibilityGuide } = h.load('features/builder/compatibilityGuide.ts')
  const good = (code, ...affectedFields) => ({ code, affectedFields, status: 'COMPATIBLE', message: code })
  const checks = [
    good('CPU_SOCKET', 'cpuProductId', 'motherboardProductId'), good('RAM_SLOT_COUNT', 'ram', 'motherboardProductId'),
    good('MOTHERBOARD_CASE_FORM', 'motherboardProductId', 'caseProductId'),
    good('PSU_CASE_FORM', 'psuProductId', 'caseProductId'), good('PSU_CASE_LENGTH', 'psuProductId', 'caseProductId'),
    { code: 'GPU_PSU_CONNECTORS', status: 'NEEDS_CHECK', message: '독립 케이블 수를 확인하세요.',
      affectedFields: ['gpuProductId', 'psuProductId'], requiredInformation: ['independentGpuPowerCables'] },
  ]
  const render = state => h.paint(CompatibilityReport, { guide: buildCompatibilityGuide(state, { missing: [], unlinked: [] }) })
  const report = render({ status: 'done', result: { status: 'NEEDS_CHECK', checks } })
  const visible = text(report.props.children.filter(node => node?.type !== 'details'))
  assert.match(visible, /비호환 없음.*파워 길이가 케이스 기준에 맞습니다.*확인 필요 1건.*독립 케이블 수/)
  assert.doesNotMatch(text(render({ status: 'loading' })), /비호환 없음|확인 필요 1건/)
})

test('교체 비용은 한 금액으로 표시하고 예산 잔액과 초과를 구분한다', () => {
  const h = harness()
  const { PlanSummary } = h.load('features/planner/PlanSummary.tsx')
  const { summarizeReplacementCompatibility } = h.load('features/planner/planCompatibility.ts')
  const props = {
    label: '기본안', costLabel: '교체 비용', budgetWon: 1200000, totalKrw: 1188860,
    products: [{ priceKrw: 668860 }, { priceKrw: 120000 }, { priceKrw: 400000 }],
    performance: { tone: 'good', title: '사양 기준 충족', detail: '제원 충족' },
    compat: summarizeReplacementCompatibility([], [], { status: 'idle' }),
  }
  const tree = h.paint(PlanSummary, props)
  assert.match(text(tree), /₩1,188,860.*예산 잔액 ₩11,140/)
  assert.doesNotMatch(text(tree), /재확인|현재가|지난 판매가|추정가/)
  assert.match(text(h.paint(PlanSummary, { ...props, budgetWon: 1_000_000 })), /예산 ₩188,860 초과/)
})

test('성능이 충분해도 비호환인 구성은 한 열에 묶고 같은 부품을 쓰는 모든 플랜에 경고를 공유한다', async () => {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async (type) => catalogWithCpu(type) })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  pageStateStore().write('pc:1:goal', { ...defaultGoal(), purpose: 'CREATION', programs: ['Blender'] }, defaultGoal, isUpgradeGoal)
  const parts = [part('CPU', 'Ryzen 5 1600', { cores: 6 }), part('MOTHERBOARD', 'MSI B350'),
    part('RAM', 'DDR4', { capacityBytes: 16 * GIB }, 2), part('GPU', 'GeForce RTX 4070', { vramBytes: 12 * GIB })]
  const compatibility = h.load('features/builder/useCompatibility.ts')
  compatibility.useCompatibility = () => ({ status: 'done', result: { status: 'INCOMPATIBLE', checks: [
    { code: 'CPU_BIOS', status: 'INCOMPATIBLE', message: '현재 보드에서 지원하지 않는 CPU입니다.', affectedFields: ['cpuProductId'] },
  ] } })
  const paint = () => h.paint(UpgradePlanner, { stateKey: 'pc:1:', pcName: '작업용 PC', parts, onBackToPc() {} })
  paint()
  await settle()
  const tree = paint()
  const summary = find(tree, (item) => item.props?.['aria-label'] === '선택한 플랜 요약')
  assert.match(text(summary), /부품 변경 후 재평가 필요.*비호환 1건/)
  assert.match(text(summary), /지원하지 않는 CPU/)
  assert.doesNotMatch(text(summary), /목표 충족 예상/)
  const modal = openPlanDialog(paint, '플랜 비교')
  assert.equal(comparisonColumns(modal).length, 1)
  for (const label of ['가성비', '추천', '최고 성능']) {
    assert.match(text(columnFor(modal, label)), /판정 보류.*비호환 · 부품 변경 필요.*지원하지 않는 CPU/)
  }
  compatibility.useCompatibility = () => ({ status: 'loading' })
  const changed = paint()
  assert.doesNotMatch(text(changed), /비호환 · 부품 변경 필요/)
  assert.match(text(changed), /검사 중/)
})

test('메인보드 대안은 열 때만 조회하고 호환성 재시도·다른 조합 비교 후 기존 PC와 추천을 보존한다', async () => {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async (type) => {
    const item = catalogWithCpu('CPU').items[0]
    const product = (id, modelName, amountKrw) => ({ ...item, id, type, manufacturer: '', modelName,
      currentPrice: { ...item.currentPrice, amountKrw } })
    const items = type === 'CPU' ? [product('intel', 'Core i5-14600KF', 348680)]
      : type === 'MOTHERBOARD' ? [product('asus', 'ASUS PRIME H610M-K D4', 77400), product('msi', 'MSI PRO B760M-P DDR4', 125090)] : []
    const board = { socketCode: 'LGA1700', memoryType: 'DDR4', memoryFormFactor: 'DIMM', maxMemoryBytes: 128 * GIB }
    return { ...catalogWithCpu(''), items, totalElements: items.length, totalPages: Number(items.length > 0),
      specifications: { intel: { socketCode: 'LGA1700', coreCount: 14, hasIntegratedGraphics: false },
        asus: { ...board, memorySlotCount: 2 }, msi: { ...board, memorySlotCount: 4 } } }
  } })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  const checks = []
  h.load('features/builder/compatibility.ts').checkCompatibility = async (request) => {
    checks.push(request.motherboardProductId)
    if (checks.length === 1) throw new Error('일시적인 검사 오류')
    const affectedFields = ['cpuProductId', 'motherboardProductId']
    return { status: 'NEEDS_CHECK', checks: [
      { code: 'CPU_SOCKET', status: 'COMPATIBLE', message: '소켓 일치', affectedFields },
      { code: 'CPU_BIOS', status: 'NEEDS_CHECK', message: 'BIOS 버전 확인 필요', affectedFields },
    ] }
  }
  const stateKey = 'pc:1:'
  pageStateStore().write(`${stateKey}goal`, { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'] }, defaultGoal, isUpgradeGoal)
  const parts = [part('CPU', 'Core i5-10400F', { cores: 6 }), part('MOTHERBOARD', 'ASUS PRIME B460M-A'),
    part('RAM', 'DDR4', { capacityBytes: 16 * GIB }, 2), part('GPU', 'GeForce RTX 4070', { vramBytes: 12 * GIB })]
  const original = structuredClone(parts)
  const paint = () => h.paint(UpgradePlanner, { stateKey, pcName: '기존 PC', parts, onBackToPc() {} })
  const refresh = async () => { paint(); await settle(); return paint() }
  let tree = await refresh()
  const initial = text(tree)
  assert.deepEqual(h.calls.map(({ type }) => type), ['CPU'])
  button(tree, '메인보드 교체 대안 보기').props.onClick()
  await refresh()
  tree = await refresh()
  assert.match(text(tree), /현재 구성 · Core i5-10400F · ASUS PRIME B460M-A/)
  assert.match(text(tree), /일시적인 검사 오류/)
  button(tree, '호환성 다시 검사').props.onClick()
  tree = await refresh()
  assert.match(text(tree), /₩426,080/)
  assert.match(text(tree), /예산 잔액 ₩373,920/)
  assert.match(text(tree), /기존 메모리 재사용 예상/)
  const platform = text(find(tree, (node) => node.props?.['aria-label'] === '메인보드 교체 대안 요약'))
  assert.match(platform, /확인 필요 1건.*BIOS 버전 확인 필요/)
  assert.match(platform, /목표 충족 예상/)
  button(tree, '다음 조합 검사').props.onClick()
  tree = await refresh()
  assert.match(text(tree), /₩473,770/)
  button(tree, '이전 조합').props.onClick()
  tree = await refresh()
  assert.match(text(tree), /₩426,080/)
  button(tree, '다음 조합').props.onClick()
  tree = await refresh()
  assert.match(text(tree), /₩473,770/)
  assert.deepEqual(checks, ['asus', 'asus', 'msi'])
  assert.deepEqual(h.calls.map(({ type }) => type).sort(), ['CPU', 'MOTHERBOARD', 'RAM'])
  button(tree, '대안 접기').props.onClick()
  assert.equal(text(paint()), initial)
  assert.deepEqual(parts, original)
})

function premierePlanner({ ram, budgetWon = 920_000, videoResolution = '4K', noPrice = false,
  saleAmount = () => 939_000, referenceAmount = 919_000, onBackToPc = () => {} }) {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async (type) => {
    if (type !== 'RAM') return catalogWithCpu(type)
    const sample = catalogWithCpu('CPU').items[0]
    const sale = { ...sample, type, manufacturer: '판매처', modelName: 'DDR5 32GB', id: 'sale',
      currentPrice: noPrice ? null : { ...sample.currentPrice, amountKrw: saleAmount() } }
    const reference = { ...sale, id: 'ref', manufacturer: '참고', currentPrice: null,
      referenceEstimate: noPrice ? null : { amountKrw: referenceAmount, moduleCount: 2 } }
    const spec = { moduleCount: 2, moduleCapacityBytes: 16 * GIB, memoryType: 'DDR5' }
    return { items: [sale, reference], page: 0, size: 100, totalElements: 2, totalPages: 1, attributions: [],
      specifications: { sale: spec, ref: spec } }
  } })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  const stateKey = 'pc:1:'
  pageStateStore().write(`${stateKey}goal`, { ...defaultGoal(), purpose: 'CREATION', programs: ['Premiere Pro'],
    videoResolution, budgetWon }, defaultGoal, isUpgradeGoal)
  const props = { stateKey, pcName: '편집 PC', parts: [part('CPU', 'Ryzen 5 7600'),
    part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GIB }), ram], onBackToPc }
  return { paint: () => h.paint(UpgradePlanner, props), calls: h.calls, store: pageStateStore(), stateKey, load: h.load,
    goal: () => pageStateStore().read(`${stateKey}goal`, defaultGoal, isUpgradeGoal) }
}

test('선택한 작업 기준을 충족하면 상품 조회 없이 구성 유지를 안내하고 추가 비교만 별도 요청한다', async () => {
  const { paint, calls } = premierePlanner({ videoResolution: 'FHD', ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }) })
  const tree = paint()
  await settle()
  assert.equal(calls.length, 0)
  assert.match(text(tree), /현재 PC 유지/)
  assert.match(text(tree), /Premiere Pro · RAM·VRAM 기준 충족/)
  assert.match(text(tree), /RAM 16GB · VRAM 4GB/)
  assert.doesNotMatch(text(tree), /확인 필요: CPU|상품 정보가 부족|제품과 가격을 불러오는 중/)
  button(tree, '추가 성능 향상 비교').props.onClick()
  paint()
  paint()
  await settle()
  assert.deepEqual(calls.map((call) => call.type), ['CPU', 'GPU'])
  button(paint(), '현재 구성 유지').props.onClick()
  assert.match(text(paint()), /현재 PC 유지/)
})

test('RAM 규격 불명·규격 불일치·가격 누락을 각각 다른 사유로 표시한다', async () => {
  for (const [name, noPrice, expected] of [['미상', false, /내 PC의 DDR 규격 확인 필요/],
    ['DDR4', false, /규격 불일치 2개/], ['DDR5', true, /가격 미확인 2개/]]) {
    const { paint, calls } = premierePlanner({ ram: part('RAM', name, { capacityBytes: 16 * GIB }), noPrice })
    paint()
    await settle()
    const tree = paint()
    assert.deepEqual(calls.map((call) => call.type), ['RAM'])
    assert.match(text(tree), expected)
    assert.doesNotMatch(text(tree), /예산 부족|최종 구성|₩0/)
  }
})

function clickRecovery(tree, label) {
  const matches = elements(tree).filter((node) => node.type === 'button' && text(node) === label)
  assert.equal(matches.length, 1, label)
  const { disabled, 'aria-disabled': ariaDisabled, onClick } = matches[0].props
  assert.ok(!disabled && String(ariaDisabled) !== 'true', label)
  onClick()
}

test('추천 복구로 예산을 올리면 추천 플랜과 입력값이 함께 바뀌고 상품 재조회 없이 이전 조건으로 복원된다', async () => {
  const { paint, calls, store, stateKey, load, goal } = premierePlanner({ budgetWon: 900_000, ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }) })
  const { isPlanOption } = load('features/planner/upgradeRecommendation.ts')
  const { isString } = load('lib/pageState.ts')
  const budget = () => store.read(`${stateKey}budgetText`, '', isString)
  const option = () => store.read(`${stateKey}planOption`, null, isPlanOption)
  const selected = tree => text(byLabel(tree, '선택한 플랜'))
  const initialGoal = goal()
  store.write(`${stateKey}planOption`, 'VALUE', 'BALANCED', isPlanOption)
  store.write(`${stateKey}budgetText`, '900000', '', isString)
  paint()
  await settle()
  const initial = paint()
  assert.match(selected(initial), /^가성비/)
  assert.match(text(initial), /편집 FHD\(1080p\) 적용/)
  clickRecovery(initial, '919,000원으로 다시 추천')
  const changed = paint()
  assert.match(selected(changed), /^추천/)
  assert.equal(option(), 'BALANCED')
  assert.equal(budget(), '919000')
  assert.deepEqual(goal(), { ...initialGoal, budgetWon: 919_000 })
  const summary = text(find(changed, (item) => item.props?.['aria-label'] === '선택한 플랜 요약'))
  assert.match(summary, /919,000원/)
  assert.match(text(byLabel(changed, '예상 성능')), /현재16GB교체 후32GB/)
  clickRecovery(changed, '이전 조건으로 복원')
  const restored = paint()
  assert.match(selected(restored), /^가성비/)
  assert.match(text(restored), /19,000원 부족/)
  assert.equal(option(), 'VALUE')
  assert.equal(budget(), '900000')
  assert.deepEqual(goal(), initialGoal)
  await settle()
  assert.deepEqual(calls.map((call) => call.type), ['RAM'])
})

test('4K 편집에서 일부 부품만 바꿀 수 있으면 성능표 앞에서 무교체와 증액을 비교하고 두 안을 각각 적용한다', async () => {
  const sample = catalogWithCpu('CPU').items[0]
  const kit = { ...sample, type: 'RAM', id: 'kit', manufacturer: 'G.SKILL', modelName: 'Ripjaws V DDR4-3200 32GB (2x16GB)',
    currentPrice: { ...sample.currentPrice, amountKrw: 356_000 } }
  const card = { ...sample, type: 'GPU', id: 'a580', manufacturer: 'ASRock', modelName: 'Intel Arc A580 Challenger 8GB OC',
    currentPrice: { ...sample.currentPrice, amountKrw: 407_000 } }
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async type => {
    const items = [kit, card].filter(item => item.type === type)
    return { items, page: 0, size: 100, totalElements: items.length, totalPages: 1, attributions: [],
      specifications: { kit: { moduleCount: 2, moduleCapacityBytes: 16 * GIB, memoryType: 'DDR4' },
        a580: { vramBytes: 8 * GIB } } }
  } })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const store = h.load('lib/pageState.ts').pageStateStore()
  const original = { ...defaultGoal(), purpose: 'CREATION', programs: ['Premiere Pro'], videoResolution: '4K', budgetWon: 750_000 }
  store.write('pc:1:goal', original, defaultGoal, isUpgradeGoal)
  const goal = () => store.read('pc:1:goal', defaultGoal, isUpgradeGoal)
  const parts = [part('CPU', 'Core i7-12700F', { cores: 12 }), part('GPU', 'GeForce GTX 1660 SUPER', { vramBytes: 6 * GIB }),
    part('RAM', 'DDR4', { capacityBytes: 8 * GIB }, 2)]
  const paint = () => h.paint(UpgradePlanner, { stateKey: 'pc:1:', pcName: '편집 PC', parts, onBackToPc() {} })
  paint()
  await settle()
  const initial = paint()
  const summary = byLabel(initial, '선택한 플랜 요약')
  const pair = byLabel(summary, '목표 조정과 예산 추가 비교')
  const order = elements(summary)
  assert.ok(order.indexOf(pair) < order.indexOf(byLabel(summary, '예상 성능')))
  assert.match(text(byLabel(summary, '예상 성능')), /메모리만 교체 · 예상.*목표 미달/)
  assert.match(text(pair), /현재 PC 유지.*교체비 0원.*편집 4K\(2160p\) 유지.*예산 13,000원 추가/)
  assert.match(text(pair), /A580.*407,000원/)
  assert.match(text(pair), /Ripjaws.*356,000원/)
  assert.deepEqual(goal(), original)
  clickRecovery(initial, '763,000원으로 다시 추천')
  const changed = paint()
  assert.deepEqual(goal(), { ...original, budgetWon: 763_000 })
  assert.match(text(changed), /750,000원 → 763,000원/)
  assert.match(text(byLabel(changed, '선택한 플랜 교체 내역')), /A580/)
  assert.doesNotMatch(text(changed), /편집 FHD\(1080p\) 적용/)
  clickRecovery(changed, '이전 조건으로 복원')
  const restored = paint()
  assert.deepEqual(goal(), original)
  assert.match(text(byLabel(restored, '선택한 플랜 요약')), /예산 잔액 394,000원/)
  clickRecovery(restored, '편집 FHD(1080p) 적용')
  assert.match(text(paint()), /현재 PC 유지/)
  assert.deepEqual(goal(), { ...original, videoResolution: 'FHD' })
})

test('추천 복구로 편집 목표를 FHD로 낮추면 현재 구성을 유지하고 4K로 복원하면 다시 조회한 가격을 쓴다', async () => {
  let price = 5_010_000
  const { paint, calls, goal } = premierePlanner({
    ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }), budgetWon: 200_000, saleAmount: () => price, referenceAmount: 5_020_000,
  })
  const original = goal()
  paint()
  await settle()
  const initial = paint()
  assert.doesNotMatch(text(initial), /으로 다시 추천/)
  clickRecovery(initial, '편집 FHD(1080p) 적용')
  const maintained = paint()
  assert.deepEqual(goal(), { ...original, videoResolution: 'FHD' })
  assert.match(text(maintained), /현재 PC 유지/)
  await settle()
  assert.deepEqual(calls.map((call) => call.type), ['RAM'])
  price = 180_000
  clickRecovery(maintained, '이전 조건으로 복원')
  paint()
  paint()
  await settle()
  const restored = paint()
  assert.deepEqual(goal(), original)
  assert.deepEqual(calls.map((call) => call.type), ['RAM', 'RAM'])
  const summary = text(find(restored, (item) => item.props?.['aria-label'] === '선택한 플랜 요약'))
  assert.match(summary, /180,000원/)
  assert.match(text(byLabel(restored, '예상 성능')), /현재16GB교체 후32GB/)
  assert.doesNotMatch(text(restored), /이전 조건으로 복원|편집 FHD\(1080p\) 적용/)
})

test('추천 복구에서 가격 누락은 재조회하고 DDR 정보 누락은 내 PC 확인으로 연결한다', async () => {
  for (const noPrice of [true, false]) {
    let visits = 0
    const { paint, calls } = premierePlanner({ ram: part('RAM', noPrice ? 'DDR5' : '미상', { capacityBytes: 16 * GIB }),
      noPrice, onBackToPc: () => { visits++ } })
    paint()
    await settle()
    const tree = paint()
    assert.doesNotMatch(text(tree), /으로 다시 추천|편집 FHD\(1080p\) 적용|참고 추정가까지 비교/)
    const unwanted = noPrice ? '내 PC 정보 확인' : '다시 조회'
    assert.equal(elements(tree).some((node) => node.type === 'button' && text(node) === unwanted), false)
    clickRecovery(tree, noPrice ? '다시 조회' : '내 PC 정보 확인')
    paint()
    await settle()
    assert.equal(visits, noPrice ? 0 : 1)
    assert.deepEqual(calls.map((call) => call.type), noPrice ? ['RAM', 'RAM'] : ['RAM'])
  }
})

for (const selection of ['KEEP', 'removed-product']) {
  test(`추천 복구에서 교체 후보가 없어도 직접 선택(${selection})을 해제할 수 있다`, async () => {
    const { paint, calls, store, stateKey, load } = premierePlanner({ ram: part('RAM', '미상', { capacityBytes: 16 * GIB }) })
    const { isPlanOverrides } = load('features/planner/upgradeRecommendation.ts')
    const { isBoolean } = load('lib/pageState.ts')
    const key = `${stateKey}planOverrides`
    store.write(key, { RAM: selection }, {}, isPlanOverrides)
    store.write(`${stateKey}includeEstimates`, true, false, isBoolean)
    paint()
    await settle()
    const initial = paint()
    assert.doesNotMatch(text(initial), /관측가 우선|추정가까지 비교/)
    clickRecovery(initial, '추천대로 되돌리기')
    const restored = paint()
    assert.deepEqual(store.read(key, {}, isPlanOverrides), {})
    assert.doesNotMatch(text(restored), /추천대로 되돌리기/)
    assert.match(text(restored), /내 PC 정보 확인/)
    assert.deepEqual(calls.map((call) => call.type), ['RAM'])
  })
}

test('판매가만 비교하던 이전 설정도 무시하고 첫 조회에서 예산 내 RAM 키트를 찾는다', async () => {
  const { paint, calls, store, stateKey, load } = premierePlanner({ ram: part('RAM', '미상', { capacityBytes: 16 * GIB, smbiosMemoryType: 34 }) })
  const { isBoolean } = load('lib/pageState.ts')
  store.write(`${stateKey}includeEstimates`, false, true, isBoolean)
  paint()
  await settle()
  const tree = paint()
  const summary = text(find(tree, (item) => item.props?.['aria-label'] === '선택한 플랜 요약'))
  assert.match(summary, /919,000원/)
  assert.match(summary, /예산 잔액 1,000원/)
  assert.match(text(byLabel(tree, '예상 성능')), /현재16GB교체 후32GB/)
  assert.doesNotMatch(text(tree), /19,000원 부족|참고 추정가|관측가 우선|추정가 보류|지난 판매가/)
  assert.deepEqual(calls.map((call) => call.type), ['RAM'])
})

test('사양이 미확인인 추천 화면은 부족 부품이 없어도 목표 충족을 확정하지 않는다', () => {
  const h = harness()
  const { UpgradeRecommendationPanel } = h.load('features/planner/UpgradeRecommendationPanel.tsx')
  const { defaultGoal } = h.load('features/planner/plannerGoal.ts')
  const { planTargets, buildUpgradeOptions } = h.load('features/planner/upgradeRecommendation.ts')
  const parts = [part('CPU', 'Unknown processor'), part('GPU', 'Unknown graphics'),
    part('RAM', 'DDR4 32GB', { capacityBytes: 32 * GIB })]
  const goal = { ...defaultGoal(), purpose: 'GAME', games: ['발로란트'] }
  const targets = planTargets(parts, goal)
  assert.equal(targets.CPU.needed, null)
  assert.equal(targets.GPU.needed, null)
  assert.equal(targets.RAM.needed, false)
  const options = buildUpgradeOptions({ parts, productsByKind: {}, kinds: ['CPU', 'GPU'], targets,
    budgetWon: goal.budgetWon, cpuMetric: 'GAME' })
  const tree = h.paint(UpgradeRecommendationPanel, { parts, goal,
    state: { load: { status: 'ready', products: {} }, plan: options.plans.BALANCED, options,
      selected: ['CPU', 'GPU'], targets, retry() {} },
    option: 'BALANCED', onOptionChange() {}, overrides: {}, onOverride() {}, excludedCount: 0,
    onResetExcluded() {}, onExclude() {}, onLinkParts() {} })
  assert.match(text(tree), /확인 필요: CPU, 그래픽카드/)
  assert.match(text(tree), /목표 충족 확인 필요/)
  assert.doesNotMatch(text(tree), /지금 구성으로 목표를 충족합니다|지금 구성으로 충분|바꿀 필요 없음/)
})

test('조건 화면을 다녀온 뒤 새 가격을 받기 전에는 이전 플랜을 최종 검사에 쓰지 않는다', async () => {
  let pending = false
  const finishes = []
  const h = harness({ searchCatalog: async () => {
    if (pending) await new Promise((resolve) => { finishes.push(resolve) })
    return { items: [], page: 0, size: 100, totalElements: 0, totalPages: 0, attributions: [] }
  } })
  const { useUpgradePlan } = h.load('features/planner/useUpgradePlan.ts')
  const { defaultGoal } = h.load('features/planner/plannerGoal.ts')
  let enabled = true, state
  function Probe() {
    state = useUpgradePlan({ parts: [], goal: defaultGoal(), option: 'VALUE', overrides: {}, excludedIds: [], enabled })
    return null
  }
  h.paint(Probe)
  await new Promise(setImmediate)
  h.paint(Probe)
  assert.equal(state.load.status, 'ready')
  enabled = false
  h.paint(Probe); h.paint(Probe)
  pending = true
  enabled = true
  h.paint(Probe); h.paint(Probe)
  assert.equal(state.load.status, 'loading')
  assert.equal(state.plan, null)
  // 완료되지 않은 가짜 조회는 실제 네트워크가 없으며 언마운트로 취소한다.
  h.paint(() => null)
  finishes.forEach((finish) => finish())
  await new Promise(setImmediate)
})

function harness({ list = async () => ({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }),
  realPlanner = false, realCatalog = false, realBuilder = false, realCompatibility = false, storageValues = new Map(), initialHash = '#/pcs/new',
  searchCatalog = async () => ({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, attributions: [] }),
  searchModels = async () => ({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }),
  getCatalog, getPc, onPlannerImport = () => {},
} = {}) {
  let active = null
  let nextOwnerId = 0
  let scanMounts = 0
  let scanUnmounts = 0
  const owners = new Map()
  const cache = new Map()
  const calls = []
  const history = [initialHash]
  let cursor = 0
  const window = { confirm: () => true, location: {
    replace(next) { history[cursor] = next },
    get hash() { return history[cursor] },
    set hash(next) {
      if (next === history[cursor]) return
      history.splice(++cursor)
      history[cursor] = next
    },
  } }
  const storage = {
    getItem: (key) => storageValues.get(key) ?? null,
    setItem: (key, value) => storageValues.set(key, value),
    removeItem: (key) => storageValues.delete(key),
  }
  const effect = (callback, deps) => {
    const i = active.index++
    const previous = active.values[i]
    if (!previous || !deps || deps.some((value, index) => value !== previous.deps[index])) {
      previous?.cleanup?.()
      active.values[i] = { deps, cleanup: callback() }
    }
  }
  const react = {
    useState(initial) {
      const i = active.index++
      if (!(i in active.values)) active.values[i] = typeof initial === 'function' ? initial() : initial
      const owner = active
      return [owner.values[i], (next) => {
        owner.values[i] = typeof next === 'function' ? next(owner.values[i]) : next
      }]
    },
    useRef(initial) {
      const i = active.index++
      if (!(i in active.values)) active.values[i] = { current: initial }
      return active.values[i]
    },
    useMemo(compute, deps) {
      const i = active.index++
      const previous = active.values[i]
      if (!previous || deps.some((value, index) => value !== previous.deps[index])) {
        active.values[i] = { value: compute(), deps }
      }
      return active.values[i].value
    },
    useCallback(callback, deps) { return react.useMemo(() => callback, deps) },
    useId: () => `id-${active.id}-${active.index++}`,
    useEffectEvent: callback => callback,
    useEffect: effect,
    useLayoutEffect: effect,
    useSyncExternalStore(_subscribe, snapshot) { active.index++; return snapshot() },
  }
  const jsx = {
    jsx: (type, props, key) => ({ type, props, key }),
    jsxs: (type, props, key) => ({ type, props, key }),
    Fragment: 'Fragment',
  }
  const stubs = {
    'authStore.ts': { useAuth: () => ({ status: 'signedIn', user: { id: 1 } }), authKey: () => 'user-1' },
    'pcApi.ts': { pcRepository: { get: getPc, async list(page, size) { calls.push({ page, size }); return list(page, size) } } },
    'catalogClient.ts': { isPriceStatus, catalogClient: { get: getCatalog, async search(type, keyword, options) {
      calls.push({ type, keyword, page: options.page })
      return searchCatalog(type, keyword, options)
    } } },
    'catalogModelClient.ts': { catalogModelClient: { async search(type, keyword, options) {
      calls.push({ type, keyword, page: options.page })
      return searchModels(type, keyword, options)
    } } },
    // 판정 이외의 화면 테스트는 검사가 끝난 플랜을 사용한다. 실제 요청 순서 검증은 realCompatibility로 실행한다.
    'useCompatibility.ts': { useCompatibility: (_drafts, enabled) => enabled && realPlanner
      ? { status: 'done', result: { status: 'COMPATIBLE', checks: [] } } : { status: 'idle' } },
    'PcBuilder.tsx': { PcBuilder: () => null },
    'PcViewerButton.tsx': { PcViewerButton: () => null },
    'CaseView.tsx': { CaseView: () => null },
    'CatalogPicker.tsx': { CatalogPicker: () => null },
    'PartStatusBadge.tsx': { PartStatusBadge: () => null, PartStatusLegend: () => null },
    'UpgradePlanner.tsx': { UpgradePlanner: ({ onBackToPc }) => jsx.jsx('section', {
      'data-planner': true, children: jsx.jsx('button', { type: 'button', onClick: onBackToPc, children: '내 PC 수정' }),
    }) },
    'usePcScan.ts': { usePcScan() {
      const [complete, setComplete] = react.useState(false)
      // 실제 훅처럼 같은 결과 객체를 유지한다. 패널은 같은 결과를 한 번만 입력란에 반영한다.
      const [scanned] = react.useState(() => ({ parts: [part('CPU', '수집한 CPU')], warnings: [] }))
      react.useEffect(() => { scanMounts++; return () => { scanUnmounts++ } }, [])
      return {
        status: complete ? 'COMPLETED' : 'IDLE', error: null,
        result: complete ? scanned : null,
        prepare: () => setComplete(true), reset: () => setComplete(false),
      }
    } },
  }
  if (realPlanner) delete stubs['UpgradePlanner.tsx']
  if (realCompatibility) delete stubs['useCompatibility.ts']
  if (realBuilder) {
    delete stubs['PcBuilder.tsx']
    delete stubs['PartStatusBadge.tsx']
  }
  if (realCatalog) delete stubs['CatalogPicker.tsx']
  function resolve(filename) {
    if (path.extname(filename)) return filename
    return `${filename}.ts`
  }
  function load(relative) {
    const filename = resolve(path.resolve(sourceRoot, relative))
    const stub = stubs[path.basename(filename)]
    if (stub) return stub
    if (cache.has(filename)) return cache.get(filename).exports
    const module = { exports: {} }
    cache.set(filename, module)
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText
    const require = (specifier) => {
      if (specifier === 'react') return react
      if (specifier === 'react/jsx-runtime') return jsx
      if (specifier.endsWith('.css')) return {}
      if (path.basename(specifier) === 'UpgradePlanner.tsx') onPlannerImport()
      return load(path.resolve(path.dirname(filename), specifier))
    }
    new Function('require', 'exports', 'module', 'globalThis', 'window', 'document', code)(
      require, module.exports, module, { sessionStorage: storage },
      window, { cookie: '' },
    )
    return module.exports
  }
  function paint(component, props = {}) {
    const visited = new Set()
    function expand(node, location) {
      if (node == null || typeof node !== 'object') return node
      if (Array.isArray(node)) return node.map((child, index) => expand(child, `${location}/${child?.key ?? index}`))
      if (typeof node.type === 'function') {
        if (node.key !== undefined && node.key !== null) location += `/key-${node.key}`
        let owner = owners.get(location)
        if (owner && owner.type !== node.type) {
          owner.values.forEach((value) => value?.cleanup?.())
          owners.delete(location)
          owner = null
        }
        owner ??= { type: node.type, values: [], index: 0, id: nextOwnerId++ }
        owner.index = 0
        owners.set(location, owner)
        visited.add(location)
        active = owner
        const rendered = node.type(node.props)
        active = null
        return expand(rendered, `${location}/render`)
      }
      return { ...node, props: { ...node.props, children: expand(node.props?.children, `${location}/children`) } }
    }
    const tree = expand(jsx.jsx(component, props), 'root')
    for (const [location, owner] of owners) {
      if (!visited.has(location)) {
        owner.values.forEach((value) => value?.cleanup?.())
        owners.delete(location)
      }
    }
    return tree
  }
  return { load, paint, calls, storageValues, window,
    back: () => { if (cursor > 0) cursor-- }, forward: () => { if (cursor + 1 < history.length) cursor++ },
    scanCounts: () => ({ mounts: scanMounts, unmounts: scanUnmounts }) }
}

function elements(node) {
  if (node == null) return []
  if (Array.isArray(node)) return node.flatMap(elements)
  return typeof node === 'object' ? [node, ...elements(node.props?.children)] : []
}
function text(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (Array.isArray(node)) return node.map(text).join('')
  return typeof node === 'object' ? text(node.props?.children) : String(node)
}
function find(tree, predicate) {
  const found = elements(tree).find(predicate)
  assert.ok(found, 'expected rendered element')
  return found
}
const button = (tree, label) => find(tree, (node) => node.type === 'button' && text(node) === label)
const settle = () => new Promise((done) => setImmediate(done))
const byLabel = (tree, label) => find(tree, node => node.props?.['aria-label'] === label)
const planButton = (tree, label) => byLabel(tree, `${label} 플랜 선택`)

function openPlanDialog(paint, title) {
  const tree = paint()
  assert.equal(elements(tree).some(node => node.type === 'dialog'), false)
  button(tree, title).props.onClick()
  const dialog = find(paint(), node => node.type === 'dialog')
  assert.equal(text(find(dialog, node => node.props?.id === dialog.props['aria-labelledby'])), title)
  return dialog
}

function finishAdjustment(paint) {
  button(find(paint(), node => node.type === 'dialog'), '결과 보기').props.onClick()
  const result = paint()
  assert.equal(elements(result).some(node => node.type === 'dialog'), false)
  return result
}

function choosePlan(paint, label) {
  planButton(openPlanDialog(paint, '플랜 비교'), label).props.onClick()
  const result = paint()
  assert.equal(elements(result).some(node => node.type === 'dialog'), false)
  assert.ok(text(byLabel(result, '선택한 플랜')).startsWith(label))
  return result
}

// 같은 부품을 선택한 플랜은 한 열의 비용·성능·호환성 정보를 공유한다.
function comparisonColumns(tree) {
  const table = byLabel(tree, '플랜별 비용과 성능 비교')
  const rows = elements(table).filter(node => node.type === 'tr')
    .map(row => elements(row).filter(node => node.type === 'th' || node.type === 'td').slice(1))
  for (const row of rows) assert.equal(row.length, rows[0].length)
  return rows[0].map((_, index) => rows.map(row => row[index]))
}

function columnFor(tree, label) {
  const choice = planButton(tree, label)
  const column = comparisonColumns(tree).find(cells => elements(cells).includes(choice))
  assert.ok(column, label)
  return column
}

test('로그인한 사용자의 빈 구성은 입력 전 상태와 가격 표시를 생략하고 첫 입력부터 진단을 허용한다', () => {
  const h = harness({ realBuilder: true, initialHash: '#/pcs/new' })
  const { PcNewPage } = h.load('features/pc/pages/PcFormPages.tsx')
  const empty = h.paint(PcNewPage)
  assert.doesNotMatch(text(empty), /로그인 없이|입력한 부품 0종|미입력|카탈로그 연결|구성 합계|비교용 가격|가격 새로고침/)
  assert.equal(button(empty, '예산·목적 선택 →').props.disabled, true)
  const cpu = find(empty, node => node.type === 'label' && text(node) === 'CPU')
  find(empty, node => node.type === 'input' && node.props.id === cpu.props.htmlFor).props.onChange({ target: { value: 'i5-12400' } })
  const filled = h.paint(PcNewPage)
  const legend = find(filled, node => node.type === 'details' && text(node).includes('입력한 부품 1종'))
  assert.match(text(legend), /카탈로그 연결/)
  assert.match(text(filled), /직접 입력 · 미연결/)
  assert.equal(button(filled, '예산·목적 선택 →').props.disabled, false)
})

test('부품 배치도는 RAM 일부만 보일 때 수량을 안내하고 포트 정보의 한계를 안내에 모은다', () => {
  const h = harness({ realBuilder: true })
  const { PcBuilder } = h.load('features/builder/PcBuilder.tsx')
  const { createManualDraft, renameDraft } = h.load('features/pc/partDraft.ts')
  const ram = renameDraft(createManualDraft('RAM'), 'DDR4')
  const paint = quantity => h.paint(PcBuilder, { drafts: [{ ...ram, quantity }], compatibility: { status: 'idle' }, target: null })
  const pair = paint(2)
  assert.doesNotMatch(text(pair), /RAM 2개 중/)
  const guide = find(pair, node => node.type === 'details' && text(node).includes('ATX'))
  assert.match(text(guide), /USB 포트·허브·팬 헤더/)
  assert.match(text(paint(4)), /RAM 4개 중 첫 2개만 표시/)
})

test('구성 요약은 조회 중과 가격 누락을 구분하고 새로고침 후 부분 합계를 전체 합계로 바꾼다', async () => {
  const cpu = catalogWithCpu('CPU').items[0]
  const gpu = { ...cpu, type: 'GPU', id: 'gpu', modelName: 'Arc B580', currentPrice: null, priceStatus: null }
  const h = harness({ realBuilder: true, getCatalog: async id => ({
    product: id === cpu.id ? cpu : { ...gpu }, specification: {}, attributions: [], sources: [],
  }) })
  const { PcBuilder } = h.load('features/builder/PcBuilder.tsx')
  const { createManualDraft, linkCatalog } = h.load('features/pc/partDraft.ts')
  const drafts = [cpu, gpu].map(product => linkCatalog(createManualDraft(product.type), product))
  const paint = () => h.paint(PcBuilder, { drafts, compatibility: { status: 'idle' }, target: null })
  const summary = tree => text(find(tree, node => node.props?.['aria-label'] === '구성 요약'))
  const pending = summary(paint())
  assert.match(pending, /조회 중 2개/)
  assert.doesNotMatch(pending, /가격 미확인 2개/)
  await settle()
  const partial = paint()
  assert.match(summary(partial), /부분 합계.*400,000원.*2개 항목 중 1개 반영 · 가격 미확인 1개/)
  gpu.referenceEstimate = { amountKrw: 454_000 }
  button(partial, '가격 새로고침').props.onClick()
  await settle()
  const complete = summary(paint())
  assert.match(complete, /구성 합계.*854,000원.*2개 항목 중 2개 반영/)
  assert.doesNotMatch(complete, /부분 합계|미확인 1개|현재가|추정가|참고가/)
})

function part(type, displayName, specs = {}, quantity = 1) {
  return { type, displayName, rawName: null, specs, quantity, source: 'MANUAL', catalogProductId: null, matchStatus: 'UNMATCHED' }
}
const savedPc = { id: 1, name: '남아 있는 PC', createdAt: '2026-10-13', updatedAt: '2026-10-13' }

test('같은 PC라도 관리 목록은 상세로, 플랜은 예산 선택으로 이동한다', async () => {
  for (const mode of ['manage', 'upgrade']) {
    const h = harness({ list: async () => ({ items: [savedPc], page: 0, size: 20, totalElements: 1, totalPages: 1 }) })
    const { PcDirectory } = h.load('features/pc/components/PcDirectory.tsx')
    h.paint(PcDirectory, { mode })
    await settle()
    const tree = h.paint(PcDirectory, { mode })
    const row = find(tree, node => node.type === 'a' && text(node).includes(savedPc.name))
    assert.equal(row.props.href, mode === 'upgrade' ? '#/upgrade/pcs/1' : '#/pcs/1')
    assert.equal(text(row).includes('등록일'), mode === 'manage')
    assert.equal(text(row).includes('예산·목적 선택'), mode === 'upgrade')
  }
})

for (const remainingPages of [0, 1]) {
  test(`저장 PC 목록이 ${remainingPages}페이지로 줄어도 빈 다음 페이지에서 이전으로 돌아간다`, async () => {
    const h = harness({ list: async (page) => page === 0
      ? { items: [savedPc], page, size: 20, totalElements: 21, totalPages: 2 }
      : { items: [], page, size: 20, totalElements: remainingPages, totalPages: remainingPages } })
    const { UpgradeEntryPage } = h.load('features/planner/UpgradeEntryPages.tsx')
    h.paint(UpgradeEntryPage)
    await settle()
    let tree = h.paint(UpgradeEntryPage)
    button(tree, '다음').props.onClick()
    tree = h.paint(UpgradeEntryPage)
    assert.equal(button(tree, '이전').props.disabled, false)
    await settle()
    tree = h.paint(UpgradeEntryPage)
    assert.match(text(tree), /이 페이지에 PC가 없습니다/)
    assert.equal(button(tree, '다음').props.disabled, true)
    button(tree, '이전').props.onClick()
    h.paint(UpgradeEntryPage)
    await settle()
    assert.match(text(h.paint(UpgradeEntryPage)), /남아 있는 PC/)
    assert.deepEqual(h.calls.map((call) => call.page), [0, 1, 0])
  })
}

test('다음 페이지 요청이 실패해도 이전 페이지를 다시 조회할 수 있다', async () => {
  const h = harness({ list: async (page) => {
    if (page === 1) throw new Error('연결 실패')
    return { items: [savedPc], page, size: 20, totalElements: 21, totalPages: 2 }
  } })
  const { UpgradeEntryPage } = h.load('features/planner/UpgradeEntryPages.tsx')
  h.paint(UpgradeEntryPage)
  await settle()
  button(h.paint(UpgradeEntryPage), '다음').props.onClick()
  h.paint(UpgradeEntryPage)
  await settle()
  const failed = h.paint(UpgradeEntryPage)
  assert.match(text(failed), /연결 실패/)
  assert.equal(button(failed, '다음').props.disabled, true)
  button(failed, '이전').props.onClick()
  h.paint(UpgradeEntryPage)
  await settle()
  assert.match(text(h.paint(UpgradeEntryPage)), /남아 있는 PC/)
})

test('플랜은 첫 진입에만 가져오고 실패해도 PC 초안과 검사 패널을 유지한 채 다시 시도한다', async () => {
  let imports = 0
  const h = harness({ onPlannerImport() {
    if (++imports === 1) throw new Error('network error')
  } })
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const props = { initial: { name: 'PC A', parts: [part('GPU', 'GeForce RTX 3060')] },
    submitLabel: '저장', onCancel() {}, onSubmit() { assert.fail('플랜 로딩 중 저장 금지') } }
  const paint = () => h.paint(PcForm, props)
  const form = paint()
  await settle()
  assert.equal(imports, 0)
  button(form, '업그레이드 계획 살펴보기').props.onClick()
  assert.match(text(paint()), /플랜을 불러오는 중/)
  await settle()
  const failed = paint()
  assert.match(text(find(failed, node => node.props?.role === 'alert')), /플랜을 불러오지 못했습니다/)
  const retry = button(failed, '다시 시도')
  assert.equal(retry.props.type, 'button')
  retry.props.onClick()
  assert.match(text(paint()), /플랜을 불러오는 중/)
  await settle()
  const ready = paint()
  assert.ok(elements(ready).some(node => node.props?.['data-planner']))
  assert.equal(imports, 2)
  button(ready, '내 PC 수정').props.onClick()
  const restored = paint()
  assert.ok(elements(restored).some(node => node.type === 'input' && node.props.value === 'GeForce RTX 3060'))
  button(restored, '업그레이드 계획 살펴보기').props.onClick()
  assert.ok(elements(paint()).some(node => node.props?.['data-planner']))
  await settle()
  assert.equal(imports, 2)
  assert.deepEqual(h.scanCounts(), { mounts: 1, unmounts: 0 })
})

test('저장한 PC 상세를 불러온 뒤 플랜을 요청하며 재시도할 때 PC를 다시 조회하지 않는다', async () => {
  let reads = 0, imports = 0
  const h = harness({
    async getPc(id) {
      reads++
      return { id, name: 'PC B', parts: [part('CPU', 'Ryzen 5 5600')] }
    },
    onPlannerImport() { if (++imports === 1) throw new Error('network error') },
  })
  const { UpgradeSavedPcPage } = h.load('features/planner/UpgradeEntryPages.tsx')
  const paint = () => h.paint(UpgradeSavedPcPage, { id: 1 })
  assert.match(text(paint()), /PC 구성을 불러오는 중/)
  await settle()
  assert.equal(imports, 0)
  assert.match(text(paint()), /플랜을 불러오는 중/)
  await settle()
  const error = paint()
  assert.equal(find(error, node => node.type === 'a' && text(node).includes('다른 PC 선택')).props.href, '#/upgrade')
  button(error, '다시 시도').props.onClick()
  paint()
  await settle()
  assert.ok(elements(paint()).some(node => node.props?.['data-planner']))
  assert.equal(reads, 1)
  assert.equal(imports, 2)
})

test('계획 진입은 잘못된 RAM 수량·용량을 표시하고 이름 없는 유효 구성은 허용한다', async () => {
  for (const invalid of [
    part('RAM', '8GiB RAM', { capacityBytes: 8 * GIB }, 1.5),
    part('RAM', '8GiB RAM', { capacityBytes: 8 * GIB }, 0),
    part('RAM', '8GiB RAM', { capacityBytes: 8 * GIB }, 65),
    part('RAM', '8GiB RAM', { capacityBytes: 8 * GIB }, NaN),
    part('RAM', '용량 입력 오류', { capacityBytes: 0 }),
    part('RAM', '용량 입력 오류', { capacityBytes: NaN }),
  ]) {
    const h = harness()
    const { PcForm } = h.load('features/pc/components/PcForm.tsx')
    const props = { initial: { name: '', parts: [invalid] }, submitLabel: '저장', onCancel() {}, onSubmit() { assert.fail('계획은 서버에 저장하지 않는다') } }
    button(h.paint(PcForm, props), '업그레이드 계획 살펴보기').props.onClick()
    const rejected = h.paint(PcForm, props)
    assert.equal(elements(rejected).some((node) => node.props?.['data-planner']), false)
    assert.match(text(find(rejected, (node) => node.type === 'ul' && node.props?.role === 'alert')), /수량은 1~64 사이 정수|용량은 0보다 큰 유효한 값/)
    assert.doesNotMatch(text(rejected), /PC 이름을 입력해 주세요/)
  }

  const h = harness()
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const props = { initial: { name: '', parts: [part('RAM', '8GiB RAM', { capacityBytes: 8 * GIB }, 1.5)] },
    submitLabel: '저장', onCancel() {}, onSubmit() { assert.fail('계획은 서버에 저장하지 않는다') } }
  let tree = h.paint(PcForm, props)
  button(tree, '업그레이드 계획 살펴보기').props.onClick()
  tree = h.paint(PcForm, props)
  const row = find(tree, (node) => node.type === 'div' && node.props?.className?.startsWith('part-row ') &&
    elements(node).some((child) => child.type === 'label' && text(child) === 'RAM'))
  find(row, (node) => node.type === 'input' && node.props.max === 64).props.onChange({ target: { value: '2' } })
  tree = h.paint(PcForm, props)
  button(tree, '업그레이드 계획 살펴보기').props.onClick()
  assert.match(text(h.paint(PcForm, props)), /플랜을 불러오는 중/)
  await settle()
  const accepted = h.paint(PcForm, props)
  assert.ok(elements(accepted).some((node) => node.props?.['data-planner']))
  assert.equal(elements(accepted).some((node) => node.props?.role === 'alert'), false)
})

test('계획 왕복은 자동 인식 결과와 부품 초안을 유지하고 Enter로 저장하지 않는다', async () => {
  const h = harness()
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const bridge = h.load('features/auth/draftBridge.ts')
  const initial = { name: '작성 중인 PC', parts: [part('RAM', '8GiB RAM', { capacityBytes: 8 * GIB })] }
  let saves = 0
  const props = { initial, submitLabel: '저장', onCancel() {}, onSubmit: async () => { saves++ } }
  let tree = h.paint(PcForm, props)
  button(tree, '내 PC 불러오기').props.onClick()
  tree = h.paint(PcForm, props)
  assert.match(text(tree), /수집한 CPU/)
  button(tree, '업그레이드 계획 살펴보기').props.onClick()
  tree = h.paint(PcForm, props)
  await tree.props.onSubmit({ preventDefault() {} })
  assert.equal(saves, 0)
  const hidden = find(tree, (node) => node.type === 'fieldset' && node.props.hidden === true)
  assert.equal(hidden.props.inert, true)
  assert.match(text(hidden), /입력란에 반영했습니다/)
  await settle()
  tree = h.paint(PcForm, props)
  assert.ok(elements(tree).some((node) => node.props?.['data-planner']))
  button(tree, '내 PC 수정').props.onClick()
  tree = h.paint(PcForm, props)
  assert.match(text(tree), /수집한 CPU/)
  assert.match(text(tree), /입력란에 반영했습니다/)
  assert.deepEqual(h.scanCounts(), { mounts: 1, unmounts: 0 })
  assert.equal(bridge.saveActiveDraft(), true)
  // 불러온 CPU는 한 번만 자동 반영되고, 직접 입력한 RAM은 그대로 남는다.
  const saved = bridge.loadDraft().request
  assert.equal(saved.name, initial.name)
  assert.deepEqual(saved.parts.map((item) => item.displayName).sort(), ['8GiB RAM', '수집한 CPU'])
})

test('자동 인식 부품 교체를 취소하면 수집 완료만 표시하고 기존 부품을 유지한다', () => {
  const h = harness()
  let confirms = 0
  h.window.confirm = () => { confirms++; return false }
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const bridge = h.load('features/auth/draftBridge.ts')
  const original = { ...part('CPU', '기존 자동 인식 CPU'), source: 'AUTO' }
  const props = { initial: { name: 'PC A', parts: [original] }, submitLabel: '저장', onCancel() {}, onSubmit() {} }

  const tree = h.paint(PcForm, props)
  button(tree, '내 PC 불러오기').props.onClick()
  const collected = h.paint(PcForm, props)

  assert.equal(confirms, 1)
  assert.match(text(collected), /PC 사양을 읽었습니다/)
  assert.doesNotMatch(text(collected), /입력란에 반영했습니다/)
  assert.equal(bridge.saveActiveDraft(), true)
  assert.deepEqual(bridge.loadDraft().request.parts, [original])
})

test('플랜 조건은 브라우저 뒤로가기·앞으로가기·다른 화면 왕복·새로고침 후 복원된다', async () => {
  const h = harness({ realPlanner: true })
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const props = { initial: { name: 'PC A', parts: [part('GPU', 'GeForce RTX 3060')] },
    submitLabel: '저장', onCancel() {}, onSubmit() { assert.fail('복원 중 서버 저장 금지') } }
  let tree = h.paint(PcForm, props)
  button(tree, '업그레이드 계획 살펴보기').props.onClick()
  assert.match(text(h.paint(PcForm, props)), /플랜을 불러오는 중/)
  await settle()
  tree = h.paint(PcForm, props)
  button(tree, '게임').props.onClick()
  tree = h.paint(PcForm, props)
  button(tree, '발로란트').props.onClick()
  tree = h.paint(PcForm, props)
  find(tree, (node) => node.props?.['aria-label'] === '업그레이드 예산').props.onChange({ target: { value: '1200000' } })
  tree = h.paint(PcForm, props)
  button(tree, '진단 결과 보기 →').props.onClick()
  assert.match(h.window.location.hash, /step=3/)
  assert.match(text(h.paint(PcForm, props)), /현재 구성 진단/)
  h.back()
  tree = h.paint(PcForm, props)
  assert.equal(button(tree, '발로란트').props['aria-pressed'], true)
  assert.equal(find(tree, (node) => node.props?.['aria-label'] === '업그레이드 예산').props.value, '1200000')
  h.forward()
  assert.match(text(h.paint(PcForm, props)), /현재 구성 진단/)
  h.paint(() => null)
  assert.match(text(h.paint(PcForm, props)), /현재 구성 진단/)

  const reloaded = harness({ realPlanner: true, storageValues: h.storageValues, initialHash: h.window.location.hash })
  const ReloadedForm = reloaded.load('features/pc/components/PcForm.tsx').PcForm
  const empty = { ...props, initial: { name: '', parts: [] } }
  assert.match(text(reloaded.paint(ReloadedForm, empty)), /플랜을 불러오는 중/)
  await settle()
  assert.match(text(reloaded.paint(ReloadedForm, empty)), /현재 구성 진단/)
  reloaded.window.location.hash = '#/pcs/new?step=2'
  tree = reloaded.paint(ReloadedForm, empty)
  assert.equal(button(tree, '발로란트').props['aria-pressed'], true)
  assert.equal(find(tree, (node) => node.props?.['aria-label'] === '업그레이드 예산').props.value, '1200000')
  reloaded.window.location.hash = '#/pcs/new'
  tree = reloaded.paint(ReloadedForm, empty)
  assert.equal(find(tree, (node) => node.props?.placeholder === '예: 집 데스크톱').props.value, 'PC A')
  assert.ok(elements(tree).some((node) => node.type === 'input' && node.props.value === 'GeForce RTX 3060'))
})

test('예전 진단 주소로 앞으로 가도 복원한 부품 수량이 잘못되었으면 폼에서 보완한다', () => {
  const h = harness({ realPlanner: true, initialHash: '#/pcs/new?step=3' })
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const tree = h.paint(PcForm, { initial: { name: 'PC', parts: [part('RAM', 'RAM', {}, NaN)] },
    submitLabel: '저장', onCancel() {}, onSubmit() {} })
  assert.equal(elements(tree).some((node) => node.type === 'h1' && text(node) === '현재 구성 진단'), false)
  assert.match(text(find(tree, (node) => node.props?.role === 'alert')), /수량은 1~64 사이 정수/)
})

test('초안이 없는 진단 주소는 입력 화면으로 정리하고 첫 부품을 적을 때 플랜을 열지 않는다', () => {
  const h = harness({ realPlanner: true, initialHash: '#/pcs/new?step=3' })
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const props = { initial: { name: '', parts: [] }, submitLabel: '저장', onCancel() {}, onSubmit() {} }
  let tree = h.paint(PcForm, props)
  assert.equal(h.window.location.hash, '#/pcs/new')
  const cpu = find(tree, (node) => node.type === 'div' && node.props?.className?.startsWith('part-row ') &&
    elements(node).some((child) => child.type === 'label' && text(child) === 'CPU'))
  find(cpu, (node) => node.type === 'input').props.onChange({ target: { value: 'Ryzen 5 5600' } })
  tree = h.paint(PcForm, props)
  assert.equal(elements(tree).some((node) => node.type === 'h1' && text(node) === '예산과 사용 목적'), false)
  assert.equal(button(tree, '업그레이드 계획 살펴보기').props.disabled, false)
})

const searchInput = tree => find(tree, node => node.type === 'input' && node.props.type === 'search').props
const resultRow = (tree, name) => find(tree, node => node.type === 'button' &&
  node.props['aria-pressed'] !== undefined && text(node).includes(name))

test('조회 결과가 없을 때 입력한 모델 번호로만 다시 찾고 실제 제품은 별도로 확정한다', async () => {
  const card = { ...catalogWithCpu('CPU').items[0], manufacturer: 'MSI', type: 'GPU',
    modelName: 'GeForce GTX 1660 SUPER VENTUS XS OC', id: 'super' }
  const ti = { ...card, modelName: 'GeForce GTX 1660 Ti VENTUS XS 6G OC', id: 'ti' }
  const query = 'MSI GTX 1660 Super 6GB'
  const selected = []
  const h = harness({ realCatalog: true, searchCatalog: async (_type, term) => term === '1660'
    ? { ...catalogWithCpu('CPU'), items: [card, ti], totalElements: 2 }
    : catalogWithCpu('GPU'),
    getCatalog: async id => ({ product: id === 'ti' ? ti : card, sources: [], attributions: [], specification: {} }),
  })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:GPU:', type: 'GPU', initialQuery: query,
    onSelect: item => selected.push(item.id), onManual: assert.fail, onClose() {} })
  paint()
  await settle()
  const empty = paint()
  assert.match(text(empty), /일치하는 제품이 없습니다.*이름 직접 입력/)
  const input = searchInput(empty)
  assert.equal(input.value, query)
  assert.match(input.placeholder, /RTX 5060/)
  assert.match(text(find(empty, node => node.props?.id === input['aria-describedby'])), /가격과 제원.*목록으로 이동/)
  let replaced = false
  input.onFocus({ currentTarget: { select() { replaced = true } } })
  assert.ok(replaced)
  assert.deepEqual(h.calls.map(call => call.keyword), [query])
  button(empty, '‘1660’ 검색').props.onClick()
  paint()
  await settle()
  const list = paint()
  assert.deepEqual(h.calls.map(call => call.keyword), [query, '1660'])
  assert.match(text(list), /검색 결과 2개.*관련도순/)
  assert.equal(resultRow(list, card.modelName).props['aria-pressed'], true)
  resultRow(list, ti.modelName).props.onClick()
  paint()
  await settle()
  assert.deepEqual(selected, [])
  button(paint(), '이 부품 연결').props.onClick()
  assert.deepEqual(selected, ['ti'])
})

test('모델 검색이 비면 같은 검색어로 제품을 찾고 일반 탭 전환은 각각의 입력을 유지한다', async () => {
  const h = harness({ realCatalog: true })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:GPU:', type: 'GPU', initialQuery: '기존 제품',
    onSelect: assert.fail, onSelectModel: assert.fail, onClose() {} })
  button(paint(), '모델만 확인').props.onClick()
  searchInput(paint()).onChange({ target: { value: ' 1660 ' } })
  button(paint(), '검색').props.onClick()
  paint()
  await settle()
  assert.match(text(paint()), /가격은 합계에서 제외.*일치하는 모델이 없습니다/)
  assert.doesNotMatch(text(paint()), /‘1660’ 검색/)
  button(paint(), '제품 연결').props.onClick()
  assert.equal(searchInput(paint()).value, '기존 제품')
  button(paint(), '모델만 확인').props.onClick()
  paint()
  await settle()
  button(paint(), '같은 검색어로 제품 찾기').props.onClick()
  const products = paint()
  assert.equal(button(products, '제품 연결').props['aria-pressed'], true)
  assert.equal(searchInput(products).value, '1660')
  assert.deepEqual(h.calls.at(-1), { type: 'GPU', keyword: '1660', page: 0 })
})

test('검색창과 목록 사이의 방향키 이동, 페이지 이동 중 중복 요청 차단과 새 후보 초점을 유지한다', async () => {
  const delayed = Promise.withResolvers()
  const cpu = catalogWithCpu('CPU').items[0]
  const page = index => ({ page: index, size: 1, totalPages: 2, totalElements: 2, attributions: [],
    items: [{ ...cpu, id: 'sku' + index, modelName: 'CPU ' + index }] })
  const h = harness({ realCatalog: true, searchCatalog: (_type, _keyword, options) => options.page ? delayed.promise : page(0),
    getCatalog: async id => ({ product: page(Number(id.at(-1))).items[0], specification: {}, sources: [], attributions: [] }) })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:CPU:', type: 'CPU', initialQuery: 'CPU',
    onSelect: assert.fail, onClose() {} })
  paint()
  await settle()
  const first = paint()
  const focus = []
  const input = searchInput(first)
  input.ref.current = { focus() { focus.push('query') } }
  byLabel(first, '제품 후보').props.ref.current = { querySelector: () => ({ focus() { focus.push('row') }, scrollIntoView() {} }) }
  input.onKeyDown({ key: 'ArrowDown', nativeEvent: {}, preventDefault() {} })
  resultRow(first, 'CPU 0').props.onKeyDown({ key: 'ArrowUp', preventDefault() {} })
  assert.deepEqual(focus, ['row', 'query'])
  button(first, '다음').props.onClick()
  const pending = paint()
  assert.equal(resultRow(pending, 'CPU 0').props.disabled, true)
  assert.equal(byLabel(pending, '부품 검색 페이지').props['aria-busy'], true)
  button(pending, '다음').props.onClick()
  paint()
  assert.deepEqual(h.calls.map(call => call.page), [0, 1])
  delayed.resolve(page(1))
  await settle()
  const second = paint()
  assert.equal(resultRow(second, 'CPU 1').props.tabIndex, 0)
  assert.deepEqual(focus, ['row', 'query', 'row'])
  assert.equal(button(second, '다음').props.disabled, true)
  button(second, '전체 보기').props.onClick()
  assert.equal(searchInput(paint()).value, '')
  assert.equal(focus.at(-1), 'query')
})

test('저장된 검색 페이지가 사라지면 검색어를 유지하고 처음으로 한 번만 돌아간다', async () => {
  const key = 'pc:new:catalog:CPU:'
  const h = harness({ realCatalog: true, searchCatalog: async (_type, _query, { page }) =>
    ({ items: [], page, totalElements: 0, totalPages: 0, size: 20, attributions: [] }) })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const { isSearchRequest } = h.load('features/catalog/catalogSearchState.ts')
  const store = h.load('lib/pageState.ts').pageStateStore()
  store.write(key + 'request', { keyword: 'Ryzen', page: 3 }, null, isSearchRequest)
  const paint = () => h.paint(CatalogPicker, { stateKey: key, type: 'CPU', initialQuery: 'Ryzen', onSelect: assert.fail, onClose() {} })
  paint()
  await settle()
  paint()
  await settle()
  assert.match(text(paint()), /일치하는 제품이 없습니다/)
  assert.deepEqual(h.calls.map(call => [call.keyword, call.page]), [['Ryzen', 3], ['Ryzen', 0]])
  assert.deepEqual(store.read(key + 'request', null, isSearchRequest), { keyword: 'Ryzen', page: 0 })
})

test('부품 검색은 첫 목록과 복원한 페이지를 다시 조회하고 작성 중인 검색어도 유지한다', async () => {
  const h = harness({ realCatalog: true, searchCatalog: async (_type, _keyword, options) => ({
    items: [], page: options.page, size: 20, totalElements: 42, totalPages: 3, attributions: [],
  }) })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const props = { stateKey: 'pc:new:catalog:CPU:', type: 'CPU', initialQuery: '', onSelect() {}, onClose() {} }
  let tree = h.paint(CatalogPicker, props)
  assert.deepEqual(h.calls.map(call => call.keyword), [''])
  searchInput(tree).onChange({ target: { value: 'Ryzen' } })
  tree = h.paint(CatalogPicker, props)
  button(tree, '검색').props.onClick()
  h.paint(CatalogPicker, props)
  await settle()
  tree = h.paint(CatalogPicker, props)
  button(tree, '다음').props.onClick()
  h.paint(CatalogPicker, props)
  await settle()
  h.paint(() => null)
  h.paint(CatalogPicker, props)
  await settle()
  tree = h.paint(CatalogPicker, props)
  assert.equal(searchInput(tree).value, 'Ryzen')
  assert.match(text(tree), /2 \/ 3 페이지/)
  assert.deepEqual(h.calls.map(({ keyword, page }) => [keyword, page]), [['', 0], ['Ryzen', 0], ['Ryzen', 1], ['Ryzen', 1]])
  searchInput(tree).onChange({ target: { value: '검색 전 입력' } })
  h.paint(() => null)
  tree = h.paint(CatalogPicker, props)
  assert.equal(searchInput(tree).value, '검색 전 입력')
  assert.doesNotMatch(text(tree), /2 \/ 3 페이지/)
  h.paint(() => null)
})

test('모델만 확인 모드의 검색어·페이지도 새로고침 후 다시 조회한다', async () => {
  const options = { realCatalog: true, searchModels: async (_type, _keyword, options) => ({
    items: [], page: options.page, size: 20, totalElements: 42, totalPages: 3,
  }) }
  const h = harness(options)
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const props = { stateKey: 'pc:new:catalog:RAM:', type: 'RAM', initialQuery: '',
    onSelect() {}, onSelectModel() {}, onClose() {} }
  let tree = h.paint(CatalogPicker, props)
  button(tree, '모델만 확인').props.onClick()
  tree = h.paint(CatalogPicker, props)
  assert.deepEqual(h.calls.map(call => call.keyword), ['', ''])
  searchInput(tree).onChange({ target: { value: 'DDR5' } })
  tree = h.paint(CatalogPicker, props)
  button(tree, '검색').props.onClick()
  h.paint(CatalogPicker, props)
  await settle()
  tree = h.paint(CatalogPicker, props)
  button(tree, '다음').props.onClick()
  h.paint(CatalogPicker, props)
  await settle()
  const fresh = harness({ ...options, storageValues: h.storageValues })
  const FreshPicker = fresh.load('features/catalog/CatalogPicker.tsx').CatalogPicker
  fresh.paint(FreshPicker, props)
  await settle()
  tree = fresh.paint(FreshPicker, props)
  assert.equal(button(tree, '모델만 확인').props['aria-pressed'], true)
  assert.equal(searchInput(tree).value, 'DDR5')
  assert.match(text(tree), /2 \/ 3/)
  assert.deepEqual(fresh.calls.map(({ keyword, page }) => [keyword, page]), [['DDR5', 1]])
})

test('한글 조합 중에는 대기하고 입력이 멈추거나 Enter를 누르면 마지막 검색어만 조회한다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = harness({ realCatalog: true })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  let closed = false
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:RAM:', type: 'RAM',
    initialQuery: '', onSelect: assert.fail, onClose() { closed = true } })
  const input = () => searchInput(paint())
  const advance = async ms => {
    paint()
    t.mock.timers.tick(ms)
    paint()
    await settle()
  }
  input().onCompositionStart()
  input().onChange({ target: { value: '삼ㅅ' } })
  input().onKeyDown({ key: 'Enter', nativeEvent: { isComposing: true }, preventDefault: assert.fail })
  input().onKeyDown({ key: 'ArrowDown', nativeEvent: {}, preventDefault: assert.fail })
  input().onKeyDown({ key: 'Escape', nativeEvent: {}, preventDefault: assert.fail })
  assert.equal(closed, false)
  await advance(500)
  assert.deepEqual(h.calls.map(call => call.keyword), [''])
  input().onCompositionEnd()
  input().onChange({ target: { value: '삼성' } })
  await advance(100)
  input().onChange({ target: { value: '삼성 DDR5' } })
  await advance(500)
  assert.deepEqual(h.calls.map(call => call.keyword), ['', '삼성 DDR5'])
  // 자동 조회 후 후행 공백을 더해도 검색 중 상태에서 멈추지 않는다.
  input().onChange({ target: { value: '삼성 DDR5 ' } })
  await advance(500)
  assert.match(text(paint()), /일치하는 제품이 없습니다/)
  const beforeEnter = h.calls.length
  input().onChange({ target: { value: 'DDR4' } })
  let prevented = false
  input().onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() { prevented = true } })
  paint()
  assert.equal(prevented, true)
  assert.equal(h.calls.at(-1).keyword, 'DDR4')
  await advance(500)
  assert.deepEqual(h.calls.slice(beforeEnter).map(call => call.keyword), ['DDR4'])
  input().onKeyDown({ key: 'Escape', nativeEvent: {}, preventDefault() {} })
  assert.equal(closed, true)
})

test('조회 실패는 후보 없음과 구분하고 같은 검색어로 재시도한 뒤에만 검색어 변경을 제안한다', async () => {
  let failed = true
  const h = harness({ realCatalog: true, searchCatalog: async () => {
    if (failed) throw new Error('잠시 후 다시 시도해 주세요.')
    return catalogWithCpu('GPU')
  } })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:GPU:', type: 'GPU',
    initialQuery: 'GTX1660S', onSelect: assert.fail, onClose() {} })
  paint()
  await settle()
  const error = paint()
  assert.match(text(error), /조회 실패.*잠시 후 다시 시도/)
  assert.doesNotMatch(text(error), /일치하는 제품이 없습니다|‘1660’ 검색/)
  failed = false
  button(error, '다시 검색').props.onClick()
  paint()
  await settle()
  assert.match(text(paint()), /일치하는 제품이 없습니다.*‘1660’ 검색/)
  assert.deepEqual(h.calls.map(call => call.keyword), ['GTX1660S', 'GTX1660S'])
})

test('재검색 중에는 이전 후보를 선택할 수 없고 늦은 목록 응답이 새 결과를 덮지 않는다', async () => {
  const delayed = Promise.withResolvers()
  const page = modelName => ({ items: [{ id: modelName, manufacturer: 'AMD', modelName, kind: 'CPU_MODEL', type: 'CPU' }],
    page: 0, size: 20, totalElements: 1, totalPages: 1 })
  const h = harness({ realCatalog: true, searchModels: async (_type, term) =>
    term === '5800' ? delayed.promise : page(term || '3900X') })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:CPU:', type: 'CPU',
    initialQuery: '', onSelect: assert.fail, onSelectModel: assert.fail, onClose() {} })
  function search(value) {
    searchInput(paint()).onChange({ target: { value } })
    button(paint(), '검색').props.onClick()
    return paint()
  }
  button(paint(), '모델만 확인').props.onClick()
  paint()
  await settle()
  const pending = search('5800')
  assert.equal(resultRow(pending, '3900X').props.disabled, true)
  assert.doesNotMatch(text(pending), /이 모델만 기록/)
  search('7600')
  await settle()
  assert.equal(resultRow(paint(), '7600').props['aria-pressed'], true)
  delayed.resolve(page('5800'))
  await settle()
  assert.equal(resultRow(paint(), '7600').props['aria-pressed'], true)
})

test('카탈로그의 시연 부품은 후보별로 렌더를 확대하고 이미지 오류에도 원래 부품을 연결한다', async () => {
  const selections = []
  const h = harness({ realCatalog: true,
    searchCatalog: async () => ({ ...catalogWithCpu('CPU'), items, totalElements: items.length }),
    getCatalog: async id => ({ product: items.find(item => item.id === id), sources: [], attributions: [], specification: {} }),
  })
  const { productRenders } = h.load('features/catalog/productRenders.ts')
  const items = ['gtx-1660-super.webp', 'rtx-5060.webp'].map(id => {
    const { canonicalId, manufacturer, modelName, partNumber } = productRenders.find(item => item.render === id)
    return { ...catalogWithCpu('CPU').items[0], type: 'GPU', id, canonicalId, manufacturer, modelName, partNumber }
  })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:GPU:', type: 'GPU',
    initialQuery: '', onSelect: product => selections.push(product.id), onClose() {} })
  const preview = () => find(paint(), n => n.props?.className === 'catalog-render')
  const image = () => find(preview(), n => n.type === 'img').props
  paint()
  await settle()
  paint()
  await settle()
  assert.match(image().src, /gtx-1660-super.webp$/)
  preview().props.onClick()
  assert.equal(preview().props['aria-expanded'], true)
  resultRow(paint(), items[1].modelName).props.onClick()
  paint()
  await settle()
  assert.match(image().src, /rtx-5060.webp$/)
  assert.equal(preview().props['aria-expanded'], false)
  image().onError()
  assert.equal(elements(paint()).some(n => n.props?.className === 'catalog-render'), false)
  assert.deepEqual(selections, [])
  button(paint(), '이 부품 연결').props.onClick()
  assert.deepEqual(selections, ['rtx-5060.webp'])
})

test('다른 제품을 미리 보는 동안 늦게 도착한 상세는 무시하고 확정한 제품만 연결한다', async () => {
  const first = catalogWithCpu('CPU').items[0]
  const second = { ...first, id: 'cpu5600', modelName: 'Ryzen 5 5600' }
  const detail = product => ({ product, sources: [], attributions: [], specification: { socketCode: 'AM4' } })
  const delayed = Promise.withResolvers()
  const requests = [], selections = []
  const h = harness({ realCatalog: true,
    searchCatalog: async () => ({ ...catalogWithCpu('CPU'), items: [first, second], totalElements: 2 }),
    getCatalog: async (id, signal) => {
      requests.push({ id, signal })
      return id === first.id ? delayed.promise : detail(second)
    },
  })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:CPU:', type: 'CPU',
    initialQuery: '', onSelect: product => selections.push(product.id), onClose() {} })
  paint()
  await settle()
  let tree = paint()
  assert.equal(resultRow(tree, first.modelName).props['aria-pressed'], true)
  resultRow(tree, second.modelName).props.onClick()
  paint()
  await settle()
  tree = paint()
  assert.deepEqual(requests.map(request => request.id), [first.id, second.id])
  assert.equal(requests[0].signal.aborted, true)
  assert.equal(resultRow(tree, first.modelName).props['aria-pressed'], false)
  delayed.resolve(detail(first))
  await settle()
  tree = paint()
  assert.equal(resultRow(tree, second.modelName).props['aria-pressed'], true)
  assert.deepEqual(selections, [])
  button(tree, '이 부품 연결').props.onClick()
  assert.deepEqual(selections, [second.id])
})

for (const [type, specification, preview, count, bytes] of [
  ['RAM', { moduleCapacityBytes: 8 * 2 ** 30, moduleCount: 2 }, /연결 후 수량 2개 · 개당 8 GiB \(자동 입력\)/, 2, 8 * 2 ** 30],
  ['STORAGE', { capacityBytes: 10 ** 12, advertisedCapacityGb: 1000, capacityBasis: 'DECIMAL_GB' },
    /연결 후 수량 1개 · 개당 1,000 GB \(용량 자동 입력\)/, 1, 10 ** 12],
]) {
  test(`${type} 새 행은 상세 제원으로 미리 보고 연결 버튼에서만 수량과 개당 용량을 채운다`, async () => {
    const product = { ...catalogWithCpu('CPU').items[0], type, id: 'kit', modelName: '테스트 제품' }
    const h = harness({ realCatalog: true,
      searchCatalog: async () => ({ ...catalogWithCpu('CPU'), items: [product] }),
      getCatalog: async () => ({ product, sources: [], attributions: [], specification }),
    })
    const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
    const { createManualDraft, linkCatalog } = h.load('features/pc/partDraft.ts')
    let draft = createManualDraft(type)
    const paint = () => h.paint(CatalogPicker, { stateKey: `pc:new:catalog:${type}:`, type, current: draft, initialQuery: '',
      onSelect: (item, specs) => { draft = linkCatalog(draft, item, specs) }, onClose() {} })
    paint()
    await settle()
    paint()
    await settle()
    const tree = paint()
    assert.match(text(tree), preview)
    assert.doesNotMatch(text(tree), /연결 후 수량을 2로/)
    assert.equal(draft.catalogProductId, null)
    assert.equal(draft.quantity, 1)
    assert.deepEqual(draft.specs, {})
    button(tree, '이 부품 연결').props.onClick()
    assert.equal(draft.catalogProductId, product.id)
    assert.equal(draft.quantity, count)
    assert.equal(draft.specs.capacityBytes, bytes)
  })
}

test('RAM 키트는 연결 전에 판매 수량과 장착 수량을 구분하고 현재 입력을 보존한다', async () => {
  const product = { ...catalogWithCpu('CPU').items[0], type: 'RAM', id: 'ram-kit', modelName: 'DDR4 2x8GB' }
  const h = harness({ realCatalog: true,
    searchCatalog: async () => ({ ...catalogWithCpu('CPU'), items: [product], totalElements: 1 }),
    getCatalog: async () => ({ product, sources: [], attributions: [],
      specification: { moduleCapacityBytes: 8 * 2 ** 30, moduleCount: 2 } }),
  })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const current = part('RAM', '보유 RAM', { capacityBytes: 8 * 2 ** 30 }, 1)
  const selections = []
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:RAM:', type: 'RAM', initialQuery: '',
    current, onSelect: item => selections.push(item.id), onClose() {} })
  paint()
  await settle()
  paint()
  await settle()
  const tree = paint()
  assert.match(text(tree), /한 세트는 2개.*장착 수량은 1개.*연결 후 수량을 2로/)
  assert.deepEqual(selections, [])
  button(tree, '이 부품 연결').props.onClick()
  assert.deepEqual(selections, [product.id])
  assert.equal(current.quantity, 1)
  assert.equal(current.specs.capacityBytes, 8 * 2 ** 30)
})

test('키보드로 RAM 후보를 비교할 때 현재 입력과 개당 용량이 다른 제품을 구분하고 끝에서 재조회하지 않는다', async () => {
  const first = { ...catalogWithCpu('CPU').items[0], type: 'RAM', id: 'ram-a', modelName: 'DDR4 A' }
  const second = { ...first, id: 'ram-b', modelName: 'DDR4 B' }
  const calls = []
  const h = harness({ realCatalog: true,
    searchCatalog: async () => ({ ...catalogWithCpu('CPU'), items: [first, second], totalElements: 2 }),
    getCatalog: async id => {
      calls.push(id)
      return { product: id === first.id ? first : second, sources: [], attributions: [],
        specification: { moduleCapacityBytes: (id === first.id ? 8 : 16) * 2 ** 30, moduleCount: 2 } }
    },
  })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:RAM:', type: 'RAM', initialQuery: '',
    current: part('RAM', '보유 RAM', { capacityBytes: 8 * 2 ** 30 }, 2), onSelect: assert.fail, onClose() {} })
  const key = (item, key) => resultRow(paint(), item.modelName).props.onKeyDown({ key, preventDefault() {} })
  paint()
  await settle()
  paint()
  await settle()
  assert.doesNotMatch(text(paint()), /개당 용량이 다릅니다/)
  key(first, 'ArrowDown')
  paint()
  await settle()
  key(second, 'End')
  const tree = paint()
  assert.equal(resultRow(tree, first.modelName).props.tabIndex, -1)
  assert.equal(resultRow(tree, second.modelName).props.tabIndex, 0)
  assert.match(text(tree), /개당 용량이 다릅니다.*8 GiB.*16 GiB/)
  assert.match(text(tree), /2개 모두 같은 제품/)
  assert.deepEqual(calls, [first.id, second.id])
})

test('제품이 없을 때 현재 검색어로 모델을 찾고 명시적으로 기록할 때만 기존 제품을 바꾼다', async () => {
  const model = { id: 'model5600', manufacturer: 'AMD', modelName: 'Ryzen 5 5600', kind: 'CPU_MODEL', type: 'CPU' }
  const selections = []
  const h = harness({ realCatalog: true, searchModels: async (_type, query) => ({
    items: query === '5600' ? [model] : [], page: 0, size: 20, totalElements: query === '5600' ? 1 : 0, totalPages: 1,
  }) })
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:CPU:', type: 'CPU',
    current: { ...part('CPU', 'Ryzen 9 3900X'), catalogProductId: 'cpu3900', matchStatus: 'MATCHED' },
    initialQuery: '3900X', onSelect: assert.fail, onSelectModel: item => selections.push(item.id), onClose() {} })
  button(paint(), '모델만 확인').props.onClick()
  searchInput(paint()).onChange({ target: { value: '기존 모델 검색' } })
  button(paint(), '제품 연결').props.onClick()
  searchInput(paint()).onChange({ target: { value: '5600' } })
  button(paint(), '검색').props.onClick()
  paint()
  await settle()
  button(paint(), '같은 검색어로 모델 찾기').props.onClick()
  paint()
  await settle()
  const tree = paint()
  assert.equal(searchInput(tree).value, '5600')
  assert.match(text(tree), /제품 연결이 해제/)
  assert.equal(h.calls.at(-1).keyword, '5600')
  resultRow(tree, model.modelName).props.onClick()
  assert.deepEqual(selections, [])
  button(paint(), '이 모델만 기록').props.onClick()
  assert.deepEqual(selections, [model.id])
})

test('카탈로그가 비어도 직접 적은 이름을 확정하기 전에는 입력을 변경하지 않는다', async () => {
  const h = harness({ realCatalog: true })
  const names = []
  const { CatalogPicker } = h.load('features/catalog/CatalogPicker.tsx')
  const paint = () => h.paint(CatalogPicker, { stateKey: 'pc:new:catalog:COOLER:', type: 'COOLER',
    initialQuery: '', onSelect: assert.fail, onClose() {}, onManual: value => names.push(value) })
  paint()
  await settle()
  button(paint(), '직접 입력').props.onClick()
  const field = tree => find(tree, node => node.type === 'input' && node.props.type === 'text')
  field(paint()).props.onChange({ target: { value: '   ' } })
  assert.equal(button(paint(), '이 이름으로 입력').props.disabled, true)
  field(paint()).props.onChange({ target: { value: '  공랭 쿨러 ' } })
  assert.deepEqual(names, [])
  button(paint(), '이 이름으로 입력').props.onClick()
  assert.deepEqual(names, ['공랭 쿨러'])
})

for (const pageFile of ['features/planner/UpgradeEntryPages.tsx', 'features/pc/pages/PcListPage.tsx']) {
  test(`${pageFile}의 PC 목록 페이지는 화면 왕복·새로고침 후 유지된다`, async () => {
    const options = { list: async (page) => ({ items: [savedPc], page, size: 20, totalElements: 41, totalPages: 3 }) }
    const h = harness(options)
    const module = h.load(pageFile)
    const ListPage = module.UpgradeEntryPage ?? module.PcListPage
    h.paint(ListPage)
    await settle()
    button(h.paint(ListPage), pageFile.includes('planner') ? '다음' : '다음 페이지').props.onClick()
    h.paint(ListPage)
    await settle()
    h.paint(() => null)
    h.paint(ListPage)
    await settle()
    assert.equal(h.calls.at(-1).page, 1)
    const fresh = harness({ ...options, storageValues: h.storageValues })
    const freshModule = fresh.load(pageFile)
    fresh.paint(freshModule.UpgradeEntryPage ?? freshModule.PcListPage)
    await settle()
    assert.equal(fresh.calls[0].page, 1)
  })
}

test('플랜 전환과 새로고침 뒤에도 직접 고른 부품은 플랜별로 유지되고 선택한 안만 되돌린다', async () => {
  const options = { realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async type => catalogWithCpu(type) }
  const h = harness(options)
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const { pageStateStore } = h.load('lib/pageState.ts')
  const stateKey = 'pc:1:'
  pageStateStore().write(`${stateKey}goal`, { ...defaultGoal(), purpose: 'OFFICE', programs: ['브라우저 탭'] }, defaultGoal, isUpgradeGoal)
  const props = { stateKey, pcName: '내 PC', parts: [part('CPU', 'Ryzen 5 5600')], onBackToPc() {} }
  const paint = app => app.paint(app.load('features/planner/UpgradePlanner.tsx').UpgradePlanner, props)
  const summary = app => text(byLabel(paint(app), '선택한 플랜 요약'))
  const select = (app, label) => choosePlan(() => paint(app), label)
  paint(h)
  await settle()
  for (const label of ['최고 성능', '가성비']) {
    const modal = openPlanDialog(() => paint(h), '구성 조정')
    byLabel(modal, 'CPU 변경').props.onChange({ target: { value: 'KEEP' } })
    finishAdjustment(() => paint(h))
    select(h, label)
    assert.match(summary(h), /400,000원/)
  }
  assert.deepEqual(h.calls.map(call => call.type), ['CPU', 'GPU'])

  const fresh = harness({ ...options, storageValues: h.storageValues })
  paint(fresh)
  await settle()
  const comparison = openPlanDialog(() => paint(fresh), '플랜 비교')
  for (const label of ['추천', '최고 성능']) {
    const inactive = planButton(comparison, label)
    assert.equal(inactive.props['aria-pressed'], false)
    assert.match(text(inactive), /직접 수정/)
    assert.doesNotMatch(text(columnFor(comparison, label)), /400,000원/)
  }
  planButton(comparison, '추천').props.onClick()
  assert.match(summary(fresh), /교체 없음/)
  button(paint(fresh), '추천대로 되돌리기').props.onClick()
  assert.match(summary(fresh), /400,000원/)
  select(fresh, '최고 성능')
  assert.match(summary(fresh), /교체 없음/)
  select(fresh, '추천')
  assert.match(summary(fresh), /400,000원/)
})

test('추천 복구로 예산을 조정하면 다른 플랜에 보관한 직접 선택이 새 추천이나 이전 조건에 끼어들지 않는다', async () => {
  const { paint, calls } = premierePlanner({ budgetWon: 900_000, ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }) })
  const select = label => choosePlan(paint, label)
  const summary = () => text(find(paint(), node => node.props?.['aria-label'] === '선택한 플랜 요약'))
  paint()
  await settle()
  select('최고 성능')
  assert.match(summary(), /919,000원/)
  const ram = byLabel(openPlanDialog(paint, '구성 조정'), '메모리 변경')
  ram.props.onChange({ target: { value: 'KEEP' } })
  finishAdjustment(paint)
  assert.match(summary(), /교체 없음/)
  select('가성비')
  clickRecovery(paint(), '919,000원으로 다시 추천')
  assert.match(summary(), /919,000원/)
  select('최고 성능')
  assert.match(summary(), /919,000원/)
  clickRecovery(paint(), '이전 조건으로 복원')
  select('최고 성능')
  assert.match(summary(), /919,000원/)
  assert.deepEqual(calls.map(call => call.type), ['RAM'])
})

test('처음부터 모든 가격을 비교해도 다른 플랜에 직접 지정한 RAM 유지 선택을 보존한다', async () => {
  const { paint, calls } = premierePlanner({ ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }) })
  const summary = () => text(find(paint(), node => node.props?.['aria-label'] === '선택한 플랜 요약'))
  paint()
  await settle()
  const ram = byLabel(openPlanDialog(paint, '구성 조정'), '메모리 변경')
  assert.equal(ram.props.value, 'ref')
  ram.props.onChange({ target: { value: 'KEEP' } })
  assert.match(summary(), /교체 없음/)
  const options = text(find(paint(), node => node.type === 'select' && node.props['aria-label'] === '메모리 변경'))
  assert.match(options, /₩919,000/)
  assert.doesNotMatch(options, /추정가|판매가/)
  finishAdjustment(paint)
  choosePlan(paint, '가성비')
  assert.match(summary(), /919,000원/)
  const modal = openPlanDialog(paint, '플랜 비교')
  assert.match(text(planButton(modal, '추천')), /직접 수정/)
  assert.match(text(columnFor(modal, '추천')), /현재 구성 유지/)
  planButton(modal, '추천').props.onClick()
  assert.match(summary(), /교체 없음/)
  assert.deepEqual(calls.map(call => call.type), ['RAM'])
})

// 세 플랜에 서로 다른 GPU를 배정해 비교 기준만 바꿨을 때 가격·부품·순서가 유지되는지 확인한다.
async function gameComparisonPlanner(checkCompatibility) {
  const sample = catalogWithCpu('CPU').items[0]
  const product = (type, id, modelName, amountKrw, spec) => ({
    ...sample, type, id, modelName, manufacturer: type === 'GPU' ? 'MSI' : 'Kingston',
    currentPrice: { ...sample.currentPrice, amountKrw }, spec,
  })
  const cards = [
    product('GPU', 'gpu4060', 'GeForce RTX 4060', 310_000, { vramBytes: 8 * GIB }),
    product('GPU', 'gpu4070', 'GeForce RTX 4070', 680_000, { vramBytes: 12 * GIB }),
    product('GPU', 'gpu4080', 'GeForce RTX 4080', 1_000_000, { vramBytes: 16 * GIB }),
  ]
  const ram = product('RAM', 'ram16', 'DDR4-2666 16GB', 100_000,
    { moduleCount: 1, moduleCapacityBytes: 16 * GIB, memoryType: 'DDR4' })
  const h = harness({ realPlanner: true, realCompatibility: !!checkCompatibility, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async type => {
    const items = type === 'GPU' ? cards : type === 'RAM' ? [ram] : []
    return { items, page: 0, size: 100, totalElements: items.length, totalPages: 1, attributions: [],
      specifications: Object.fromEntries(items.map(item => [item.id, item.spec])) }
  } })
  if (checkCompatibility) h.load('features/builder/compatibility.ts').checkCompatibility = checkCompatibility
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const goal = { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077', '배틀그라운드'] }
  h.load('lib/pageState.ts').pageStateStore().write('pc:1:goal', goal, defaultGoal, isUpgradeGoal)
  const parts = [part('CPU', 'Core i7-12700', { cores: 12 }), part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GIB }),
    part('RAM', 'DDR4', { capacityBytes: 4 * GIB }, 2)]
  const props = { stateKey: 'pc:1:', pcName: '게임 PC', parts, onBackToPc() {} }
  const paint = () => h.paint(UpgradePlanner, props)
  const summary = tree => text(byLabel(tree, '선택한 플랜 요약'))
  paint()
  await settle()
  return { h, paint, parts, cards, summary }
}

test('플랜 비교 기준을 바꾸면 모든 안과 요약이 같은 화질로 바뀌고 다른 안을 골라도 기준과 순위가 유지된다', async () => {
  const { h, paint, parts, cards, summary } = await gameComparisonPlanner()
  const { estimateGameFrames, frameText } = h.load('features/planner/frameEstimate.ts')
  const criterion = tree => find(tree, node => node.type === 'select' && node.props['aria-label'] === '플랜 비교 기준')
  const check = (tree, game, quality, index, selected) => {
    const select = criterion(tree)
    const option = find(select, node => node.type === 'option' && node.props.value === select.props.value)
    assert.equal(text(option), `${game} · FHD(1080p) · ${quality}`)
    const fps = pc => frameText(estimateGameFrames(pc, game, 'FHD', 60)[index])
    assert.equal(byLabel(tree, '예상 성능 비교 기준').props.value, select.props.value)
    const columns = comparisonColumns(tree)
    assert.equal(columns.length, 3)
    assert.equal(columns.findIndex(column => elements(column).some(node => node.props?.['aria-pressed'])), selected)
    columns.forEach((row, i) => {
      const after = fps([parts[0], part('GPU', cards[i].modelName, cards[i].spec)])
      assert.ok(text(row).startsWith(['가성비', '추천', '최고 성능'][i]))
      assert.ok(text(row).includes(['410,000원', '780,000원', '1,100,000원'][i]))
      assert.ok(text(row).includes(cards[i].modelName))
      assert.ok(text(row).includes(after))
      if (selected === i) {
        assert.ok(summary(tree).includes(text(option)))
        assert.ok(summary(tree).includes(fps(parts)))
        assert.ok(summary(tree).includes(after))
      }
    })
  }
  openPlanDialog(paint, '플랜 비교')
  let tree = paint()
  check(tree, '사이버펑크 2077', '높음', 1, 1)
  const select = criterion(tree)
  const pubg = find(select, node => node.type === 'option' && text(node).startsWith('배틀그라운드'))
  select.props.onChange({ target: { value: pubg.props.value } })
  tree = paint()
  check(tree, '배틀그라운드', '높음 수준', 0, 1)
  planButton(tree, '최고 성능').props.onClick()
  const selected = paint()
  assert.equal(elements(selected).some(node => node.type === 'dialog'), false)
  assert.equal(byLabel(selected, '예상 성능 비교 기준').props.value, pubg.props.value)
  openPlanDialog(paint, '플랜 비교')
  check(paint(), '배틀그라운드', '높음 수준', 0, 2)
  assert.deepEqual(h.calls.map(call => call.type).sort(), ['GPU', 'RAM'])
})

test('재추천으로 A580이 추가되면 이전 RAM 탭에서 이동하고 같은 구성을 다시 그릴 때는 직접 선택을 유지한다', () => {
  const h = harness()
  const { PlanChanges } = h.load('features/planner/PlanChanges.tsx')
  const item = (kind, name) => ({ kind, target: {}, choice: { name, id: name, priceKrw: 250000, specification: {} } })
  const ram = item('RAM', 'DDR4 32GB')
  const gpu = item('GPU', 'Intel Arc B580')
  const paint = items => h.paint(PlanChanges, { parts: [],
    plan: { items, totalKrw: 500000, budgetWon: 750000, option: 'BALANCED' } })
  const tab = (tree, name) => button(byLabel(tree, '미리 볼 부품 선택'), name)
  tab(paint([gpu, ram]), '메모리').props.onClick()
  assert.equal(tab(paint([gpu, ram]), '메모리').props['aria-pressed'], true)
  paint([ram])
  const next = [item('GPU', 'Intel Arc A580'), ram]
  assert.equal(tab(paint(next), '그래픽카드').props['aria-pressed'], true)
  tab(paint(next), '메모리').props.onClick()
  assert.equal(tab(paint(structuredClone(next)), '메모리').props['aria-pressed'], true)
  assert.equal(tab(paint([gpu, ram]), '그래픽카드').props['aria-pressed'], true)
})

test('교체 부품 사진 확대와 3D 회전은 분리되며 탭 전환·이미지 오류에도 추천은 유지된다', () => {
  const h = harness()
  const { PlanChanges } = h.load('features/planner/PlanChanges.tsx')
  function item(kind, canonicalId, manufacturer, modelName, partNumber) {
    return { kind, target: {}, choice: { id: kind, name: manufacturer + ' ' + modelName, priceKrw: 250000,
      catalogIdentity: { canonicalId, manufacturer, modelName, partNumber } } }
  }
  const gpu = item('GPU', '4c2d0c51-c1cc-37ce-bdcf-2aa8675b2f02', 'Sapphire', 'PULSE Radeon RX 9070 XT 16GB', '11348-03-20G')
  const cpu = item('CPU', 'c3416109-b2e6-3940-a634-5c6be4cad172', 'AMD', 'Ryzen 7 7800X3D', '100-100000910WOF')
  const plan = { items: [gpu, cpu], totalKrw: 500000, budgetWon: 600000, option: 'VALUE' }
  const paint = () => h.paint(PlanChanges, { parts: [], plan })
  const active = () => find(paint(), node => node.type === 'img').props
  const offer = () => text(find(paint(), node => node.props?.className === 'plan-offer'))
  const original = offer()
  assert.match(original, /500,000원/)
  assert.match(active().src, /photos\/sapphire-pulse-radeon-rx-9070-xt-16gb.webp$/)
  assert.equal(elements(paint()).filter(n => n.type === 'img').length, 1)
  byLabel(paint(), '사진 확대').props.onClick()
  const dialog = find(paint(), node => node.type === 'dialog')
  assert.match(text(dialog), /Chaddy.*CC BY-SA 4.0/)
  assert.equal(elements(dialog).some(n => n.type === 'input'), false)
  byLabel(dialog, gpu.choice.name + ' 닫기').props.onClick()
  button(paint(), '참고 3D').props.onClick()
  button(paint(), '뒷면').props.onClick()
  assert.match(active().src, /pulse-back.webp$/)
  byLabel(paint(), '360도 회전 보기').props.onClick()
  const rotation = () => byLabel(paint(), '제품 회전 각도').props.value
  assert.equal(rotation(), 8)
  byLabel(paint(), '오른쪽으로 회전').props.onClick()
  assert.equal(rotation(), 9)
  byLabel(paint(), 'PULSE 시리즈 외형 닫기').props.onClick()
  button(paint(), '실물 사진').props.onClick()
  assert.match(active().alt, /9070 XT 16GB 실물 사진/)
  button(byLabel(paint(), '미리 볼 부품 선택'), 'CPU').props.onClick()
  assert.match(active().src, /photos\/amd-ryzen-7-7800x3d.webp$/)
  active().onError()
  assert.match(active().src, /\/cpu.webp$/)
  assert.equal(active().onError, undefined)
  assert.ok(byLabel(paint(), cpu.choice.name + ' 제조사 페이지 열기'))
  button(byLabel(paint(), '미리 볼 부품 선택'), '그래픽카드').props.onClick()
  assert.match(active().src, /9070-xt-16gb.webp$/)
  assert.equal(offer(), original)
  plan.items[0] = item('GPU', '0d13a0a7-1460-33a2-8f25-828223ebb555', 'Sapphire', 'PULSE Radeon RX 7600 8GB', '11324-01-20G')
  assert.match(active().src, /renders\/rx-7600.webp$/)
  active().onError()
  assert.match(active().src, /\/pulse.webp$/)
  assert.match(byLabel(paint(), plan.items[0].choice.name + ' 제조사 페이지 열기').props.href, /rx-7600-8g/)
  assert.ok(byLabel(paint(), '360도 회전 보기'))
})

test('B580과 32GB 메모리 추천에서 렌더 확대·3D 전환은 81만원 교체안을 바꾸지 않는다', () => {
  const h = harness()
  const { PlanChanges } = h.load('features/planner/PlanChanges.tsx')
  const { productRenders } = h.load('features/catalog/productRenders.ts')
  const items = ['arc-b580.webp', 'ripjaws-v-32.webp'].map(id => {
    const row = productRenders.find(entry => entry.render === id)
    return { kind: row.kind, target: {}, choice: { id, catalogIdentity: row, name: row.manufacturer + ' ' + row.modelName,
      priceKrw: row.kind === 'GPU' ? 454000 : 356000, specification: row.kind === 'GPU'
        ? { vramBytes: 12 * GIB } : { moduleCount: 2, moduleCapacityBytes: 16 * GIB } } }
  })
  const plan = { items, totalKrw: 810000, budgetWon: 900000, option: 'VALUE' }
  const paint = () => h.paint(PlanChanges, { parts: [], plan })
  const image = () => find(paint(), node => node.type === 'img').props
  const offer = () => text(find(paint(), node => node.props?.className === 'plan-offer'))
  const original = offer()
  assert.match(original, /810,000원/)
  assert.equal(original.match(/32GB/g)?.length, 1)
  assert.match(image().src, /renders\/arc-b580.webp$/)
  button(byLabel(paint(), '미리 볼 부품 선택'), '메모리').props.onClick()
  assert.match(image().src, /renders\/ripjaws-v-32.webp$/)
  byLabel(paint(), '렌더 확대').props.onClick()
  const dialog = find(paint(), node => node.type === 'dialog')
  assert.match(text(dialog), /AI로 만든 이미지/)
  assert.doesNotMatch(text(dialog), /Photo:/)
  byLabel(dialog, items[1].choice.name + ' 닫기').props.onClick()
  button(paint(), '참고 3D').props.onClick()
  button(paint(), '뒷면').props.onClick()
  assert.match(image().alt, /메모리 참고 외형 뒷면/)
  button(paint(), 'AI 렌더').props.onClick()
  assert.match(image().src, /ripjaws-v-32.webp$/)
  button(byLabel(paint(), '미리 볼 부품 선택'), '그래픽카드').props.onClick()
  assert.match(image().src, /arc-b580.webp$/)
  assert.equal(offer(), original)
})

test('복수 교체안에서 외형과 전체 구성만 바꿔 보면 선택한 제품과 금액은 유지된다', async () => {
  const { paint } = await gameComparisonPlanner()
  const offer = tree => text(find(tree, node => node.props?.className === 'plan-offer'))
  const original = offer(paint())
  assert.match(original, /780,000원/)
  const tabs = () => byLabel(paint(), '미리 볼 부품 선택')
  for (const kind of ['메모리', '그래픽카드']) {
    button(tabs(), kind).props.onClick()
    assert.equal(button(tabs(), kind).props['aria-pressed'], true)
    assert.equal(offer(paint()), original)
  }
  const modal = openPlanDialog(paint, '구성 조정')
  assert.doesNotMatch(text(modal), /Core i7-12700/)
  button(modal, '전체 구성 보기').props.onClick()
  assert.match(text(byLabel(paint(), '최종 부품과 호환성')), /Core i7-12700/)
  button(paint(), '교체할 부품만 보기').props.onClick()
  assert.equal(offer(finishAdjustment(paint)), original)
})

test('메모리 두 장의 교체 내역에 모듈별 용량과 총량을 표시하고 변경 선택기는 하나만 제공한다', async () => {
  const { paint } = await gameComparisonPlanner()
  const tree = paint()
  const changes = find(tree, node => node.props?.['aria-label'] === '선택한 플랜 교체 내역')
  assert.match(text(changes), /DDR4-2666 16GB/)
  assert.match(text(changes), /4GB × 2 · 총 8GB/)
  assert.match(text(changes), /100,000원/)
  assert.equal(elements(tree).some(node => node.props?.['aria-label'] === '메모리 변경'), false)
  const modal = openPlanDialog(paint, '구성 조정')
  const controls = elements(modal).filter(node => node.type === 'select' && node.props['aria-label'] === '메모리 변경')
  assert.equal(controls.length, 1)
  assert.equal(controls[0].props.value, 'ram16')
})

test('메모리 교체 내역은 목표까지 남은 용량과 모듈 총량을 제원으로 계산하고 미확인 용량은 합산하지 않는다', () => {
  const h = harness()
  const { PlanChanges } = h.load('features/planner/PlanChanges.tsx')
  const choice = { name: 'DDR4 듀얼 키트', specification: { moduleCapacityBytes: 8 * GIB, moduleCount: 2 }, priceKrw: 100000 }
  const plan = { items: [{ kind: 'RAM', target: { minScore: 32 }, choice }] }
  const known = part('RAM', 'DDR4', { capacityBytes: 4 * GIB })
  const changes = second => text(h.paint(PlanChanges, { parts: [known, second], plan }))
  assert.match(changes(known), /4GB \+ 4GB · 총 8GB/)
  assert.match(changes(known), /듀얼 키트 · 총 16GB · 목표까지 16GB 부족/)
  assert.match(changes(part('RAM', '추가 메모리')), /추가 메모리 · 총용량 미확인/)
})

test('비호환 게임 플랜에는 FPS 범위와 목표 충족 문구를 숨기고 다른 구성의 예상치는 유지한다', async () => {
  const { h, paint, summary } = await gameComparisonPlanner()
  const compatibility = h.load('features/builder/useCompatibility.ts')
  compatibility.useCompatibility = (drafts, enabled) => enabled && drafts.some(row => row.catalogProductId === 'gpu4070')
    ? { status: 'done', result: gpuConflict } : { status: 'done', result: { status: 'COMPATIBLE', checks: [] } }
  const tree = paint()
  assert.match(summary(tree), /부품 변경 후 재평가 필요.*비호환 1건/)
  assert.doesNotMatch(summary(tree), /목표 충족 예상|\d+\s*fps/i)
  assert.equal(elements(tree).some(node => node.props?.['aria-label'] === '예상 성능'), false)
  const [value, selected, best] = comparisonColumns(openPlanDialog(paint, '플랜 비교'))
  const hasRange = row => elements(row).some(node => node.props?.className === 'plan-fps-axis')
  assert.match(text(selected), /비호환 · 부품 변경 필요/)
  assert.doesNotMatch(text(selected), /목표 충족 예상|\d+\s*fps/i)
  assert.equal(hasRange(selected), false)
  for (const row of [value, best]) {
    assert.match(text(row), /\d+fps/i)
    assert.equal(hasRange(row), true)
  }
})

const gpuConflict = { status: 'INCOMPATIBLE', checks: [
  { code: 'GPU_CASE_LENGTH', status: 'INCOMPATIBLE', message: '그래픽카드가 케이스보다 깁니다.',
    affectedFields: ['gpuProductId', 'caseProductId'] },
] }

test('플랜 변경 후 검사가 끝나기 전까지 요약·비교·조정에 예상 FPS와 성공 판정이 노출되지 않는다', async () => {
  const pending = new Map()
  const { paint, summary } = await gameComparisonPlanner(request =>
    new Promise(resolve => pending.set(request.gpuProductId, resolve)))
  const noVerdict = value => assert.doesNotMatch(value, /\d+fps|목표 충족 예상|달성 예상|게임별 예상 프레임 전체 보기/i)
  const result = paint()
  assert.match(summary(result), /호환성을 확인하고 있어요/)
  noVerdict(summary(result))
  assert.equal(elements(result).some(node => node.props?.['aria-label'] === '예상 성능'), false)
  await settle()
  pending.get('gpu4070')({ status: 'COMPATIBLE', checks: [] })
  await settle()
  assert.match(summary(paint()), /\d+fps/)
  const modal = openPlanDialog(paint, '플랜 비교')
  await settle()
  const best = columnFor(modal, '최고 성능')
  assert.match(text(best), /검사 후 표시/)
  noVerdict(text(best))
  assert.match(text(columnFor(modal, '추천')), /\d+fps/)
  planButton(modal, '최고 성능').props.onClick()
  const checking = paint()
  assert.match(summary(checking), /호환성을 확인하고 있어요.*4080/)
  noVerdict(summary(checking))
  assert.doesNotMatch(text(checking), /게임별 예상 프레임 전체 보기/)
  const adjust = openPlanDialog(paint, '구성 조정')
  assert.equal(elements(adjust).some(node => node.props?.className === 'plan-adjust-impact'), false)
  finishAdjustment(paint)
  pending.get('gpu4080')({ status: 'INCOMPATIBLE', checks: [
    { code: 'GPU_PSU_WATTAGE', status: 'INCOMPATIBLE', message: '최소 파워 출력 미달',
      affectedFields: ['gpuProductId', 'psuProductId'] },
  ] })
  await settle()
  const conflict = paint()
  assert.match(summary(conflict), /파워 출력이 부족해요/)
  noVerdict(summary(conflict))
  assert.ok(button(conflict, '다른 제품으로 다시 추천'))
})

test('비교 중에만 다른 구성을 검사하고 닫으면 취소하며 늦은 비호환 판정은 다른 안에 섞이지 않는다', async () => {
  const requests = []
  const { paint, summary } = await gameComparisonPlanner((request, signal) =>
    new Promise((resolve, reject) => requests.push({ id: request.gpuProductId, signal, resolve, reject })))
  paint()
  await settle()
  assert.deepEqual(requests.map(item => item.id), ['gpu4070'])
  const modal = openPlanDialog(paint, '플랜 비교')
  await settle()
  assert.deepEqual(requests.map(item => item.id), ['gpu4070', 'gpu4060', 'gpu4080'])
  assert.match(text(columnFor(modal, '가성비')), /검사 중/)
  let canceled = false
  modal.props.onCancel({ preventDefault() { canceled = true } })
  const closed = paint()
  assert.ok(canceled)
  assert.equal(elements(closed).some(node => node.type === 'dialog'), false)
  assert.deepEqual(requests.map(item => item.signal.aborted), [false, true, true])
  requests[1].resolve(gpuConflict)
  requests[2].reject(new Error('취소된 요청'))
  await settle()
  const reopened = openPlanDialog(paint, '플랜 비교')
  assert.doesNotMatch(text(reopened), /비호환|취소된 요청/)
  await settle()
  assert.deepEqual(requests.map(item => item.id), ['gpu4070', 'gpu4060', 'gpu4080', 'gpu4060', 'gpu4080'])
  requests[3].reject(new Error('점검 중'))
  requests[4].resolve(gpuConflict)
  await settle()
  const checked = paint()
  assert.match(text(columnFor(checked, '가성비')), /검사 실패/)
  assert.match(text(columnFor(checked, '최고 성능')), /판정 보류.*케이스보다 깁니다/)
  assert.doesNotMatch(summary(checked), /비호환|검사 실패/)
  planButton(checked, '최고 성능').props.onClick()
  const selected = paint()
  await settle()
  assert.equal(requests.length, 5)
  assert.equal(requests[0].signal.aborted, true)
  assert.match(summary(selected), /비호환.*케이스보다 깁니다/)
  assert.doesNotMatch(summary(selected), /검사 중|목표 충족 예상/)
  button(selected, '다른 제품으로 다시 추천').props.onClick()
  const replacement = paint()
  assert.doesNotMatch(text(byLabel(replacement, '선택한 플랜 교체 내역')), /RTX 4080/)
  assert.doesNotMatch(summary(replacement), /케이스보다 깁니다/)
})

test('직접 수정으로 두 플랜이 같은 구성이 되면 한 번만 검사하고 선택한 안의 검사와 수정 상태는 유지한다', async () => {
  const ids = []
  const { paint } = await gameComparisonPlanner(async request => {
    ids.push(request.gpuProductId)
    return { status: 'COMPATIBLE', checks: [] }
  })
  const adjust = openPlanDialog(paint, '구성 조정')
  await settle()
  byLabel(adjust, '그래픽카드 변경').props.onChange({ target: { value: 'gpu4060' } })
  finishAdjustment(paint)
  await settle()
  const modal = openPlanDialog(paint, '플랜 비교')
  await settle()
  assert.equal(comparisonColumns(modal).length, 2)
  assert.deepEqual(ids, ['gpu4070', 'gpu4060', 'gpu4080'])
  assert.match(text(planButton(modal, '추천')), /직접 수정/)
  assert.doesNotMatch(text(planButton(modal, '가성비')), /직접 수정/)
  planButton(modal, '가성비').props.onClick()
  const selected = paint()
  assert.equal(text(byLabel(selected, '선택한 플랜')), '가성비')
  const restored = choosePlan(paint, '추천')
  assert.match(text(byLabel(restored, '선택한 플랜')), /추천.*직접 수정/)
  await settle()
  assert.equal(ids.length, 3)
})

test('구매 전 확인을 펼치면 교체 GPU의 보조전원 조치부터 안내하고 기존 검사 원문을 보존한다', async () => {
  const { h, paint } = await gameComparisonPlanner()
  h.load('features/builder/useCompatibility.ts').useCompatibility = () => ({ status: 'done',
    result: { status: 'NEEDS_CHECK', checks: [
      { code: 'CPU_BIOS', status: 'NEEDS_CHECK', message: 'BIOS 버전 확인', affectedFields: ['cpuProductId'],
        requiredInformation: ['currentBiosVersion'] },
      { code: 'GPU_PSU_CONNECTORS', status: 'NEEDS_CHECK', message: '독립 전원 케이블 확인', affectedFields: ['gpuProductId'],
        requiredInformation: ['independentGpuPowerCables'] },
    ] } })
  const section = () => byLabel(paint(), '구매 전 확인')
  const toggle = tree => find(tree, node => node.props?.className === 'plan-purchase-toggle')
  const initial = section()
  assert.equal(toggle(initial).props['aria-expanded'], false)
  assert.match(text(initial), /보조전원 배선 · BIOS 버전.*2건 보기/)
  assert.doesNotMatch(text(initial), /독립 전원 케이블 확인/)
  toggle(initial).props.onClick()
  const expanded = section()
  assert.equal(toggle(expanded).props['aria-expanded'], true)
  assert.match(text(expanded), /독립 전원 케이블 확인.*BIOS 버전 확인/)
  toggle(expanded).props.onClick()
  assert.equal(text(section()), text(initial))
  const comparison = openPlanDialog(paint, '플랜 비교')
  assert.match(text(columnFor(comparison, '추천')), /확인 필요 2건.*독립 전원 케이블 확인/)
})

test('부품 상세의 단가 바로 아래에서만 가격 판단을 열고 오래된 관측은 근거로만 남긴다', async () => {
  const h = harness()
  const { CatalogProductDetail } = h.load('features/catalog/CatalogProductDetail.tsx')
  const { priceInsightClient } = h.load('features/catalog/priceInsightClient.ts')
  const product = { ...catalogWithCpu('CPU').items[0], id: 'gpu-1', type: 'GPU',
    manufacturer: 'MSI', modelName: 'GeForce RTX 5060 8G VENTUS 2X OC', partNumber: 'G5060-8V2C' }
  const calls = []
  priceInsightClient.insight = async id => {
    calls.push(id)
    return { verdict: 'GOOD_PRICE', reason: 'NEAR_PERIOD_LOW', lowConfidence: true, stale: true,
      analyzedAt: '2026-12-16T00:00:00Z', observedDayCount: 3, sampleCount: 3, minObservedDays: 14,
      minComparableDays: 2, staleAfterDays: 7, windowStart: '2026-07-13T00:00:00Z', windowEnd: '2026-10-11T00:00:00Z',
      latest: { ...product.currentPrice, observedAt: '2026-10-11T00:00:00Z', amountKrw: 668760 },
      medianKrw: 675000, minKrw: 668760, maxKrw: 680000, changeRate7d: null }
  }
  priceInsightClient.history = async id => { calls.push(id); return { series: [] } }
  const paint = () => h.paint(CatalogProductDetail, { listed: product,
    detail: { product, specification: { vramBytes: 8 * GIB }, attributions: [], sources: [] } })
  assert.match(text(paint()), /400,000원가격 판단 및 이력주요 제원/)
  assert.deepEqual(calls, [])
  const toggle = open => find(paint(), node => node.props?.className === 'catalog-trend')
    .props.onToggle({ currentTarget: { open } })
  toggle(true)
  paint()
  await settle()
  assert.deepEqual(calls, [product.id, product.id])
  assert.match(text(paint()), /현재 가격 판단 보류.*관측 3일.*668,760원/)
  assert.doesNotMatch(text(paint()), /좋은 가격|대기 권장/)
  toggle(false)
  assert.doesNotMatch(text(paint()), /668,760원/)
})

test('가격 판단과 이력은 어느 쪽이 실패해도 다른 결과를 유지하고 실패한 요청만 재시도한다', async () => {
  for (const failed of ['insight', 'history']) {
    const h = harness()
    const { PriceInsightSection } = h.load('features/catalog/PriceInsightSection.tsx')
    const calls = []
    const read = (kind, value) => async () => {
      const fail = kind === failed && !calls.includes(kind)
      calls.push(kind)
      if (fail) throw new Error('일시 오류')
      return value
    }
    const client = {
      insight: read('insight', { verdict: 'INSUFFICIENT_DATA', reason: 'NO_OBSERVATION', latest: null }),
      history: read('history', { series: [{ sourceName: 'DANAWA', externalId: '1', sourceUrl: 'https://example.org',
        saleSku: 'G5060-8V2C', saleUnit: 'PRODUCT', points: [{ observedAt: '2026-10-11T00:00:00Z',
          amountKrw: 668760, evidenceUrl: 'https://example.org/1' }] }] }),
    }
    const paint = () => h.paint(PriceInsightSection, { productId: 'gpu-1', client })
    paint()
    await settle()
    const label = failed === 'insight' ? '가격 판단' : '가격 이력'
    assert.match(text(paint()), failed === 'insight' ? /668,760원/ : /관측 기록 없음/)
    button(paint(), label + ' 다시 조회').props.onClick()
    paint()
    await settle()
    assert.deepEqual(calls, ['insight', 'history', failed])
    assert.doesNotMatch(text(paint()), /일시 오류/)
    assert.match(text(paint()), /668,760원/)
  }
})

test('추천 가격 이력은 선택한 교체 제품 하나만 조회하고 닫을 때 요청을 정리한다', () => {
  const h = harness()
  const { PlanChanges } = h.load('features/planner/PlanChanges.tsx')
  const { priceInsightClient } = h.load('features/catalog/priceInsightClient.ts')
  const calls = []
  for (const kind of ['insight', 'history']) priceInsightClient[kind] = (id, signal) => {
    calls.push({ id, signal })
    return new Promise(() => {})
  }
  const items = ['GPU', 'RAM'].map(kind => ({ kind, target: {},
    choice: { id: 'local-' + kind, name: 'Test ' + kind, priceKrw: 100000 } }))
  const plan = { items, totalKrw: 200000, budgetWon: 300000, option: 'BALANCED' }
  const paint = () => h.paint(PlanChanges, { parts: [], plan })
  const initial = text(paint())
  assert.deepEqual(calls, [])
  for (const { choice } of items) {
    byLabel(paint(), choice.name + ' 가격 이력').props.onClick()
    const modal = find(paint(), node => node.type === 'dialog')
    assert.match(text(modal), /가격 이력 불러오는 중/)
    assert.deepEqual(calls.map(call => call.id), [choice.id, choice.id])
    modal.props.onCancel({ preventDefault() {} })
    assert.equal(text(paint()), initial)
    assert.ok(calls.every(call => call.signal.aborted))
    calls.length = 0
  }
})
