import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { PcMark } from '../../components/PcMark.tsx'
import { paths } from '../../lib/router.ts'
import { LandingAccount } from './LandingAccount.tsx'
import { compactLandingQuery, heroCopyAt, assemblyChapters, landingDetails, virtualBuildSlots, type LandingTheme } from './landingContent.ts'
import { PcAssemblyScroll, type AssemblyCopyProps } from './PcAssemblyScroll.tsx'
import './landing.css'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const sampleChecked = virtualBuildSlots.filter((row) => row.status === 'checked').length
const sampleNeedsCheck = virtualBuildSlots.filter((row) => row.status === 'needs-check').length
const sampleOutsideScope = virtualBuildSlots.length - sampleChecked - sampleNeedsCheck

function useCompact() {
  const [compact, setCompact] = useState(() => window.matchMedia(compactLandingQuery).matches)
  useEffect(() => {
    const query = window.matchMedia(compactLandingQuery)
    const change = () => setCompact(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return compact
}

// 화면 80% 지점에 들어오면 한 번 나타난다. 모션 감소 설정이면 처음부터 보인다.
function Reveal({ scrollRoot, className, children }: { scrollRoot: RefObject<HTMLDivElement | null>; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(reducedMotion)

  useEffect(() => {
    const element = ref.current
    if (shown || !element) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setShown(true)
        observer.disconnect()
      }
    }, { root: scrollRoot.current, rootMargin: '0px 0px -20% 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [scrollRoot, shown])

  return <div ref={ref} className={`landing-reveal${shown ? ' is-shown' : ''}${className ? ` ${className}` : ''}`}>{children}</div>
}

function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

function DiagnosisLink() {
  return <a href={paths.new()} className="landing-cta">내 PC 진단 시작 <span aria-hidden="true">→</span></a>
}

// 문구가 바뀌어도 진단 링크와 키보드 초점은 같은 자리에 유지한다.
function HeroCopy({ percent, scrollAssembly, playbackState }: AssemblyCopyProps) {
  const copy = heroCopyAt(percent)
  const finished = copy.phase === 'final'
  const playing = playbackState === 'playing'
  const paused = playbackState === 'paused'
  return (
    <div className="hero-copy">
      <div className="hero-copy__intro" aria-hidden={finished} style={{ '--reveal': Number(copy.phase === 'intro') } as CSSProperties}>
        <h1 className="hero-copy__intro-title">내 PC, 어디부터<br />업그레이드할까?</h1>
        <p className="hero-copy__intro-lead">지금 쓰는 부품을 기준으로 예산 안에서<br />바꿀 부품과 예상 성능을 비교해 보세요.</p>
      </div>
      <div className="hero-copy__progress" aria-hidden="true" style={{ '--reveal': Number(copy.phase === 'progress'), '--fill': copy.percent / 100 } as CSSProperties}>
        <p className="hero-copy__meter"><span>조립</span><span>{copy.percent}%</span></p>
        <div className="hero-copy__meter-line" />
        <p className="hero-copy__chapter" key={copy.chapter}>{assemblyChapters[copy.chapter]}</p>
      </div>
      <p className="hero-copy__power" aria-hidden="true" style={{ '--reveal': Number(copy.phase === 'power') } as CSSProperties}>전원 켜는 중…</p>
      <div className="hero-copy__final" aria-hidden={!finished} style={{ '--reveal': Number(finished) } as CSSProperties}>
        <h1 className="hero-copy__title">조립 완료</h1>
        <p className="hero-copy__intro-lead">이제 내 PC 사양을 불러와서<br />어떤 부품을 바꿀지 확인해 보세요.</p>
      </div>
      <div className="hero-copy__actions">
        <DiagnosisLink />
        {scrollAssembly && (
          <button type="button" className="hero-copy__scroll" onClick={() => scrollAssembly(finished)}>
            {playing ? '일시 정지' : paused ? '계속 보기' : finished ? '처음으로' : '조립 보기'}
            <Icon size={17}><path d={playing ? 'M8 5v14M16 5v14' : finished && !paused
              ? 'M4 11a8 8 0 1 1 2 7M4 5v6h6' : 'm7 4 12 8-12 8z'} /></Icon>
          </button>
        )}
      </div>
    </div>
  )
}

// 왼쪽 탭 바. 랜딩과 PC 구성 화면이 같이 쓴다. current는 현재 화면의 탭이다.
export function LandingTabs({ current, children }: { current: 'home' | 'new' | 'list' | 'upgrade'; children?: ReactNode }) {
  const page = (tab: typeof current) => (tab === current ? 'page' : undefined)
  return (
    <aside className="landing__tabs">
      <a href={paths.home()} className="landing__brand">
        <PcMark size={32} />
        <span className="landing__brand-text">
          <span className="landing__brand-name">PC 업그레이드 실험실</span>
          <span className="landing__brand-sub">UPGRADE LAB</span>
        </span>
      </a>
      <nav className="landing__nav" aria-label="주요 메뉴">
        <a href={paths.home()} aria-current={page('home')}>
          <Icon><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></Icon>
          <span>홈</span>
        </a>
        <a href={paths.new()} aria-current={page('new')}>
          <Icon><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><path d="M17 13v8M13 17h8" /></Icon>
          <span>PC 구성하기</span>
        </a>
        <a href={paths.list()} aria-current={page('list')}>
          <Icon><rect x="6" y="2.5" width="12" height="19" rx="2" /><circle cx="12" cy="9" r="3" /><path d="M9.5 17h5" /></Icon>
          <span>내 PC</span>
        </a>
        <a href={paths.upgrade()} aria-current={page('upgrade')}>
          <Icon><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></Icon>
          <span>업그레이드 플랜</span>
        </a>
      </nav>
      <div className="landing__account">
        {children}
        <LandingAccount />
      </div>
    </aside>
  )
}

export function ThemeControl({ theme, onClick, className }: {
  theme: LandingTheme; onClick: () => void; className: string
}) {
  return <button type="button" className={className} onClick={onClick}>
    <Icon size={18}>
      {theme === 'dark'
        ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>
        : <path d="M20 14A9 9 0 0 1 10 4a8.5 8.5 0 1 0 10 10Z" />}
    </Icon>
    {theme === 'dark' ? '화이트 모드로 전환' : '다크 모드로 전환'}
  </button>
}

export function LandingPage({ theme, toggleTheme }: { theme: LandingTheme; toggleTheme: () => void }) {
  const scrollRoot = useRef<HTMLDivElement>(null)
  const compact = useCompact()

  return (
    <div className="landing" data-theme={theme} ref={scrollRoot}>
      <LandingTabs current="home">
        <ThemeControl theme={theme} onClick={toggleTheme} className="landing-theme" />
      </LandingTabs>

      <main className="landing__main">
        {compact ? (
          <section className="hero-compact">
            <h1 className="hero-copy__title">조립은 편하게,<br />정보는 확실하게</h1>
            <DiagnosisLink />
          </section>
        ) : (
          <PcAssemblyScroll scrollRoot={scrollRoot} Copy={HeroCopy} />
        )}

        <section className="landing-section landing-section--alt">
          <Reveal scrollRoot={scrollRoot}>
            <div className="landing-build__head">
              <div className="landing-heading">
                <h2>그래픽카드를 바꾸면 파워도 바꿔야 할까?</h2>
                <p className="landing-heading__lead">아래 예시에서 새 그래픽카드는 케이스에 들어가지만, 기존 650W 파워는 권장 용량에 못 미칩니다.</p>
              </div>
            </div>

            <div className="landing-build">
              <div className="landing-build__bar">
                <div className="landing-build__title">
                  <span>예시 구성</span>
                  <span className="landing-build__state">호환성 검사</span>
                </div>
                <span className="landing-mono landing-build__count">{virtualBuildSlots.length}개 부품</span>
              </div>
              <div role="table" aria-label="가상 조립 예시">
                <div role="row" className="landing-build__row landing-build__row--head">
                  <span role="columnheader">부품</span>
                  <span role="columnheader">사양</span>
                  <span role="columnheader">호환성</span>
                  <span role="columnheader" className="landing-build__action">교체 계획</span>
                </div>
                {virtualBuildSlots.map((row) => (
                  <div role="row" className={`landing-build__row${row.status === 'needs-check' ? ' landing-build__row--warn' : ''}`} key={row.slot}>
                    <span role="cell" className="landing-build__slot">{row.slot}</span>
                    <span role="cell">{row.part}</span>
                    <span role="cell" className="landing-build__note">
                      {row.status === 'needs-check' && <span className="landing-build__warn" aria-hidden="true">!</span>}
                      {row.status === 'checked' && <span className="landing-build__ok" aria-hidden="true">✓</span>}
                      {row.note}
                    </span>
                    <span role="cell" className="landing-build__action">{row.action}</span>
                  </div>
                ))}
              </div>
              <div className="landing-build__foot">
                <span>규격 일치 <strong>{sampleChecked}</strong> · 확인 필요 <strong>{sampleNeedsCheck}</strong> · 별도 확인 <strong>{sampleOutsideScope}</strong></span>
                <a href={paths.new()}>내 부품으로 확인하기 →</a>
              </div>
            </div>
          </Reveal>
        </section>

        <section className="landing-section landing-section--details">
          <Reveal scrollRoot={scrollRoot}>
            <div className="landing-heading">
              <h2>자주 묻는 질문</h2>
            </div>
            <ol className="landing-details">
              {landingDetails.map((item) => (
                <li key={item.title}>
                  <details><summary>{item.title}</summary><p>{item.body}</p></details>
                </li>
              ))}
            </ol>
          </Reveal>
        </section>

        <footer className="landing-footer">
          <span>© PC 업그레이드 실험실</span>
          <span>표시된 금액은 예상 비용입니다. 구매 전 판매처에서 최종 가격을 확인하세요.</span>
        </footer>
      </main>
    </div>
  )
}
