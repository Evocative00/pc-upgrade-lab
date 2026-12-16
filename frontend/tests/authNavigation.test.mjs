import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

// 브라우저 없는 Node 테스트에서 실제 TSX의 이벤트·라우트·초안 코드를 실행한다.
// React 훅과 JSX 렌더링, 수집기 등 관련 없는 하위 화면만 대체한다.
const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url))

function harness({ blockedStorage = false, detail = null, detailResponse = null, user = null, logoutStatus = 404, createResponse = null, deleteStatus = 204 } = {}) {
  let active = null
  const hook = () => active.index++
  const effect = (callback, deps) => {
    const i = hook()
    const previous = active.values[i]
    if (!previous || !deps || deps.some((value, index) => value !== previous.deps[index])) {
      previous?.cleanup?.()
      active.values[i] = { deps, cleanup: callback() }
    }
  }
  const react = {
    useState(initial) {
      const i = hook()
      if (!(i in active.values)) active.values[i] = typeof initial === 'function' ? initial() : initial
      const owner = active
      return [owner.values[i], (next) => {
        owner.values[i] = typeof next === 'function' ? next(owner.values[i]) : next
      }]
    },
    useRef(initial) {
      const i = hook()
      if (!(i in active.values)) active.values[i] = { current: initial }
      return active.values[i]
    },
    useId: () => `id-${hook()}`,
    useEffect: effect,
    useLayoutEffect: effect,
    useSyncExternalStore(_subscribe, snapshot) { hook(); return snapshot() },
  }
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' }
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      if (blockedStorage) throw new Error('storage disabled')
      values.set(key, value)
    },
    removeItem: (key) => values.delete(key),
  }
  const replacements = []
  const window = {
    location: { hash: '#/pcs/new', href: '', replace(href) {
      replacements.push(href)
      if (href.startsWith('#')) this.hash = href
      else this.href = href
    } },
    confirm: () => true, alert() {}, addEventListener() {}, removeEventListener() {},
  }
  const calls = []
  const fetcher = async (url, init) => {
    calls.push({ url, method: init?.method ?? 'GET' })
    if (url === '/api/auth/me' && user) return new Response(JSON.stringify(user), { status: 200 })
    if (url === '/api/auth/logout') return new Response(null, { status: logoutStatus })
    if (url === '/api/pcs' && init?.method === 'POST' && createResponse) return createResponse()
    if (detail && url === `/api/pcs/${detail.id}` && init?.method === 'DELETE') return new Response(null, { status: deleteStatus })
    if (detail && url === `/api/pcs/${detail.id}` && (!init?.method || init.method === 'GET')) {
      if (detailResponse) return detailResponse()
      return new Response(JSON.stringify(detail), { status: 200 })
    }
    return new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' }), {
      status: String(url).startsWith('/api/auth') ? 404 : 401,
    })
  }
  const globals = { sessionStorage: storage, localStorage: storage, fetch: fetcher }
  const document = { cookie: '', documentElement: { dataset: {} } }
  const cache = new Map()
  const unrelated = {
    'usePageScroll.ts': ['usePageScroll'],
    'PcScanPanel.tsx': ['PcScanPanel'], 'PartRow.tsx': ['PartRow'],
    'PartStatusBadge.tsx': ['PartStatusBadge', 'PartStatusLegend'], 'BackendStatus.tsx': ['BackendStatus'],
    'PcDetailPage.tsx': ['PcDetailPage'], 'PcListPage.tsx': ['PcListPage'],
  }
  function load(relative) {
    const filename = path.resolve(sourceRoot, relative)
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
      if (specifier.endsWith('.png')) return { default: specifier }
      const dependency = path.resolve(path.dirname(filename), specifier)
      const names = unrelated[path.basename(dependency)]
      if (names) return Object.fromEntries(names.map((name) => [name, Object.assign(() => null, { displayName: name })]))
      return load(dependency)
    }
    new Function('require', 'exports', 'module', 'globalThis', 'window', 'document', code)(
      require, module.exports, module, globals, window, document,
    )
    return module.exports
  }
  function render(component, props = {}, owner = { values: [], index: 0 }) {
    owner.index = 0
    active = owner
    const tree = component(props)
    active = null
    return { tree, owner }
  }
  function unmount({ owner }) {
    owner.values.forEach((value) => value?.cleanup?.())
  }
  return { load, render, unmount, window, document, calls, storage, replacements }
}

function elements(node) {
  if (node == null) return []
  if (Array.isArray(node)) return node.flatMap(elements)
  return typeof node === 'object' ? [node, ...elements(node.props?.children)] : []
}
function find(tree, predicate) {
  const found = elements(tree).find(predicate)
  assert.ok(found, 'expected rendered element')
  return found
}
const nameInput = (tree) => find(tree, (e) => e.type === 'input' && e.props.placeholder?.includes('집 데스크톱'))

function clickLink(h, link) {
  let prevented = false
  link.props.onClick?.({ get defaultPrevented() { return prevented }, preventDefault: () => { prevented = true } })
  if (!prevented) h.window.location.href = link.props.href
  return prevented
}

const isLoginDialog = (element) => element.type?.name === 'LoginDialog'
const loginTrigger = (tree) => find(tree, (e) => e.type === 'button' && e.props['aria-haspopup'] === 'dialog')
const nextTurn = () => new Promise((resolve) => setImmediate(resolve))

async function renderLoginDialog(h, app) {
  const dialog = find(app.tree, isLoginDialog)
  const first = h.render(dialog.type, dialog.props)
  await nextTurn()
  return h.render(dialog.type, dialog.props, first.owner)
}

function googleLink(h, dialog) {
  const provider = find(dialog.tree, (e) => e.type?.name === 'SocialLoginButton' && e.props.provider === 'google')
  return find(h.render(provider.type, provider.props).tree, (e) => e.type === 'a')
}

function dismissLoginDialog(dialog) {
  find(dialog.tree, (e) => e.type === 'button' && e.props['aria-label'] === '로그인 닫기').props.onClick()
}

test('저장 401과 상단 로그인은 작성 화면에서 모달을 열고 소셜 로그인 직전에 최신 초안을 보관한다', async () => {
  const h = harness()
  const pages = h.load('features/pc/pages/PcFormPages.tsx')
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const auth = h.load('features/auth/authStore.ts')
  const bridge = h.load('features/auth/draftBridge.ts')
  const { LandingAccount } = h.load('features/landing/LandingAccount.tsx')
  const App = h.load('App.tsx').default
  const route = '#/pcs/new?view=all'
  h.window.location.hash = route
  let app = h.render(App)
  find(app.tree, (e) => e.type?.name === 'LandingTabs')
  await auth.refreshAuth()
  assert.equal(auth.getAuthState().status, 'unavailable')
  const page = h.render(pages.PcNewPage)
  const props = find(page.tree, (e) => e.type === PcForm).props
  let form = h.render(PcForm, props)
  nameInput(form.tree).props.onChange({ target: { value: 'v1 original' } })
  const row = find(form.tree, (e) => e.type?.displayName === 'PartRow' && e.props.draft.type === 'CPU')
  row.props.onChange({ ...row.props.draft, displayName: 'Ryzen 5 5600' })
  form = h.render(PcForm, props, form.owner)
  await form.tree.props.onSubmit({ preventDefault() {} })
  assert.equal(auth.getAuthState().status, 'signedOut')
  assert.equal(h.window.location.hash, route)
  assert.equal(bridge.loadDraft().request.name, 'v1 original')
  app = h.render(App, {}, app.owner)
  const firstDialog = await renderLoginDialog(h, app)
  dismissLoginDialog(firstDialog)
  h.unmount(firstDialog)
  app = h.render(App, {}, app.owner)
  assert.equal(elements(app.tree).some(isLoginDialog), false)
  assert.equal(h.window.location.hash, route)
  form = h.render(PcForm, props, form.owner)
  assert.equal(nameInput(form.tree).props.value, 'v1 original')

  nameInput(form.tree).props.onChange({ target: { value: 'v2 latest' } })
  const currentRow = find(form.tree, (e) => e.type?.displayName === 'PartRow' && e.props.draft.type === 'CPU')
  currentRow.props.onChange({ ...currentRow.props.draft, displayName: 'Ryzen 7 7700' })
  form = h.render(PcForm, props, form.owner)
  loginTrigger(h.render(LandingAccount).tree).props.onClick()
  assert.equal(h.window.location.hash, route)
  assert.equal(bridge.loadDraft().request.name, 'v1 original')
  app = h.render(App, {}, app.owner)
  find(app.tree, (e) => e.type?.name === 'Page' && e.props.route.name === 'new')
  const dialog = await renderLoginDialog(h, app)
  assert.equal(clickLink(h, googleLink(h, dialog)), false)
  assert.equal(h.window.location.href, '/oauth2/authorization/google')
  assert.equal(bridge.loadDraft().request.name, 'v2 latest')
  assert.equal(bridge.loadDraft().request.parts[0].displayName, 'Ryzen 7 7700')
  h.unmount(form)
  h.unmount(page)
  h.unmount(dialog)
  assert.deepEqual(h.calls.filter((call) => call.method !== 'GET'), [{ url: '/api/pcs', method: 'POST' }])
})

test('임시 보관이 막혀도 모달은 열고 닫을 수 있으며 소셜 로그인 이동만 막는다', async () => {
  const h = harness({ blockedStorage: true })
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const { PcNewPage } = h.load('features/pc/pages/PcFormPages.tsx')
  const App = h.load('App.tsx').default
  const { LandingAccount } = h.load('features/landing/LandingAccount.tsx')
  let app = h.render(App)
  h.load('features/auth/authStore.ts').markSignedOut()
  const props = find(h.render(PcNewPage).tree, (e) => e.type === PcForm).props
  let form = h.render(PcForm, props)
  nameInput(form.tree).props.onChange({ target: { value: '보존할 이름' } })
  form = h.render(PcForm, props, form.owner)
  loginTrigger(h.render(LandingAccount).tree).props.onClick()
  app = h.render(App, {}, app.owner)
  const modal = find(app.tree, isLoginDialog)
  let dialog = await renderLoginDialog(h, app)
  assert.equal(clickLink(h, googleLink(h, dialog)), true)
  assert.equal(h.window.location.href, '')
  dialog = h.render(modal.type, modal.props, dialog.owner)
  assert.match(find(dialog.tree, (e) => e.props?.role === 'alert').props.children, /임시 보관하지 못했습니다/)
  dismissLoginDialog(dialog)
  h.unmount(dialog)
  app = h.render(App, {}, app.owner)
  assert.equal(elements(app.tree).some(isLoginDialog), false)
  assert.equal(h.window.location.hash, '#/pcs/new')
  assert.equal(nameInput(h.render(PcForm, props, form.owner).tree).props.value, '보존할 이름')
  assert.equal(h.calls.filter((call) => call.method !== 'GET').length, 0)
})

test('예전 로그인 주소를 직접 열면 홈 위에서 모달을 보여 주고 닫을 때 홈 주소로 바꾼다', async () => {
  const h = harness()
  h.window.location.hash = '#/login'
  const App = h.load('App.tsx').default
  let app = h.render(App)
  find(app.tree, (e) => e.type?.name === 'LandingPage')
  const dialog = await renderLoginDialog(h, app)
  dismissLoginDialog(dialog)
  h.unmount(dialog)
  assert.deepEqual(h.replacements, ['#/'])
  assert.equal(h.window.location.hash, '#/')
  app = h.render(App, {}, app.owner)
  assert.equal(elements(app.tree).some(isLoginDialog), false)
  find(app.tree, (e) => e.type?.name === 'LandingPage')
})

test('회원 편집 저장의 401은 소유자 전환 전에 초안을 보관하고 로그인 성공 후 같은 PC로 돌아온다', async () => {
  const detail = { id: 17, name: '회원 PC', createdAt: '2026-10-04', updatedAt: '2026-10-04', parts: [] }
  const h = harness({ detail, user: { id: 1, name: '회원', email: null, provider: 'google' } })
  const { PcEditPage } = h.load('features/pc/pages/PcFormPages.tsx')
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const { LoginSuccessPage } = h.load('features/auth/pages/LoginPages.tsx')
  const auth = h.load('features/auth/authStore.ts')
  const bridge = h.load('features/auth/draftBridge.ts')
  const cache = h.load('lib/pageState.ts').pageStateStore()
  const origin = '#/pcs/17/edit'
  h.window.location.hash = origin
  await auth.refreshAuth()
  assert.equal(cache.getOwner(), 'user-1')
  let page = h.render(PcEditPage, { id: 17 })
  await nextTurn()
  page = h.render(PcEditPage, { id: 17 }, page.owner)
  const props = find(page.tree, (e) => e.type === PcForm).props
  let form = h.render(PcForm, props)
  nameInput(form.tree).props.onChange({ target: { value: '만료 전에 편집한 PC' } })
  const row = find(form.tree, (e) => e.type?.displayName === 'PartRow' && e.props.draft.type === 'CPU')
  row.props.onChange({ ...row.props.draft, displayName: 'Ryzen 7 7700' })
  form = h.render(PcForm, props, form.owner)
  const observedDrafts = []
  const unsubscribe = cache.subscribe(() => {
    if (cache.getOwner() === 'guest') observedDrafts.push(bridge.loadDraft())
  })
  await form.tree.props.onSubmit({ preventDefault() {} })
  unsubscribe()
  assert.equal(cache.getOwner(), 'guest')
  assert.equal(observedDrafts[0]?.pcId, 17)
  assert.equal(observedDrafts[0]?.request.name, '만료 전에 편집한 PC')
  assert.equal(h.window.location.hash, origin)
  assert.equal(h.render(h.load('features/auth/loginDialog.ts').useLoginDialog).tree, true)
  h.unmount(form)
  h.unmount(page)

  h.window.location.hash = '#/login/success'
  const success = h.render(LoginSuccessPage)
  await nextTurn()
  assert.deepEqual(h.replacements, [origin])
  assert.equal(bridge.loadDraft().request.parts[0].displayName, 'Ryzen 7 7700')
  assert.deepEqual(h.calls.filter((call) => call.method !== 'GET'), [{ url: '/api/pcs/17', method: 'PUT' }])
  h.unmount(success)
})

test('회원 PC 편집 초안은 원래 PC ID를 유지하고 로그인 이동으로 서버에 저장하지 않는다', async () => {
  const detail = { id: 17, name: '회원 A PC', createdAt: '2026-10-04', updatedAt: '2026-10-04', parts: [] }
  const h = harness({ detail })
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const { PcEditPage } = h.load('features/pc/pages/PcFormPages.tsx')
  let page = h.render(PcEditPage, { id: 17 })
  await new Promise((resolve) => setImmediate(resolve))
  page = h.render(PcEditPage, { id: 17 }, page.owner)
  const props = find(page.tree, (e) => e.type === PcForm).props
  assert.equal(props.pcId, 17)
  let form = h.render(PcForm, props)
  nameInput(form.tree).props.onChange({ target: { value: '편집 중인 회원 A PC' } })
  form = h.render(PcForm, props, form.owner)
  const bridge = h.load('features/auth/draftBridge.ts')
  assert.equal(bridge.saveActiveDraft(), true)
  assert.equal(bridge.loadDraft().pcId, 17)
  assert.equal(bridge.loadDraft().request.name, '편집 중인 회원 A PC')
  assert.equal(h.calls.filter((call) => call.method !== 'GET').length, 0)
  h.unmount(form)
  assert.equal(bridge.saveActiveDraft(), true)
  assert.equal(bridge.loadDraft().pcId, 17)
})

test('공통 메뉴는 전체 이름과 로그인 수단을 한 번 표시하고 스위치 상태와 현재 위치를 알린다', async () => {
  const user = { id: 1, name: ' 고은하 ', email: null, provider: 'google' }
  const h = harness({ user })
  const { LandingAccount } = h.load('features/landing/LandingAccount.tsx')
  const { LandingTabs, ThemeControl } = h.load('features/landing/LandingPage.tsx')
  const account = () => elements(h.render(LandingAccount).tree)
  assert.ok(!account().some(e => e.type === 'button'))
  await h.load('features/auth/authStore.ts').refreshAuth()
  const labels = account().filter(e => e.type === 'span' && typeof e.props.children === 'string')
  assert.deepEqual(labels.map(e => e.props.children), ['고은하', 'Google 계정'])
  assert.ok(account().some(e => e.type === 'button' && e.props['aria-label'] === '로그아웃'))
  const tabs = h.render(LandingTabs, { current: 'upgrade' }).tree
  const selected = elements(tabs).filter(e => e.props?.['aria-current'] === 'page')
  assert.deepEqual(selected.map(e => e.props.href), ['#/upgrade'])
  for (const theme of ['dark', 'light']) {
    const toggle = h.render(ThemeControl, { theme }).tree
    assert.equal(toggle.props.role, 'switch')
    assert.equal(toggle.props['aria-checked'], theme === 'dark')
  }
})

test('PC 상세는 실제 입력한 부품의 행과 수량을 보존하고 비어 있는 종류만 모아 표시한다', async () => {
  const ram = { type: 'RAM', displayName: 'DDR4', rawName: null, quantity: 2, source: 'MANUAL',
    matchStatus: 'UNMATCHED', catalogProductId: null, specs: { capacityBytes: 8589934592 } }
  const h = harness({ detail: { id: 17, name: 'PC', parts: [ram, { ...ram, quantity: 1 }],
    createdAt: '2026-10-30', updatedAt: '2026-10-30' } })
  const { PcDetailPage } = h.load('features/pc/pages/PcDetailPage.tsx')
  const { owner } = h.render(PcDetailPage, { id: 17 })
  await nextTurn()
  const { tree } = h.render(PcDetailPage, { id: 17 }, owner)
  const rows = elements(find(tree, e => e.type === 'tbody')).filter(e => e.type === 'tr')
  assert.deepEqual(rows.map(row => row.props.children[2].props.children), [2, 1])
  const missing = find(tree, e => e.props?.className === 'pc-detail__missing').props.children[1]
  assert.match(missing, /CPU.*메인보드.*그래픽카드/)
  assert.doesNotMatch(missing, /RAM/)
})

test('로그인 취소 후 초안이 없으면 저장 실패 문구 없이 비회원 PC 구성으로 연결한다', async () => {
  const h = harness()
  const { LoginFailurePage } = h.load('features/auth/pages/LoginPages.tsx')
  h.window.location.hash = '#/login/failure?reason=cancelled'
  const page = h.render(LoginFailurePage, { reason: 'cancelled' })
  const message = find(page.tree, e => e.props?.role === 'alert')
  assert.doesNotMatch(message.props.children.join(''), /저장되지/)
  const retry = find(page.tree, e => e.type?.name === 'LoginRetryLinks')
  const links = h.render(retry.type, retry.props)
  const formLink = (root) => {
    const link = find(root.tree, e => e.type?.name === 'ReturnToForm')
    return h.render(link.type, link.props).tree
  }
  assert.equal(formLink(links).props.href, '#/pcs/new')
  find(links.tree, e => e.type === 'button').props.onClick()
  const app = h.render(h.load('App.tsx').default)
  const dialog = await renderLoginDialog(h, app)
  assert.equal(formLink(dialog).props.href, '#/pcs/new')
})

test('로그인 결과의 공통 메뉴는 탭을 강조하지 않고 로그아웃 성공 후 내 PC로 돌아간다', async () => {
  const h = harness({ user: { id: 1, name: '회원 A', email: null, provider: 'google' }, logoutStatus: 204 })
  h.window.location.hash = '#/login/failure?reason=cancelled'
  const app = h.render(h.load('App.tsx').default)
  await nextTurn()
  const tabs = find(app.tree, e => e.type?.name === 'LandingTabs')
  const sidebar = h.render(tabs.type, tabs.props)
  assert.ok(!elements(sidebar.tree).some(e => e.props?.['aria-current']))
  const account = find(sidebar.tree, e => e.type?.name === 'LandingAccount')
  const section = h.render(account.type, account.props)
  await find(section.tree, e => e.props?.['aria-label'] === '로그아웃').props.onClick()
  assert.equal(h.window.location.hash, '#/pcs')
})

test('탭 바 로그아웃 실패는 오류를 표시하고 회원과 현재 화면을 유지한다', async () => {
  const user = { id: 1, name: '회원 A', email: null, provider: 'google' }
  const h = harness({ user, logoutStatus: 500 })
  h.window.location.hash = '#/pcs/17'
  // 내 PC 화면도 랜딩과 같은 왼쪽 탭 바를 쓰므로 로그아웃 버튼은 탭 바의 LandingAccount에 있다.
  const app = h.render(h.load('App.tsx').default)
  find(app.tree, (e) => e.type?.name === 'LandingTabs')
  const { LandingAccount } = h.load('features/landing/LandingAccount.tsx')
  const auth = h.load('features/auth/authStore.ts')
  await auth.refreshAuth()
  let header = h.render(LandingAccount)
  await find(header.tree, (e) => e.type === 'button').props.onClick()
  header = h.render(LandingAccount, {}, header.owner)
  assert.deepEqual(auth.getAuthState(), { status: 'signedIn', user })
  assert.equal(h.window.location.hash, '#/pcs/17')
  assert.match(find(header.tree, (e) => e.props?.role === 'alert').props.children, /HTTP 500/)
  assert.equal(find(header.tree, (e) => e.type === 'button').props.disabled, false)
})

test('새 PC A의 늦은 저장 성공은 그 사이 작성한 새 PC B의 최신 초안을 지우지 않는다', async () => {
  let finishCreate
  const delayed = new Promise((resolve) => { finishCreate = resolve })
  const h = harness({ createResponse: () => delayed })
  const bridge = h.load('features/auth/draftBridge.ts')
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const { PcNewPage } = h.load('features/pc/pages/PcFormPages.tsx')
  const request = {
    name: '새 PC A',
    parts: [{ type: 'CPU', displayName: 'Ryzen 5 5600', rawName: null, quantity: 1,
      source: 'MANUAL', catalogProductId: null, matchStatus: 'UNMATCHED', specs: {} }],
  }
  bridge.saveDraft(request, null)
  const pageA = h.render(PcNewPage)
  const formA = h.render(PcForm, find(pageA.tree, (e) => e.type === PcForm).props)
  const saving = formA.tree.props.onSubmit({ preventDefault() {} })
  h.unmount(formA)
  h.unmount(pageA)
  const pageB = h.render(PcNewPage)
  const propsB = find(pageB.tree, (e) => e.type === PcForm).props
  let formB = h.render(PcForm, propsB)
  nameInput(formB.tree).props.onChange({ target: { value: '새 PC B' } })
  formB = h.render(PcForm, propsB, formB.owner)
  assert.equal(bridge.saveActiveDraft(), true)
  finishCreate(new Response(JSON.stringify({ ...request, id: 17, createdAt: '2026-10-04', updatedAt: '2026-10-04' }), { status: 201 }))
  await saving
  assert.equal(bridge.loadDraft().request.name, '새 PC B')
  assert.equal(bridge.loadDraft().pcId, null)
  const cache = h.load('lib/pageState.ts').pageStateStore()
  assert.equal(cache.read('pc:new:name', '', (value) => typeof value === 'string'), '새 PC B')
  assert.equal(h.window.location.hash, '#/pcs/new')
})

test('저장 성공 후 이전 폼이 다시 렌더되어도 저장한 초안을 되살리지 않는다', async () => {
  const request = { name: '저장한 PC', parts: [{ type: 'CPU', displayName: 'Ryzen 5 5600', rawName: null,
    quantity: 1, source: 'MANUAL', catalogProductId: null, matchStatus: 'UNMATCHED', specs: {} }] }
  const h = harness({ createResponse: async () => new Response(JSON.stringify({
    ...request, id: 17, createdAt: '2026-10-30', updatedAt: '2026-10-30',
  }), { status: 201 }) })
  const bridge = h.load('features/auth/draftBridge.ts')
  const { PcNewPage } = h.load('features/pc/pages/PcFormPages.tsx')
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const cache = h.load('lib/pageState.ts').pageStateStore()
  bridge.saveDraft(request, null)
  const page = h.render(PcNewPage)
  const props = find(page.tree, (node) => node.type === PcForm).props
  const form = h.render(PcForm, props)
  await form.tree.props.onSubmit({ preventDefault() {} })
  assert.equal(h.window.location.hash, '#/pcs/17')
  h.render(PcForm, props, form.owner)
  assert.equal(cache.has('pc:new:name'), false)
  assert.equal(cache.has('pc:new:parts'), false)
  assert.equal(bridge.loadDraft(), null)
  const freshPage = h.render(PcNewPage)
  const freshProps = find(freshPage.tree, (node) => node.type === PcForm).props
  assert.equal(nameInput(h.render(PcForm, freshProps).tree).props.value, '')
})

test('초기화는 PC 구성·플랜·검색을 함께 비우고 입력 화면 주소로 돌아간다', () => {
  const h = harness()
  const { PcNewPage } = h.load('features/pc/pages/PcFormPages.tsx')
  const { PcForm } = h.load('features/pc/components/PcForm.tsx')
  const { pageStateStore, isString } = h.load('lib/pageState.ts')
  const cache = pageStateStore()
  cache.write('pc:new:name', '초기화할 PC', '', isString)
  cache.write('pc:new:gameInput', '미완성 게임 입력', '', isString)
  cache.write('pc:new:catalog:CPU:query', '검색어', '', isString)
  cache.write('pc:17:name', '다른 PC', '', isString)
  h.window.location.hash = '#/pcs/new?step=3'
  let page = h.render(PcNewPage)
  find(page.tree, (node) => node.type === PcForm).props.onReset()
  page = h.render(PcNewPage, {}, page.owner)
  assert.equal(cache.has('pc:new:name'), false)
  assert.equal(cache.has('pc:new:gameInput'), false)
  assert.equal(cache.has('pc:new:catalog:CPU:query'), false)
  assert.equal(cache.read('pc:17:name', '', isString), '다른 PC')
  assert.equal(h.window.location.hash, '#/pcs/new')
  assert.equal(find(page.tree, (node) => node.type === PcForm).props.initial.name, '')
})

for (const deleteStatus of [204, 404]) {
  test(`PC 삭제 HTTP ${deleteStatus} 후 해당 PC의 임시 편집·플랜을 비운다`, async () => {
    const detail = { id: 17, name: '삭제할 PC', parts: [], createdAt: '2026-10-30', updatedAt: '2026-10-30' }
    const h = harness({ detail, deleteStatus })
    const { PcDetailPage } = h.load('features/pc/pages/PcDetailPage.tsx')
    const { pageStateStore, isString } = h.load('lib/pageState.ts')
    const cache = pageStateStore()
    cache.write('pc:17:name', '수정 중', '', isString)
    cache.write('pc:17:gameInput', '게임', '', isString)
    cache.write('pc:18:name', '다른 PC', '', isString)
    let page = h.render(PcDetailPage, { id: 17 })
    await new Promise((resolve) => setImmediate(resolve))
    page = h.render(PcDetailPage, { id: 17 }, page.owner)
    const element = find(page.tree, (node) => node.type?.name === 'DeletePcButton')
    const button = h.render(element.type, element.props)
    await find(button.tree, (node) => node.type === 'button').props.onClick()
    assert.equal(cache.has('pc:17:name'), false)
    assert.equal(cache.has('pc:17:gameInput'), false)
    assert.equal(cache.has('pc:18:name'), true)
    assert.equal(h.window.location.hash, '#/pcs')
  })
}

for (const pageName of ['PcDetailPage', 'PcEditPage']) {
  test(`${pageName}의 조회 실패는 현재 주소에서 재시도하고 수정 초안을 보존한다`, async () => {
    const detail = { id: 17, name: '저장된 PC', parts: [], createdAt: '2026-10-30', updatedAt: '2026-10-30' }
    let attempts = 0
    const h = harness({ detail, detailResponse: () => ++attempts === 1
      ? new Response(null, { status: 503 }) : new Response(JSON.stringify(detail), { status: 200 }) })
    const editing = pageName === 'PcEditPage'
    const pageModule = editing ? 'PcFormPages' : 'PcDetailPage'
    const Page = h.load(`features/pc/pages/${pageModule}.tsx`)[pageName]
    const origin = editing ? '#/pcs/17/edit' : '#/pcs/17'
    h.window.location.hash = origin
    if (editing) h.load('features/auth/draftBridge.ts').saveDraft({ name: '편집 중인 PC', parts: [] }, 17)

    const props = { id: 17 }
    let page = h.render(Page, props)
    await nextTurn()
    page = h.render(Page, props, page.owner)
    find(page.tree, (node) => node.type === 'button' && node.props.children === '다시 시도').props.onClick()
    page = h.render(Page, props, page.owner)
    find(page.tree, (node) => node.props.role === 'status')
    await nextTurn()
    page = h.render(Page, props, page.owner)

    assert.equal(h.window.location.hash, origin)
    assert.equal(attempts, 2)
    if (editing) {
      const { PcForm } = h.load('features/pc/components/PcForm.tsx')
      assert.equal(find(page.tree, (node) => node.type === PcForm).props.initial.name, '편집 중인 PC')
    } else {
      find(page.tree, (node) => node.type === 'a' && node.props.href === '#/upgrade/pcs/17')
    }
  })
}

test('회원 재확인 실패 화면은 보관한 개인 입력을 표시하지 않고 다시 확인할 수 있다', async () => {
  const h = harness()
  const { pageStateStore, isString } = h.load('lib/pageState.ts')
  const cache = pageStateStore()
  cache.syncOwner('user-1')
  cache.write('pc:new:name', '이전 회원의 입력', '', isString)
  const app = h.render(h.load('App.tsx').default)
  const Page = find(app.tree, (node) => node.type?.name === 'Page').type
  await new Promise((resolve) => setImmediate(resolve))
  const page = h.render(Page, { route: { name: 'new' } })
  assert.equal(elements(page.tree).some((node) => node.type?.name === 'PcNewPage'), false)
  assert.ok(elements(page.tree).some((node) => node.type === 'button' && node.props.children === '로그인 상태 다시 확인'))
  assert.equal(cache.read('pc:new:name', '', isString), '이전 회원의 입력')
})

test('홈에서 고른 테마를 구성·플랜이 공유하고 플랜 단계에 맞춰 메뉴를 표시한다', () => {
  const h = harness()
  const App = h.load('App.tsx').default
  const tabs = (app) => find(app.tree, (node) => node.type?.name === 'LandingTabs')
  let app = h.render(App)
  const themeButton = find(app.tree, (node) => node.props?.className === 'app-theme')
  themeButton.props.onClick()
  app = h.render(App, {}, app.owner)
  assert.equal(h.document.documentElement.dataset.theme, 'light')
  assert.equal(tabs(app).props.current, 'new')
  h.window.location.hash = '#/pcs/new?step=3'
  app = h.render(App, {}, app.owner)
  assert.equal(tabs(app).props.current, 'upgrade')
  assert.match(h.document.title, /현재 구성 진단/)
  assert.equal(h.document.documentElement.dataset.theme, 'light')
  h.window.location.hash = '#/login'
  app = h.render(App, {}, app.owner)
  const home = find(app.tree, (node) => node.type?.name === 'LandingPage')
  assert.equal(home.props.theme, 'light')
  home.props.toggleTheme()
  h.window.location.hash = '#/pcs'
  app = h.render(App, {}, app.owner)
  assert.equal(h.document.documentElement.dataset.theme, 'dark')
  assert.equal(tabs(app).props.current, 'list')
})
