import { useState } from 'react'
import { logout, useAuth } from '../auth/authStore.ts'
import { openLogin } from '../auth/loginDialog.ts'
import { accountName, providerLabel } from './landingContent.ts'

// 로그인 결과 화면 등에서만 로그아웃 후 별도 경로로 돌아간다.
export function LandingAccount({ onLoggedOut }: { onLoggedOut?: () => void }) {
  const auth = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    setError(null)
    try {
      await logout()
      onLoggedOut?.()
    } catch (logoutError) {
      setError(logoutError instanceof Error ? logoutError.message : '로그아웃하지 못했습니다. 다시 시도해 주세요.')
    } finally {
      setLoggingOut(false)
    }
  }

  if (auth.status === 'loading') {
    return <div className="landing-account" role="status"><span className="visually-hidden">로그인 상태 확인 중</span></div>
  }

  if (auth.status === 'signedIn') {
    const name = accountName(auth.user.name)
    return (
      <section className="landing-account-bar" aria-label="내 계정">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <circle cx="12" cy="8" r="4" /><path d="M4 20c0-3.2 3.6-5 8-5s8 1.8 8 5" />
        </svg>
        <span className="landing-account__who">
          <span className="landing-account__name" title={name}>{name}</span>
          <span className="landing-account__provider">{providerLabel(auth.user.provider)}</span>
        </span>
        <button type="button" className="landing-account__logout" aria-label="로그아웃" title="로그아웃"
          aria-busy={loggingOut} onClick={handleLogout} disabled={loggingOut}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6M10 12h11m-4-4 4 4-4 4" />
          </svg>
        </button>
        {error !== null && <span role="alert" className="landing-account__error">{error}</span>}
      </section>
    )
  }

  return (
    <section className="landing-account" aria-label="로그인">
      <button type="button" className="landing-account__login" aria-haspopup="dialog" onClick={openLogin}>
        로그인
      </button>
    </section>
  )
}
