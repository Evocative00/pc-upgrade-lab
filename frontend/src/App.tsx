import { useEffect, useLayoutEffect, useState } from 'react'
import './App.css'
import { BackendStatus } from './components/BackendStatus.tsx'
import { authKey, refreshAuth, useAuth } from './features/auth/authStore.ts'
import { closeLogin, useLoginDialog } from './features/auth/loginDialog.ts'
import { LoginDialog, LoginFailurePage, LoginSuccessPage } from './features/auth/pages/LoginPages.tsx'
import { BootScreen } from './features/landing/BootScreen.tsx'
import { hasSeenBoot, markBootSeen } from './features/landing/bootScript.ts'
import { readLandingTheme, saveLandingTheme } from './features/landing/landingContent.ts'
import { LandingPage, LandingTabs, ThemeControl } from './features/landing/LandingPage.tsx'
import { PcDetailPage } from './features/pc/pages/PcDetailPage.tsx'
import { PcEditPage, PcNewPage } from './features/pc/pages/PcFormPages.tsx'
import { PcListPage } from './features/pc/pages/PcListPage.tsx'
import { UpgradeEntryPage, UpgradeSavedPcPage } from './features/planner/UpgradeEntryPages.tsx'
import { navigate, parseRoute, paths, usePlannerStep, useRoute, type Route } from './lib/router.ts'
import { usePageScroll } from './lib/usePageScroll.ts'
import { pageStateStore } from './lib/pageState.ts'

// 자동 인식 패널(PcScanPanel)은 PC 등록·수정 폼 안에서 onApply로 연결한다.
function Page({ route }: { route: Route }) {
  const auth = useAuth()
  if (auth.status === 'loading' && route.name !== 'loginSuccess') {
    return <p role="status">로그인 상태를 확인하는 중…</p>
  }
  // 통신 장애는 로그아웃이 아니다. 회원을 재확인하기 전까지 개인 임시 입력을 표시하거나 지우지 않는다.
  if (auth.status === 'unavailable' && pageStateStore().getOwner() !== 'guest' &&
    !['loginSuccess', 'loginFailure'].includes(route.name)) {
    return <div className="empty">
      <p role="status">로그인 상태를 확인하지 못했습니다. 임시 입력은 이 탭에 보관되어 있습니다.</p>
      <button type="button" className="button" onClick={() => void refreshAuth()}>로그인 상태 다시 확인</button>
    </div>
  }
  switch (route.name) {
    // 랜딩 화면은 App에서 머리말 없이 따로 그린다.
    case 'home':
    case 'login':
      return null
    case 'list':
      return <PcListPage />
    case 'new':
      return <PcNewPage />
    case 'detail':
      return <PcDetailPage key={route.id} id={route.id} />
    case 'edit':
      return <PcEditPage key={route.id} id={route.id} />
    case 'upgrade':
      return <UpgradeEntryPage />
    case 'upgradePc':
      return <UpgradeSavedPcPage key={route.id} id={route.id} />
    case 'loginSuccess':
      return <LoginSuccessPage />
    case 'loginFailure':
      return <LoginFailurePage key={route.reason} reason={route.reason} />
    case 'notFound':
      return (
        <div className="empty">
          <p>페이지를 찾을 수 없습니다.</p>
          <a href={paths.list()}>내 PC 목록으로</a>
        </div>
      )
  }
}

const pageNames: Record<Route['name'], string> = {
  home: '홈', list: '내 PC', new: '현재 PC 구성', detail: 'PC 상세', edit: 'PC 수정',
  upgrade: '업그레이드 플랜', upgradePc: '업그레이드 플랜', login: '로그인',
  loginSuccess: '로그인 완료', loginFailure: '로그인 실패', notFound: '페이지를 찾을 수 없습니다',
}

function App() {
  const route = useRoute()
  const auth = useAuth()
  const loginOpen = useLoginDialog()
  const [theme, setTheme] = useState(readLandingTheme)
  const [step] = usePlannerStep(route.name === 'upgradePc' ? 2 : 1)
  const planning = route.name === 'upgradePc' || ((route.name === 'new' || route.name === 'edit') && step > 1)
  const pageTitle = planning ? (step === 2 ? '예산·목적' : step === 3 ? '현재 구성 진단·비교 기준' : '추천 플랜') : pageNames[route.name]

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    document.title = pageTitle === '홈' ? 'PC 업그레이드 실험실' : `${pageTitle} · PC 업그레이드 실험실`
  }, [pageTitle])

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    saveLandingTheme(next)
  }

  const loginRoute = route.name === 'login'
  const isAuthPage = route.name === 'loginSuccess' || route.name === 'loginFailure'
  const loginDialog = (loginOpen || loginRoute) && <LoginDialog fromResult={isAuthPage} onDismiss={() => {
    closeLogin()
    if (loginRoute) window.location.replace(paths.home())
  }} />
  // 홈으로 처음 들어온 세션에서만 로딩 화면을 한 번 보여 준다.
  const [booting, setBooting] = useState(() => parseRoute(window.location.hash).name === 'home' && !hasSeenBoot())
  usePageScroll(`${authKey(auth)}:${booting}`)

  // 처음 열 때 한 번 로그인 상태를 확인한다. 로그인 성공 화면은 직접 다시 확인한다.
  useEffect(() => {
    if (route.name !== 'loginSuccess') void refreshAuth()
    // 최초 마운트 때만 확인한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (route.name === 'home' || loginRoute) {
    if (booting) {
      return (
        <BootScreen
          onDone={() => {
            markBootSeen()
            setBooting(false)
          }}
        />
      )
    }
    return <><LandingPage theme={theme} toggleTheme={toggleTheme} />{loginDialog}</>
  }

  // 로그인 결과와 잘못된 주소에서도 같은 메뉴를 쓰되 선택된 탭은 없다.
  const sideTab = planning || route.name === 'upgrade' ? 'upgrade'
    : route.name === 'new' ? 'new'
      : route.name === 'list' || route.name === 'detail' || route.name === 'edit' ? 'list' : null

  return (
    <>
      <div className="app-side-nav">
        <LandingTabs current={sideTab} onLoggedOut={sideTab === null ? () => navigate(paths.list()) : undefined}>
          <ThemeControl theme={theme} onClick={toggleTheme} className="app-theme" />
        </LandingTabs>
      </div>
      <main className={isAuthPage ? 'app-main app-main--auth' : 'app-main'}>
        <Page key={isAuthPage ? 'auth' : authKey(auth)} route={route} />
      </main>
      <BackendStatus />
      {loginDialog}
    </>
  )
}

export default App
