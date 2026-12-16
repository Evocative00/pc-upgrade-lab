import assert from 'node:assert/strict'
import test from 'node:test'
import type { CompatibilityCheck } from '../src/features/builder/compatibility.ts'
import { buildCompatibilityGuide, type CompatibilityScope } from '../src/features/builder/compatibilityGuide.ts'
import { purchaseGuide, purchasePreview } from '../src/features/planner/purchaseChecks.ts'
import type { UpgradePlan } from '../src/features/planner/upgradeRecommendation.ts'

const plan: UpgradePlan = {
  option: 'BALANCED', totalKrw: 400_000, budgetWon: 500_000, reason: '', fullFixKrw: null, custom: false,
  items: [{
    kind: 'GPU', currentLabel: '기존 GPU', target: { minScore: 100, minVramGiB: null, needed: true },
    choice: { id: 'new', name: '교체 GPU', priceKrw: 400_000, score: 120, ratio: 2, vramGiB: 8, meetsTarget: true },
    meets: true, note: null,
  }],
}
const scope: CompatibilityScope = { missing: [], unlinked: [] }
const bios: CompatibilityCheck = {
  code: 'CPU_BIOS', status: 'NEEDS_CHECK', message: 'BIOS 버전 확인', affectedFields: ['cpuProductId', 'motherboardProductId'],
  requiredInformation: ['currentBiosVersion'],
}
const cable: CompatibilityCheck = {
  code: 'GPU_PSU_CONNECTORS', status: 'NEEDS_CHECK', message: '독립 케이블 수 확인',
  affectedFields: ['gpuProductId', 'psuProductId'], requiredInformation: ['independentGpuPowerCables'],
}

test('교체 부품을 앞에 두되 묶인 조치 건수와 검사 원문 순서는 보존한다', () => {
  const size = ['GPU_CASE_LENGTH', 'GPU_CASE_INSTALLATION'].map((code): CompatibilityCheck => ({
    code, status: 'NEEDS_CHECK', message: '그래픽카드 규격 확인', affectedFields: ['gpuProductId', 'caseProductId'],
    requiredInformation: ['caseInstallationConditions'],
  }))
  const checks = [bios, ...size, cable]
  const original = buildCompatibilityGuide({ status: 'done', result: { status: 'NEEDS_CHECK', checks } }, scope)
  const ordered = purchaseGuide(original, plan)
  assert.equal(original.actions[0].message, bios.message)
  assert.deepEqual(ordered.actions.map(item => item.message), [size[1].message, cable.message, bios.message])
  assert.equal(ordered.checks, checks)
  assert.deepEqual(purchasePreview(ordered), {
    title: '구매 전 확인', hint: '그래픽카드 장착 공간 · 보조전원 배선 등', link: '3건 보기',
  })
})

test('비호환이 확인 필요보다 우선하며, 교체 GPU와 충돌한 파워 출력 수치를 보존한다', () => {
  const checks: CompatibilityCheck[] = [
    { code: 'CPU_SOCKET', status: 'INCOMPATIBLE', message: '소켓 불일치', affectedFields: bios.affectedFields },
    cable,
    { code: 'GPU_PSU_WATTAGE', status: 'INCOMPATIBLE', affectedFields: cable.affectedFields,
      message: '파워 정격 650 W / 그래픽카드 제조사 최소 시스템 출력 700 W: 공표 최소 출력에 미달합니다.' },
  ]
  const original = buildCompatibilityGuide({ status: 'done', result: { status: 'INCOMPATIBLE', checks } }, scope)
  const ordered = purchaseGuide(original, plan)
  const preview = purchasePreview(ordered)
  assert.equal(preview.title, '비호환 2건')
  assert.equal(preview.hint, '파워 정격 650 W · 그래픽카드 최소 요구 출력 700 W')
  assert.equal(preview.hint, ordered.conflicts[0].message)
  assert.equal(ordered.actions[0].message, cable.message)
  assert.equal(purchaseGuide(original, { ...plan, items: [] }), original)
})

test('입력 대기와 미연결, 검사 중·실패를 구매 전 확인 건수로 세지 않는다', () => {
  for (const missing of [true, false]) {
    const guide = buildCompatibilityGuide({ status: 'done', result: { status: 'NEEDS_CHECK', checks: [cable] } },
      { missing: missing ? ['PSU'] : [], unlinked: missing ? [] : ['PSU'] })
    const preview = purchasePreview(purchaseGuide(guide, plan))
    assert.equal(preview.title, '입력 대기')
    assert.match(preview.hint, missing ? /파워.*입력/ : /파워.*연결/)
  }
  for (const state of [{ status: 'loading' }, { status: 'error', message: '서버 오류' }] as const) {
    const guide = buildCompatibilityGuide(state, scope)
    assert.equal(purchaseGuide(guide, plan), guide)
  }
})
