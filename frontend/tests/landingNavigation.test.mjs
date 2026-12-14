import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url))

// 실제 TSX의 마운트 효과와 모드 전환을 실행한다. 브라우저·이미지 요청·타이머만 대체한다.
function harness({ width = 1440, reduced = false } = {}) {
  const hooks = [], pending = [], modules = new Map(), images = [], timers = []
  let index = 0
  function effect(callback, deps) {
    const at = index++, previous = hooks[at]
    if (!previous || !deps || deps.some((value, i) => value !== previous.deps[i])) {
      pending.push(() => { previous?.cleanup?.(); hooks[at] = { deps, cleanup: callback() } })
    }
  }
  const react = {
    useState(initial) {
      const at = index++
      if (!(at in hooks)) hooks[at] = typeof initial === 'function' ? initial() : initial
      return [hooks[at], (next) => { hooks[at] = typeof next === 'function' ? next(hooks[at]) : next }]
    },
    useRef(initial) { const at = index++; return hooks[at] ??= { current: initial } },
    useCallback: (callback) => callback,
    useEffect: effect,
    useLayoutEffect: effect,
  }
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' }
  const window = {
    matchMedia: (query) => ({ matches: query.includes('max-width') ? width <= 640 : query.includes('reduced-motion') && reduced,
      addEventListener() {}, removeEventListener() {} }),
    setTimeout: (callback, delay) => timers.push({ callback, delay }),
    clearTimeout(id) { timers[id - 1] = null },
    addEventListener() {}, removeEventListener() {},
  }
  class Image { set src(value) { images.push(value) } }
  function load(relative) {
    const filename = path.resolve(sourceRoot, relative)
    if (modules.has(filename)) return modules.get(filename).exports
    if (filename.endsWith('LandingAccount.tsx')) return { LandingAccount: () => null }
    const module = { exports: {} }
    modules.set(filename, module)
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText
    const require = (specifier) => {
      if (specifier === 'react') return react
      if (specifier === 'react/jsx-runtime') return jsx
      if (specifier.endsWith('.css')) return {}
      return load(path.resolve(path.dirname(filename), specifier))
    }
    new Function('require', 'module', 'exports', 'window', 'Image', 'fetch', code)(
      require, module, module.exports, window, Image, async () => ({ ok: false }),
    )
    return module.exports
  }
  return {
    load, images, timers,
    render(Component, props = {}) {
      index = 0
      const tree = Component(props)
      pending.splice(0).forEach((run) => run())
      return tree
    },
    dispose() { hooks.forEach((hook) => hook?.cleanup?.()) },
  }
}

function elements(node) {
  if (node == null || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(elements)
  return [node, ...elements(node.props?.children)]
}

for (const width of [320, 375, 640, 641, 1440]) {
  test(`시작 화면 ${width}px에서 모바일은 이미지 미리받기를 생략하고 데스크톱은 유지한다`, () => {
    const h = harness({ width })
    let completed = 0
    h.render(h.load('features/landing/BootScreen.tsx').BootScreen, { onDone() { completed++ } })
    assert.equal(completed, width <= 640 ? 1 : 0)
    assert.deepEqual(h.images, width <= 640 ? [] : ['/pc-assembly/intro-desktop-hd.webp'])
    h.dispose()
  })
}

test('동작 줄이기 데스크톱은 완성 장면을 미리 받고 기다리지 않는다', () => {
  const h = harness({ reduced: true })
  let completed = 0
  h.render(h.load('features/landing/BootScreen.tsx').BootScreen, { onDone() { completed++ } })
  assert.deepEqual(h.images, ['/pc-assembly/finished-desktop-hd.webp'])
  assert.equal(completed, 1)
  assert.equal(h.timers.length, 0)
  h.dispose()
})

test('터미널은 카운트다운 없이 자동으로 넘어가며 건너뛰기와 겹쳐도 한 번만 진입한다', () => {
  for (const skip of [true, false]) {
    const h = harness()
    let completed = 0
    const boot = h.render(h.load('features/landing/BootScreen.tsx').BootScreen, { onDone() { completed++ } })
    if (skip) elements(boot).find((node) => node.type === 'button').props.onClick()
    assert.equal(completed, skip ? 1 : 0)
    for (const timer of h.timers) if (timer && timer.delay <= 1500) timer.callback()
    assert.equal(completed, 1)
    h.dispose()
  }
})

test('모바일 랜딩은 조립 컴포넌트를 마운트하지 않고 구성 시작 화면을 바로 제공한다', () => {
  const h = harness({ width: 375 })
  const tree = h.render(h.load('features/landing/LandingPage.tsx').LandingPage, { theme: 'dark', toggleTheme() {} })
  assert.ok(elements(tree).some((node) => node.props?.className === 'hero-compact'))
  assert.equal(elements(tree).some((node) => node.type?.name === 'PcAssemblyScroll'), false)
  assert.deepEqual(h.images, [])
  h.dispose()
})

test('PC 첫 문구부터 조립 중과 완료 후까지 진단 링크가 유지되고 조립 버튼은 시작과 끝을 오간다', () => {
  const h = harness()
  let toggles = 0
  const tree = h.render(h.load('features/landing/LandingPage.tsx').LandingPage, {
    theme: 'light', toggleTheme() { toggles++ },
  })
  assert.equal(tree.props['data-theme'], 'light')
  elements(tree).find((node) => node.props?.className === 'landing-theme').props.onClick()
  assert.equal(toggles, 1)
  const { Copy } = elements(tree).find((node) => node.type?.name === 'PcAssemblyScroll').props
  const targets = []
  const positions = [0, 1, 2, 60, 100, 103, 106, 110, 110.5, 111, 120]
  for (const percent of positions) {
    const nodes = elements(h.render(Copy, { percent, scrollAssembly: (start) => targets.push(start) }))
    const visible = nodes.filter((node) => node.props?.style?.['--reveal'] > 0)
    assert.equal(visible.length, 1)
    const link = nodes.find((node) => node.type?.name === 'DiagnosisLink')
    assert.equal(link.type().props.href, '#/pcs/new')
    const scroll = nodes.find((node) => node.props?.className === 'hero-copy__scroll')
    assert.equal(scroll.props.children[0], percent >= 111 ? '처음으로' : '조립 보기')
    scroll.props.onClick()
  }
  assert.deepEqual(targets, positions.map(percent => percent >= 111))
  for (const [playbackState, label] of [['playing', '일시 정지'], ['paused', '계속 보기']]) {
    const nodes = elements(h.render(Copy, { percent: 60, playbackState, scrollAssembly() {} }))
    const control = nodes.find(node => node.props?.className === 'hero-copy__scroll')
    assert.equal(control.props.children[0], label)
  }
  h.dispose()
})

test('동작 줄이기는 완성 장면을 바로 보여 주고 명시적으로 선택했을 때만 애니메이션으로 전환한다', () => {
  const h = harness({ reduced: true })
  const { PcAssemblyScroll } = h.load('features/landing/PcAssemblyScroll.tsx')
  const props = { scrollRoot: { current: null }, Copy: () => null }
  const copy = (tree) => elements(tree).find((node) => node.type === props.Copy).props
  let tree = h.render(PcAssemblyScroll, props)
  assert.equal(copy(tree).percent, 120)
  assert.equal(copy(tree).scrollAssembly, undefined)
  assert.ok(elements(tree).some((node) => node.type === 'img' && node.props.alt === '조립이 끝난 PC'
    && node.props.src === '/pc-assembly/finished-desktop-hd.webp'))
  assert.equal(elements(tree).some((node) => node.type === 'canvas'), false)
  elements(tree).find((node) => node.type === 'button' && node.props.children === '조립 애니메이션 보기').props.onClick()
  tree = h.render(PcAssemblyScroll, props)
  assert.ok(elements(tree).some((node) => node.type === 'canvas'))
  assert.equal(copy(tree).percent, 0)
  assert.equal(typeof copy(tree).scrollAssembly, 'function')
  elements(tree).find((node) => node.type === 'button' && node.props.children === '정지 장면으로 보기').props.onClick()
  tree = h.render(PcAssemblyScroll, props)
  assert.equal(elements(tree).some((node) => node.type === 'canvas'), false)
  assert.equal(copy(tree).percent, 120)
  h.dispose()
})

test('첫 고해상도 컷 요청이 실패해도 원래 조립 컷을 표시한다', () => {
  const h = harness()
  const { PcAssemblyScroll } = h.load('features/landing/PcAssemblyScroll.tsx')
  const props = { scrollRoot: { current: null }, Copy: () => null }
  const intro = () => elements(h.render(PcAssemblyScroll, props)).find((node) => node.type === 'img' && node.props['data-cut'] === 'intro')
  const first = intro()
  assert.equal(first.props.src, '/pc-assembly/intro-desktop-hd.webp')
  first.props.onError()
  assert.equal(intro().props.src, '/pc-assembly/desktop/pose-0239.webp')
  h.dispose()
})
