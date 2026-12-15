import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

// 실제 TSX 이벤트를 실행한다. 서버·카탈로그·수집기만 대체하고 화면별 훅 상태와
// 자식 컴포넌트의 마운트/정리를 유지해 목록 이동과 검사 결과 보존을 확인한다.
const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url))
const GIB = 1024 ** 3

test('추천 행에 서버가 구분한 가격 종류와 한국 관측일 또는 추정 근거가 표시된다', () => {
  const h = harness()
  const { PriceLine } = h.load('features/planner/UpgradeRecommendationPanel.tsx')
  const product = { priceKrw: 200000, priceSource: '판매처 예시', priceUrl: 'https://example.com/product' }
  const current = text(h.paint(PriceLine, { product: { ...product, priceKind: 'CURRENT' } }))
  const stale = text(h.paint(PriceLine, { product: { ...product, priceKind: 'STALE', observedAt: '2026-10-10T23:00:00Z' } }))
  const past = text(h.paint(PriceLine, { product: { ...product, priceKind: 'PAST', observedAt: '2026-10-11T00:00:00Z' } }))
  const estimate = text(h.paint(PriceLine, { product: { ...product, priceKind: 'ESTIMATE', estimateBasis: 'LAUNCH_PRICE' } }))
  assert.match(current, /현재가 · 관측일 미상 · 판매처 예시/)
  assert.match(stale, /48시간 경과 판매가 · 2026-10-11 관측 · 판매처 예시/)
  assert.match(past, /지난 판매가 · 2026-10-11 관측 · 판매처 예시/)
  assert.match(estimate, /참고 추정가 · 출시가/)
  assert.doesNotMatch(estimate, /판매처 예시/)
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
  assert.match(text(render), /GPU 렌더 점수 약 8\.7배/)
  assert.match(text(render), /GPU 약 5~9초/)
  assert.match(text(find(render, node => node.props?.['aria-checked'] === true)), /RTX 5060/)
  const video = paint('Premiere Pro')
  assert.match(text(video), /GPU 상대 점수 약 4\.2배/)
  assert.match(text(find(video, node => node.props?.['aria-checked'] === true)), /RX 7700 XT/)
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
  assert.match(text(tree), /예상 컴파일 처리량 약 1\.8배/)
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
  assert.equal(elements(tree).some((item) => item.props?.role === 'radio'), false)
  ready = true
  button(tree, '다시 조회').props.onClick()
  h.paint(UpgradePlanner, props)
  await settle()
  tree = h.paint(UpgradePlanner, props)
  assert.match(text(tree), /세 가지 안의 교체 부품이 같습니다/)
  const radios = elements(tree).filter((item) => item.props?.role === 'radio')
  assert.deepEqual(radios.map((item) => item.props.tabIndex), [-1, 0, -1])
  for (const radio of radios) {
    assert.match(text(radio), /^(가성비|추천|최고 성능).*₩400,000/)
  }
  assert.match(text(find(tree, (item) => item.props?.['aria-label'] === '선택한 플랜 요약')), /₩400,000/)
  let focused, prevented = false
  radios[1].props.onKeyDown({ key: 'ArrowRight', preventDefault() { prevented = true },
    currentTarget: { parentElement: { querySelectorAll() { return radios.map((_, i) => ({ focus() { focused = i } })) } } } })
  assert.equal(focused, 2)
  assert.ok(prevented)
  tree = h.paint(UpgradePlanner, props)
  assert.match(text(find(tree, (item) => item.props?.role === 'radio' && item.props['aria-checked'])), /^최고 성능/)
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
  assert.match(summary(tree), /₩668,760.*목표 충족 예상/)
  const selected = find(tree, node => node.props?.role === 'radio' && node.props['aria-checked'])
  assert.match(text(selected), /^추천.*RTX 5060/)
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
  assert.match(summary(tree), /교체 없음.*자동 교체를 보류/)
  const swap = find(tree, node => node.props?.['aria-label'] === '그래픽카드 변경')
  swap.props.onChange({ target: { value: 'rx7600' } })
  assert.match(summary(paint()), /₩493,440.*추가 확인 필요/)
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
  assert.match(summary(tree), /₩644,590.*목표 충족 예상/)
  const swap = find(tree, node => node.props?.['aria-label'] === '그래픽카드 변경')
  assert.equal(swap.props.value, 'gpu3060')
  const keep = find(swap, node => node.type === 'option' && text(node) === '지금 부품 유지')
  swap.props.onChange({ target: { value: keep.props.value } })
  const manual = paint()
  assert.match(summary(manual), /₩172,000.*추가 확인 필요/)
  button(manual, '추천대로 되돌리기').props.onClick()
  assert.match(summary(paint()), /₩644,590.*목표 충족 예상/)
  assert.equal(calls.length, 2)
})

test('지원 게임의 목표 경계와 호환성 검사 재시도는 추천 상품을 유지한다', async () => {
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
  assert.match(summary(tree), /목표 경계/)
  assert.doesNotMatch(summary(tree), /목표 미달/)
  assert.match(summary(tree), /검사 실패/)
  const before = h.calls.length
  compatibility.useCompatibility = () => ({ status: 'loading' })
  button(tree, '호환성 다시 검사').props.onClick()
  tree = h.paint(UpgradePlanner, props)
  assert.match(summary(tree), /검사 중/)
  assert.match(summary(tree), /₩400,000/)
  assert.equal(h.calls.length, before)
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
  let tree = h.paint(UpgradePlanner, props)
  const selected = find(tree, (node) => node.props?.role === 'radio' && node.props['aria-checked'])
  assert.match(text(selected), /직접 수정.*현재 구성 유지/)
  assert.doesNotMatch(text(selected), /₩400,000/)
  selected.props.onClick()
  tree = h.paint(UpgradePlanner, props)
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
  assert.match(text(tree), /현재 구성 진단/)
  await Promise.resolve()
  assert.deepEqual(h.calls.map((call) => call.type), ['CPU', 'GPU'])
  button(tree, '추천 플랜 보기 →').props.onClick()
  assert.match(text(h.paint(UpgradePlanner, props)), /제품과 가격을 불러오는 중/)
  release()
  await new Promise(setImmediate)
  tree = h.paint(UpgradePlanner, props)
  for (const label of ['가성비', '최고 성능', '추천']) {
    find(tree, (node) => node.props?.role === 'radio' && text(node).startsWith(label)).props.onClick()
    tree = h.paint(UpgradePlanner, props)
    assert.ok(text(find(tree, (node) => node.props?.role === 'radio' && node.props['aria-checked'])).startsWith(label))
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

test('혼합 가격의 재확인 금액은 현재가를 빼고, 펼치면 전체 합계의 근거가 표시된다', () => {
  const h = harness()
  const { PlanSummary } = h.load('features/planner/PlanSummary.tsx')
  const { summarizeReplacementCompatibility } = h.load('features/planner/planCompatibility.ts')
  const props = {
    label: '기본안', costLabel: '교체 비용', budgetWon: 1200000, totalKrw: 1188860,
    products: [{ priceKind: 'STALE', priceKrw: 668860 }, { priceKind: 'CURRENT', priceKrw: 120000 },
      { priceKind: 'PAST', priceKrw: 400000 }],
    performance: { tone: 'good', title: '사양 기준 충족', detail: '제원 충족' },
    compat: summarizeReplacementCompatibility([], [], { status: 'idle' }),
  }
  const paint = () => h.paint(PlanSummary, props)
  let tree = paint()
  const disclosure = (root) => find(root, (item) => item.props?.['aria-controls'])
  assert.equal(disclosure(tree).props['aria-expanded'], false)
  assert.match(text(disclosure(tree)), /구매가 재확인 2개 · ₩1,068,860/)
  disclosure(tree).props.onClick()
  tree = paint()
  const breakdown = find(tree, (item) => item.props?.id === disclosure(tree).props['aria-controls'])
  assert.equal(breakdown.props.hidden, false)
  assert.match(text(breakdown), /현재가 1개 ₩120,000.*48시간 경과 판매가 1개 ₩668,860.*지난 판매가 1개 ₩400,000/)
  assert.match(text(tree), /₩1,188,860.*예산 잔액 ₩11,140/)
  disclosure(tree).props.onClick()
  assert.equal(disclosure(paint()).props['aria-expanded'], false)
})

test('교체안의 성능이 충분해도 비호환이면 같은 조합의 모든 비교 카드에 경고를 표시한다', async () => {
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
  assert.match(text(summary), /부품 변경 후 재평가 필요.*비호환 1건.*지원하지 않는 CPU/)
  const radios = elements(tree).filter((item) => item.props?.role === 'radio')
  assert.equal(radios.length, 3)
  for (const choice of radios) assert.match(text(choice), /비호환 · 부품 변경 필요/)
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
  assert.match(text(tree), /현재가 기준 · 예산 잔액 ₩373,920/)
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
  saleAmount = () => 939_000, onBackToPc = () => {} }) {
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async (type) => {
    if (type !== 'RAM') return catalogWithCpu(type)
    const sample = catalogWithCpu('CPU').items[0]
    const sale = { ...sample, type, manufacturer: '판매처', modelName: 'DDR5 32GB', id: 'sale',
      currentPrice: noPrice ? null : { ...sample.currentPrice, amountKrw: saleAmount() } }
    const reference = { ...sale, id: 'ref', manufacturer: '참고', currentPrice: null,
      referenceEstimate: noPrice ? null : { amountKrw: 919_000, moduleCount: 2 } }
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
  assert.match(text(tree), /확인한 기준은 현재 구성으로 충족합니다/)
  assert.match(text(tree), /Premiere Pro · RAM·VRAM 기준 충족/)
  assert.match(text(tree), /RAM 16GB · VRAM 4GB/)
  assert.doesNotMatch(text(tree), /확인 필요: CPU|상품 정보가 부족|제품과 가격을 불러오는 중/)
  button(tree, '추가 성능 향상 비교').props.onClick()
  paint()
  paint()
  await settle()
  assert.deepEqual(calls.map((call) => call.type), ['CPU', 'GPU'])
  button(paint(), '현재 구성 유지').props.onClick()
  assert.match(text(paint()), /확인한 기준은 현재 구성으로 충족합니다/)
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
  const { paint, calls, store, stateKey, load, goal } = premierePlanner({ ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }) })
  const { isPlanOption } = load('features/planner/upgradeRecommendation.ts')
  const { isString } = load('lib/pageState.ts')
  const budget = () => store.read(`${stateKey}budgetText`, '', isString)
  const option = () => store.read(`${stateKey}planOption`, null, isPlanOption)
  const selected = (tree) => text(find(tree, (item) => item.props?.role === 'radio' && item.props['aria-checked']))
  const initialGoal = goal()
  store.write(`${stateKey}planOption`, 'VALUE', 'BALANCED', isPlanOption)
  store.write(`${stateKey}budgetText`, '920000', '', isString)
  paint()
  await settle()
  const initial = paint()
  assert.match(selected(initial), /^가성비/)
  assert.doesNotMatch(text(initial), /편집 FHD 적용/)
  clickRecovery(initial, '₩939,000으로 다시 추천')
  const changed = paint()
  assert.match(selected(changed), /^추천/)
  assert.equal(option(), 'BALANCED')
  assert.equal(budget(), '939000')
  assert.deepEqual(goal(), { ...initialGoal, budgetWon: 939_000 })
  const summary = text(find(changed, (item) => item.props?.['aria-label'] === '선택한 플랜 요약'))
  assert.match(summary, /₩939,000/)
  assert.match(summary, /16GB → 32GB/)
  clickRecovery(changed, '이전 조건으로 복원')
  const restored = paint()
  assert.match(selected(restored), /^가성비/)
  assert.match(text(restored), /₩19,000 부족/)
  assert.equal(option(), 'VALUE')
  assert.equal(budget(), '920000')
  assert.deepEqual(goal(), initialGoal)
  await settle()
  assert.deepEqual(calls.map((call) => call.type), ['RAM'])
})

test('추천 복구로 편집 목표를 FHD로 낮추면 현재 구성을 유지하고 4K로 복원하면 다시 조회한 가격을 쓴다', async () => {
  let price = 5_010_000
  const { paint, calls, goal } = premierePlanner({
    ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }), budgetWon: 200_000, saleAmount: () => price,
  })
  const original = goal()
  paint()
  await settle()
  const initial = paint()
  assert.doesNotMatch(text(initial), /으로 다시 추천/)
  clickRecovery(initial, '편집 FHD 적용')
  const maintained = paint()
  assert.deepEqual(goal(), { ...original, videoResolution: 'FHD' })
  assert.match(text(maintained), /확인한 기준은 현재 구성으로 충족합니다/)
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
  assert.match(summary, /₩180,000/)
  assert.match(summary, /16GB → 32GB/)
  assert.doesNotMatch(text(restored), /이전 조건으로 복원|편집 FHD 적용/)
})

test('추천 복구에서 가격 누락은 재조회하고 DDR 정보 누락은 내 PC 확인으로 연결한다', async () => {
  for (const noPrice of [true, false]) {
    let visits = 0
    const { paint, calls } = premierePlanner({ ram: part('RAM', noPrice ? 'DDR5' : '미상', { capacityBytes: 16 * GIB }),
      noPrice, onBackToPc: () => { visits++ } })
    paint()
    await settle()
    const tree = paint()
    assert.doesNotMatch(text(tree), /으로 다시 추천|편집 FHD 적용|참고 추정가까지 비교/)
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
    assert.equal(button(initial, '관측가 우선으로 복원').props.disabled, true)
    clickRecovery(initial, '추천대로 되돌리기')
    const restored = paint()
    assert.deepEqual(store.read(key, {}, isPlanOverrides), {})
    assert.doesNotMatch(text(restored), /추천대로 되돌리기/)
    assert.match(text(restored), /내 PC 정보 확인/)
    clickRecovery(restored, '관측가 우선으로 복원')
    assert.equal(store.read(`${stateKey}includeEstimates`, true, isBoolean), false)
    assert.deepEqual(calls.map((call) => call.type), ['RAM'])
  })
}

test('추정가 전환은 현재 상품 목록에서 예산 내 조합을 다시 계산하고 복원한다', async () => {
  const { paint, calls } = premierePlanner({ ram: part('RAM', '미상', { capacityBytes: 16 * GIB, smbiosMemoryType: 34 }) })
  paint()
  await settle()
  const initial = paint()
  assert.match(text(initial), /₩19,000 부족/)
  assert.match(text(find(initial, (item) => item.props?.['aria-label'] === '추천 조건 안내')), /₩919,000/)
  const summary = (tree) => text(find(tree, (item) => item.props?.['aria-label'] === '선택한 플랜 요약'))
  assert.match(summary(initial), /교체 없음/)
  clickRecovery(initial, '참고 추정가까지 비교')
  const expanded = paint()
  assert.match(summary(expanded), /₩919,000/)
  assert.match(summary(expanded), /16GB → 32GB/)
  assert.match(summary(expanded), /참고 추정가 포함/)
  clickRecovery(expanded, '관측가 우선으로 복원')
  assert.match(summary(paint()), /교체 없음/)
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
  realPlanner = false, realCatalog = false, storageValues = new Map(), initialHash = '#/pcs/new',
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
    useId: () => `id-${active.id}-${active.index++}`,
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
    'catalogClient.ts': { catalogClient: { get: getCatalog, async search(type, keyword, options) {
      calls.push({ type, keyword, page: options.page })
      return searchCatalog(type, keyword, options)
    } } },
    'catalogModelClient.ts': { catalogModelClient: { async search(type, keyword, options) {
      calls.push({ type, keyword, page: options.page })
      return searchModels(type, keyword, options)
    } } },
    'useCompatibility.ts': { useCompatibility: () => ({ status: 'idle' }) },
    'PcBuilder.tsx': { PcBuilder: () => null },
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
function part(type, displayName, specs = {}, quantity = 1) {
  return { type, displayName, rawName: null, specs, quantity, source: 'MANUAL', catalogProductId: null, matchStatus: 'UNMATCHED' }
}
const savedPc = { id: 1, name: '남아 있는 PC', createdAt: '2026-10-13', updatedAt: '2026-10-13' }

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
  button(paint(), '모델만 확인으로 찾기').props.onClick()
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
  const cpu = tree => find(tree, node => node.type === 'select' && node.props['aria-label'] === 'CPU 변경')
  const summary = app => text(find(paint(app), node => node.props?.['aria-label'] === '선택한 플랜 요약'))
  const radio = (tree, label) => find(tree, node => node.props?.role === 'radio' && text(node).startsWith(label))
  const select = (tree, label) => radio(tree, label).props.onClick()
  paint(h)
  await settle()
  cpu(paint(h)).props.onChange({ target: { value: 'KEEP' } })
  select(paint(h), '최고 성능')
  assert.match(summary(h), /₩400,000/)
  cpu(paint(h)).props.onChange({ target: { value: 'KEEP' } })
  select(paint(h), '가성비')
  assert.match(summary(h), /₩400,000/)
  assert.deepEqual(h.calls.map(call => call.type), ['CPU', 'GPU'])

  const fresh = harness({ ...options, storageValues: h.storageValues })
  paint(fresh)
  await settle()
  for (const label of ['추천', '최고 성능']) {
    const inactive = radio(paint(fresh), label)
    assert.equal(inactive.props['aria-checked'], false)
    assert.match(text(inactive), /직접 수정/)
    assert.doesNotMatch(text(inactive), /₩400,000/)
  }
  select(paint(fresh), '추천')
  assert.match(summary(fresh), /교체 없음/)
  button(paint(fresh), '추천대로 되돌리기').props.onClick()
  assert.match(summary(fresh), /₩400,000/)
  select(paint(fresh), '최고 성능')
  assert.match(summary(fresh), /교체 없음/)
  select(paint(fresh), '추천')
  assert.match(summary(fresh), /₩400,000/)
})

test('추천 복구로 예산을 조정하면 다른 플랜에 보관한 직접 선택이 새 추천이나 이전 조건에 끼어들지 않는다', async () => {
  const { paint, calls } = premierePlanner({ ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }) })
  const select = label => find(paint(), node => node.props?.role === 'radio' && text(node).startsWith(label)).props.onClick()
  const summary = () => text(find(paint(), node => node.props?.['aria-label'] === '선택한 플랜 요약'))
  paint()
  await settle()
  select('최고 성능')
  assert.match(summary(), /₩939,000/)
  const ram = find(paint(), node => node.type === 'select' && node.props['aria-label'] === '메모리 변경')
  ram.props.onChange({ target: { value: 'KEEP' } })
  assert.match(summary(), /교체 없음/)
  select('가성비')
  clickRecovery(paint(), '₩939,000으로 다시 추천')
  assert.match(summary(), /₩939,000/)
  select('최고 성능')
  assert.match(summary(), /₩939,000/)
  clickRecovery(paint(), '이전 조건으로 복원')
  select('최고 성능')
  assert.match(summary(), /₩939,000/)
  assert.deepEqual(calls.map(call => call.type), ['RAM'])
})

test('참고 추정가 적용은 비활성 추천 안의 직접 선택이 아니라 미리 계산한 가격을 사용한다', async () => {
  const { paint, calls } = premierePlanner({ ram: part('RAM', 'DDR5', { capacityBytes: 16 * GIB }) })
  const summary = () => text(find(paint(), node => node.props?.['aria-label'] === '선택한 플랜 요약'))
  paint()
  await settle()
  const ram = find(paint(), node => node.type === 'select' && node.props['aria-label'] === '메모리 변경')
  ram.props.onChange({ target: { value: 'sale' } })
  assert.match(summary(), /₩939,000/)
  find(paint(), node => node.props?.role === 'radio' && text(node).startsWith('가성비')).props.onClick()
  const parked = find(paint(), node => node.props?.role === 'radio' && text(node).startsWith('추천'))
  assert.match(text(parked), /직접 수정.*₩939,000/)
  clickRecovery(paint(), '참고 추정가까지 비교')
  assert.match(summary(), /₩919,000/)
  clickRecovery(paint(), '관측가 우선으로 복원')
  assert.match(summary(), /교체 없음/)
  assert.deepEqual(calls.map(call => call.type), ['RAM'])
})

// 세 플랜에 서로 다른 GPU를 배정해 비교 기준만 바꿨을 때 가격·부품·순서가 유지되는지 확인한다.
async function gameComparisonPlanner() {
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
  const h = harness({ realPlanner: true, initialHash: '#/upgrade/pcs/1?step=4', searchCatalog: async type => {
    const items = type === 'GPU' ? cards : type === 'RAM' ? [ram] : []
    return { items, page: 0, size: 100, totalElements: items.length, totalPages: 1, attributions: [],
      specifications: Object.fromEntries(items.map(item => [item.id, item.spec])) }
  } })
  const { UpgradePlanner } = h.load('features/planner/UpgradePlanner.tsx')
  const { defaultGoal, isUpgradeGoal } = h.load('features/planner/plannerGoal.ts')
  const goal = { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077', '배틀그라운드'] }
  h.load('lib/pageState.ts').pageStateStore().write('pc:1:goal', goal, defaultGoal, isUpgradeGoal)
  const parts = [part('CPU', 'Core i7-12700', { cores: 12 }), part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GIB }),
    part('RAM', 'DDR4', { capacityBytes: 4 * GIB }, 2)]
  const props = { stateKey: 'pc:1:', pcName: '게임 PC', parts, onBackToPc() {} }
  const paint = () => h.paint(UpgradePlanner, props)
  const choices = tree => elements(tree).filter(node => node.props?.role === 'radio')
  const summary = tree => text(find(tree, node => node.props?.['aria-label'] === '선택한 플랜 요약'))
  paint()
  await settle()
  return { h, paint, parts, cards, choices, summary }
}

test('플랜 비교 기준을 바꾸면 모든 안과 요약이 같은 화질로 바뀌고 다른 안을 골라도 기준과 순위가 유지된다', async () => {
  const { h, paint, parts, cards, choices, summary } = await gameComparisonPlanner()
  const { estimateGameFrames, frameText } = h.load('features/planner/frameEstimate.ts')
  const criterion = tree => find(tree, node => node.type === 'select' && node.props['aria-label'] === '플랜 비교 기준')
  const check = (tree, game, quality, index, selected) => {
    const select = criterion(tree)
    const option = find(select, node => node.type === 'option' && node.props.value === select.props.value)
    assert.equal(text(option), `${game} · FHD · ${quality}`)
    const fps = pc => frameText(estimateGameFrames(pc, game, 'FHD', 60)[index])
    const rows = choices(tree)
    assert.equal(rows.length, 3)
    assert.equal(rows.findIndex(row => row.props['aria-checked']), selected)
    rows.forEach((row, i) => {
      const after = fps([parts[0], part('GPU', cards[i].modelName, cards[i].spec)])
      assert.ok(text(row).startsWith(['가성비', '추천', '최고 성능'][i]))
      assert.ok(text(row).includes(['₩410,000', '₩780,000', '₩1,100,000'][i]))
      assert.ok(text(row).includes(cards[i].modelName))
      assert.ok(text(row).includes(after))
      if (selected === i) {
        assert.ok(summary(tree).includes(text(option)))
        assert.ok(summary(tree).includes(fps(parts)))
        assert.ok(summary(tree).includes(after))
      }
    })
  }
  let tree = paint()
  check(tree, '사이버펑크 2077', '높음', 1, 1)
  const select = criterion(tree)
  const pubg = find(select, node => node.type === 'option' && text(node).startsWith('배틀그라운드'))
  select.props.onChange({ target: { value: pubg.props.value } })
  tree = paint()
  check(tree, '배틀그라운드', '높음 수준', 0, 1)
  choices(tree)[2].props.onClick()
  check(paint(), '배틀그라운드', '높음 수준', 0, 2)
  assert.deepEqual(h.calls.map(call => call.type).sort(), ['GPU', 'RAM'])
})

test('메모리 두 장의 교체 내역에 모듈별 용량과 총량을 표시하고 변경 선택기는 하나만 제공한다', async () => {
  const { paint } = await gameComparisonPlanner()
  const tree = paint()
  const changes = find(tree, node => node.props?.['aria-label'] === '선택한 플랜 교체 내역')
  assert.match(text(changes), /4GB × 2 · 총 8GB.*DDR4-2666 16GB.*₩100,000/)
  const controls = elements(tree).filter(node => node.type === 'select' && node.props['aria-label'] === '메모리 변경')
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
  assert.match(changes(known), /4GB \+ 4GB · 총 8GB.*듀얼 키트 · 총 16GB · 목표까지 16GB 부족/)
  assert.match(changes(part('RAM', '추가 메모리')), /추가 메모리 · 총용량 미확인/)
})

test('비호환 게임 플랜에는 FPS 범위와 목표 충족 문구를 숨기고 다른 구성의 예상치는 유지한다', async () => {
  const { h, paint, choices, summary } = await gameComparisonPlanner()
  const compatibility = h.load('features/builder/useCompatibility.ts')
  compatibility.useCompatibility = () => ({ status: 'done', result: { status: 'INCOMPATIBLE', checks: [
    { code: 'GPU_CASE_LENGTH', status: 'INCOMPATIBLE', message: '그래픽카드가 케이스보다 깁니다.',
      affectedFields: ['gpuProductId', 'caseProductId'] },
  ] } })
  const tree = paint()
  assert.match(summary(tree), /부품 변경 후 재평가 필요.*비호환 1건/)
  assert.doesNotMatch(summary(tree), /목표 충족 예상|\d+\s*fps/i)
  const [value, selected, best] = choices(tree)
  const hasRange = row => elements(row).some(node => node.props?.className === 'plan-fps-axis')
  assert.match(text(selected), /비호환 · 부품 변경 필요/)
  assert.doesNotMatch(text(selected), /목표 충족 예상|\d+\s*fps/i)
  assert.equal(hasRange(selected), false)
  for (const row of [value, best]) {
    assert.match(text(row), /\d+fps/i)
    assert.equal(hasRange(row), true)
  }
})
