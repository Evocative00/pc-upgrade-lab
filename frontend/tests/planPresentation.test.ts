import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultGoal } from '../src/features/planner/plannerGoal.ts'
import { productTitle, resultVerdict } from '../src/features/planner/planPresentation.ts'

const game = { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'], targetFps: 60 } as const
const input: Parameters<typeof resultVerdict>[0] = {
  goal: { ...game, games: [...game.games] }, changed: ['GPU'], custom: false,
  performance: { tone: 'good', title: '목표 충족 예상', detail: '' },
  metric: { key: 'fps', label: '높음', game: game.games[0], before: '39~47fps', after: '68~83fps', verdict: 'MEETS' },
}

test('제품명 표시에서 GPU와 CPU의 제조사, 세부 모델, 용량을 버리지 않는다', () => {
  assert.deepEqual(productTitle('GPU', 'Sapphire PULSE Radeon RX 7600 8GB'), {
    model: 'Radeon RX 7600', variant: 'Sapphire PULSE · 8GB',
  })
  assert.deepEqual(productTitle('GPU', 'MSI GeForce RTX 4060 Ti VENTUS 2X OC'), {
    model: 'GeForce RTX 4060 Ti', variant: 'MSI · VENTUS 2X OC',
  })
  assert.deepEqual(productTitle('CPU', 'AMD Ryzen 7 9800X3D'), { model: 'Ryzen 7 9800X3D', variant: 'AMD' })
  assert.deepEqual(productTitle('GPU', '새로운 모델'), { model: '새로운 모델', variant: '' })
})

test('RAM 이름에 총용량과 개수가 제원대로 표기된 경우에만 제목과 규격을 나눈다', () => {
  const kit = { quantity: 2, capacityBytes: 16 * 1024 ** 3 }
  const name = 'G.SKILL Ripjaws V DDR4-3200 32GB (2x16GB)'
  assert.deepEqual(productTitle('RAM', name, kit), { model: 'G.SKILL Ripjaws V 32GB', variant: 'DDR4-3200 · 16GB × 2' })
  assert.deepEqual(productTitle('RAM', name, { quantity: 4, capacityBytes: 8 * 1024 ** 3 }), { model: name, variant: '' })
  assert.deepEqual(productTitle('RAM', name), { model: name, variant: '' })
})

test('성능이 충분해도 충돌과 확인 중인 화질에 따라 결론이 달라진다', () => {
  assert.equal(resultVerdict(input).highlight, '60 FPS')
  const conflict = resultVerdict({ ...input, conflict: 'GPU_PSU_WATTAGE' })
  assert.equal(conflict.tone, 'danger')
  assert.equal(conflict.highlight, '파워 출력')
  assert.equal(resultVerdict({ ...input, conflict: 'CPU_SOCKET' }).highlight, '부품 조합')
  for (const verdict of ['BELOW', 'BORDERLINE', null] as const) {
    assert.equal(resultVerdict({ ...input, metric: { ...input.metric!, verdict } }).highlight, '다른 화질')
  }
  assert.equal(resultVerdict({ ...input, performance: { ...input.performance, tone: 'caution' } }).highlight, '추가 확인')
})

test('검증된 예산 조정안을 사용자가 고른 교체안이나 현재 PC로 오인하지 않는다', () => {
  assert.equal(resultVerdict({ ...input, changed: [], extraBudget: 172590 }).highlight, '172,590원')
  assert.equal(resultVerdict({ ...input, changed: [] }).highlight, '지금 PC')
  const shortage = { ...input, changed: [], performance: { ...input.performance, tone: 'danger' as const } }
  assert.equal(resultVerdict(shortage).highlight, '자동 교체를 보류')
  assert.equal(resultVerdict({ ...shortage, custom: true }).lead, '지금 구성은 ')
})

test('작업 시간 범위가 양쪽 모두 짧아질 때만 내보내기 시간 단축으로 표시한다', () => {
  const metric = { ...input.metric!, game: undefined, kind: 'PREMIERE_EXPORT' as const, verdict: null }
  const partial = { ...input, goal: { ...input.goal, purpose: 'CREATION' as const, programs: ['Premiere Pro'] },
    performance: { tone: 'danger' as const, title: '목표 미달 예상', detail: 'RAM 부족' }, ramShortage: 16 }
  const after = (high: number) => resultVerdict({ ...partial, metric: {
    ...metric, seconds: { before: { low: 180, high: 360 }, after: { low: 120, high } },
  } })
  assert.equal(after(240).highlight, '메모리 16GB')
  assert.match(after(240).lead, /빨라져도/)
  assert.doesNotMatch(after(360).lead, /빨라져도/)
})
