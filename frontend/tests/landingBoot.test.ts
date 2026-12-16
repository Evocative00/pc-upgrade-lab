import assert from 'node:assert/strict'
import test from 'node:test'
import { bootTimeline, finalBootLines, hasSeenBoot, markBootSeen, progressCells, progressLine } from '../src/features/landing/bootScript.ts'
import { assembleSequence } from '../src/features/landing/landingAnimation.ts'
import { assemblyStepAt, heroCopyAt, assemblyChapters, accountName, providerLabel, virtualBuildSlots } from '../src/features/landing/landingContent.ts'

const lineText = (line: { tag: string; text: string; fill: string; empty: string; post: string }) => line.tag + line.text + line.fill + line.empty + line.post

test('진행률 바는 0%부터 100%까지 칸 수가 같고 빈 칸도 같은 문자다', () => {
  for (let n = 0; n <= progressCells; n++) {
    const line = progressLine(n)
    assert.equal(line.fill.length + line.empty.length, progressCells)
    assert.equal(line.fill + line.empty, '█'.repeat(progressCells))
  }
  assert.equal(progressLine(0).post, '] 0%')
  assert.equal(progressLine(progressCells).post, '] 100%')
  assert.equal(progressLine(99).fill.length, progressCells)
})

test('시작 연출은 전체 로그를 출력하고 1.5초 이내에 끝난다', () => {
  const { frames, finishDelay } = bootTimeline()
  const last = frames[frames.length - 1].lines
  assert.deepEqual(last.map(lineText), finalBootLines().map(lineText))
  assert.ok(frames.every((frame) => frame.delay > 0))
  assert.ok(finishDelay > 0)
  assert.ok(frames.reduce((sum, frame) => sum + frame.delay, finishDelay) <= 1500)
})

test('명령과 소개 문구는 한 글자씩 타이핑되고 [ OK ] 줄만 태그를 가진다', () => {
  const { frames } = bootTimeline()
  const texts = frames.map((frame) => frame.lines.map(lineText).join('\n'))
  assert.ok(texts.some((text) => text.endsWith('C:\\pc-upgrade-lab>pc')))
  assert.ok(texts.some((text) => text.endsWith('> 나만의 PC를,')))
  const tagged = finalBootLines().filter((line) => line.tag !== '')
  assert.deepEqual(tagged.map((line) => line.tag), ['[ OK ]', '[ OK ]', '[ OK ]'])
})

test('로딩 표시 여부는 세션 저장소에 남기고, 저장소 오류에도 화면을 막지 않는다', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  assert.equal(hasSeenBoot(storage), false)
  markBootSeen(storage)
  assert.equal(hasSeenBoot(storage), true)
  const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(hasSeenBoot(broken), false)
  assert.doesNotThrow(() => markBootSeen(broken))
  assert.equal(hasSeenBoot(null), false)
})

test('조립 구간은 왕복 시퀀스의 분해 → 조립 절반만 쓴다', () => {
  assert.deepEqual(assembleSequence([0, 1, 2, 2, 1, 0]), [2, 1, 0])
  assert.deepEqual(assembleSequence([0, 1, 2]), [2])
  assert.deepEqual(assembleSequence([]), [])
})

test('스크롤 진행도를 STEP 1~3으로 나눈다', () => {
  assert.equal(assemblyStepAt(0), 0)
  assert.equal(assemblyStepAt(0.33), 0)
  assert.equal(assemblyStepAt(0.34), 1)
  assert.equal(assemblyStepAt(0.66), 1)
  assert.equal(assemblyStepAt(0.67), 2)
  assert.equal(assemblyStepAt(1), 2)
  assert.equal(assemblyStepAt(Number.NaN), 0)
})

test('첫 화면 문구는 소개 → 진행도 → 전원 켜는 중 → 조립 완료 순으로 바뀐다', () => {
  assert.equal(assemblyChapters.length, 5)
  assert.deepEqual(heroCopyAt(0), { percent: 0, chapter: 0, phase: 'intro' })
  assert.equal(heroCopyAt(1).phase, 'intro')
  assert.equal(heroCopyAt(2).phase, 'progress')
  assert.equal(heroCopyAt(19.9).chapter, 0)
  assert.equal(heroCopyAt(20).chapter, 1)
  assert.equal(heroCopyAt(99.9).chapter, 4)
  assert.equal(heroCopyAt(100).chapter, 4)
  assert.equal(heroCopyAt(57.8).percent, 57)
  assert.equal(heroCopyAt(102).percent, 100)
  assert.equal(heroCopyAt(102.9).phase, 'progress')
  assert.equal(heroCopyAt(103).phase, 'power')
  assert.equal(heroCopyAt(110.5).phase, 'power')
  assert.equal(heroCopyAt(111).phase, 'final')
  assert.deepEqual(heroCopyAt(500), heroCopyAt(120))
  assert.deepEqual(heroCopyAt(Number.NaN), heroCopyAt(0))
})

test('회원 표시와 가상 조립 예시는 확인이 필요한 규격과 검사 범위 밖 항목을 구분한다', () => {
  assert.equal(providerLabel('google'), 'Google 계정')
  assert.equal(providerLabel('KAKAO'), '카카오 계정')
  assert.equal(providerLabel('github'), 'github 계정')
  assert.equal(accountName(' 김민준 '), '김민준')
  assert.equal(accountName('  '), '내 계정')
  assert.deepEqual(virtualBuildSlots.filter((row) => row.status === 'needs-check').map((row) => row.slot), ['파워'])
  assert.deepEqual(virtualBuildSlots.filter((row) => row.action === '교체').map((row) => row.slot), ['그래픽카드'])
  assert.equal(virtualBuildSlots.find(row => row.slot === '파워')?.action, '재검토')
  assert.deepEqual(virtualBuildSlots.filter((row) => row.status === 'outside-scope').map((row) => row.slot), ['CPU 쿨러', 'SSD'])
})
