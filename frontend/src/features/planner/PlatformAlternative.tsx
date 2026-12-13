import { useEffect, useMemo, useState } from 'react'
import { formatValue } from '../catalog/catalogPresentation.ts'
import { catalogClient } from '../catalog/catalogClient.ts'
import type { PartInput } from '../pc-scan/types.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { loadPlatformProducts, type UpgradeProducts } from './recommendationProducts.ts'
import { buildPlatformOptions, type PlatformOption } from './platformRecommendation.ts'
import { checkPlatformBatch, type CheckedPlatform, type PlatformBatch } from './platformCompatibility.ts'
import { installedMemory } from './platformMemory.ts'
import { summarizeReplacementCompatibility } from './planCompatibility.ts'
import { CompatibilityFooter, CompatibilitySummary } from './UpgradeCompatibilityPanel.tsx'
import type { PricedProduct, UpgradePartKind } from './upgradeRecommendation.ts'
import { priceBasis } from './planPricing.ts'
import { assessPerformance } from './planPerformance.ts'
import { PlanSummary } from './PlanSummary.tsx'
import { PriceLine } from './UpgradePriceLine.tsx'

type Props = {
  parts: PartInput[]
  goal: UpgradeGoal
  products: UpgradeProducts
  selected: UpgradePartKind[]
  excludedIds: string[]
  includeEstimates: boolean
  onLinkParts: () => void
}

const won = (price: number) => `₩${price.toLocaleString('ko-KR')}`
type Catalog = Awaited<ReturnType<typeof loadPlatformProducts>>

export function PlatformAlternative({ emphasize, ...props }: Props & { emphasize: boolean }) {
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const current = props.parts.filter((part) => part.type === 'CPU' || part.type === 'MOTHERBOARD')
    .map((part) => part.displayName.trim()).filter(Boolean).join(' · ')
  return <section className="planner-card platform-alternative" aria-label="메인보드 교체 대안">
    <div className="platform-heading">
      <div>
        <h2>CPU와 메인보드를 함께 바꾸면?</h2>
        {open ? <p>현재 구성 · {current}</p> : <p>기존 보드에서 예산 안에 {props.goal.purpose === 'GAME'
          ? '게임 권장 사양과 목표 프레임을 모두 만족하는' : '필요한 코어 수를 갖춘'} CPU를 찾지 못했습니다.</p>}
      </div>
      <button type="button" className={emphasize && !open ? 'button button--primary' : 'button button--ghost'}
        aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '대안 접기' : '메인보드 교체 대안 보기'}
      </button>
    </div>
    {open && <PlatformCatalog key={attempt} {...props} retry={() => setAttempt((n) => n + 1)} />}
  </section>
}

function PlatformCatalog({ products, selected, retry, ...props }: Props & { retry: () => void }) {
  const [loaded, setLoaded] = useState<{ source: UpgradeProducts; catalog?: Catalog; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    queueMicrotask(async () => {
      if (signal.aborted) return
      try {
        const catalog = await loadPlatformProducts(catalogClient, signal, products, selected)
        if (!signal.aborted) setLoaded({ source: products, catalog })
      } catch (error) {
        if (!signal.aborted) setLoaded({ source: products, error: error instanceof Error ? error.message : '상품 조회 실패' })
      }
    })
    return () => controller.abort()
  }, [products, selected])

  if (loaded?.source !== products) return <p role="status">메인보드와 메모리 가격을 확인하고 있습니다…</p>
  if (!loaded.catalog) return <div className="planner-compat-action" role="alert">
    <p>{loaded.error}</p><button type="button" className="button button--ghost" onClick={retry}>교체 대안 다시 조회</button>
  </div>
  return <PlatformResults {...props} catalog={loaded.catalog} />
}

function PlatformResults({ parts, goal, catalog, excludedIds, includeEstimates, onLinkParts }:
  Omit<Props, 'products' | 'selected'> & { catalog: Catalog }) {
  const [estimates, setEstimates] = useState(includeEstimates)
  const options = useMemo(() => buildPlatformOptions({ parts, goal, ...catalog, excludedIds, includeEstimates: estimates }),
    [parts, goal, catalog, excludedIds, estimates])
  return <>
    <div className="platform-scope">
      <span>RAM 재사용 우선 · 같은 조건에서는 낮은 비용순 · 예산 {won(goal.budgetWon)} 이내</span>
      <label><input type="checkbox" checked={estimates} onChange={(e) => setEstimates(e.currentTarget.checked)} />
        참고 추정가까지 비교</label>
    </div>
    {options.reason ? <p role="status">{options.reason}</p>
      : !options.candidates.length && options.lowestKrw !== null ? <p role="status">
        최저 교체 비용은 {won(options.lowestKrw)}입니다({priceBasis(options.lowestPriceKinds)}). 예산이{' '}
        <strong className="planner-over">{won(options.lowestKrw - goal.budgetWon)}</strong> 부족합니다.
        예산을 넘는 조합은 호환성을 검사하지 않았습니다.
      </p>
      : <PlatformBrowser candidates={options.candidates} goal={goal} onLinkParts={onLinkParts} />}
    <p className="planner-caveat">{!options.reason && <>구매 전 판매가를 확인하세요. 공임·배송비와 추가 쿨러·파워·케이스 비용은 포함하지 않습니다. </>}
      현재 PC와 기존 추천은 그대로 유지됩니다.</p>
  </>
}

type BrowserProps = { candidates: PlatformOption[]; goal: UpgradeGoal; onLinkParts: () => void }
type BrowseState = { source: PlatformOption[]; pages: PlatformBatch[]; page: number; error?: string }

// 한 화면에 한 조합을 보여 준다. 이미 검사한 페이지는 다시 요청하지 않는다.
function PlatformBrowser({ candidates, goal, onLinkParts }: BrowserProps) {
  const [browse, setBrowse] = useState<BrowseState>({ source: candidates, pages: [], page: 0 })
  const { page, pages, error } = browse
  const batch = pages[page]
  const start = pages[page - 1]?.next ?? 0
  useEffect(() => {
    if (browse.source !== candidates || batch || error) return
    const controller = new AbortController()
    queueMicrotask(async () => {
      if (controller.signal.aborted) return
      try {
        const checked = await checkPlatformBatch(candidates, start, controller.signal)
        if (!controller.signal.aborted) setBrowse({ ...browse, pages: [...pages, checked] })
      } catch (reason) {
        if (!controller.signal.aborted) setBrowse({ ...browse, error: reason instanceof Error ? reason.message : '호환성 검사 실패' })
      }
    })
    return () => controller.abort()
  }, [browse, batch, candidates, error, pages, start])

  if (browse.source !== candidates) {
    setBrowse({ source: candidates, pages: [], page: 0 })
    return null
  }
  const rejected = pages.slice(0, page + 1).flatMap((item) => item.rejected)
  return <>
    {error ? <div className="planner-compat-action" role="alert">
      <p>{error}</p>
      <button type="button" className="button button--ghost" onClick={() => setBrowse({ ...browse, error: undefined })}>호환성 다시 검사</button>
    </div> : !batch ? <p role="status">교체 후 구성으로 호환성을 검사하고 있습니다…</p>
      : batch.selection ? <PlatformDetails checked={batch.selection} goal={goal} onLinkParts={onLinkParts} />
        : <p role="status">{batch.next < candidates.length ? '이번에 검사한 조합은 모두 호환되지 않습니다.' : '더 이상 검사할 조합이 없습니다.'}</p>}
    {rejected.length > 0 && <p className="planner-warning">비호환 조합 {rejected.length}개 제외 · {rejected.at(-1)}</p>}
    <div className="platform-controls">
      {page > 0 && <button type="button" className="button button--ghost"
        onClick={() => setBrowse({ source: candidates, pages, page: page - 1 })}>이전 조합</button>}
      {batch && batch.next < candidates.length && <button type="button" className="button button--ghost"
        onClick={() => setBrowse({ source: candidates, pages, page: page + 1 })}>{pages[page + 1] ? '다음 조합' : '다음 조합 검사'}</button>}
    </div>
  </>
}

function PlatformDetails({ checked, goal, onLinkParts }: {
  checked: CheckedPlatform; goal: UpgradeGoal; onLinkParts: () => void
}) {
  const { candidate, drafts, result } = checked
  const { cpu, board, ram, gpu, totalKrw } = candidate
  const replacements = [cpu, board, ram, gpu].filter((product): product is PricedProduct => product !== null)
  const compat = summarizeReplacementCompatibility(drafts, replacements.map((product) => product.id), { status: 'done', result })
  const memory = installedMemory(candidate.parts)
  const reuse = compat.unlinked.includes('RAM') ? '기존 메모리 재사용 예상' : '기존 메모리 재사용'
  const rows: [string, PricedProduct | null, string, string?][] = [
    ['CPU', cpu, String(cpu.specification?.socketCode)],
    ['메인보드', board, [board.specification?.chipset, board.specification?.formFactor]
      .filter(Boolean).map((value) => formatValue(value)).join(' · ')],
    ['메모리', ram, `DDR${memory.generation} · 총 ${Number(memory.capacityBytes) / 1024 ** 3}GB · 모듈 ${memory.quantity}개`, reuse],
  ]
  if (gpu) rows.push(['그래픽카드', gpu, '교체 비용 포함'])
  if (candidate.integratedGraphics) rows.push(['내장 그래픽', null, '새 CPU에 포함', candidate.integratedGraphics])
  const attributions = [...new Map(replacements.flatMap((p) => p.attributions ?? []).map((a) => [a.url, a])).values()]
  return <div className="platform-checked">
    <PlanSummary label="메인보드 교체 대안 요약" costLabel="교체 비용 합계" products={replacements}
      totalKrw={totalKrw} budgetWon={goal.budgetWon} performance={assessPerformance(candidate.parts, goal)} compat={compat} />
    <dl className="platform-products">{rows.map(([label, product, info, description]) =>
      <div key={label}>
        <dt>{label}</dt>
        <dd><strong>{product?.name ?? description}</strong><small>{info}</small></dd>
        <dd>{product ? <PriceLine product={product} /> : <span>추가 비용 없음</span>}</dd>
      </div>)}</dl>
    <p className="planner-caveat">구매 전 메인보드의 CPU 지원 목록과 BIOS 버전, 케이스 크기, 쿨러 장착 규격을 확인하세요.</p>
    <CompatibilitySummary compat={compat} hasGpu={drafts.some((part) => part.type === 'GPU')} />
    <CompatibilityFooter compat={compat} onLinkParts={onLinkParts} />
    {attributions.map((a) => <p className="planner-source" key={a.url}>{a.notice}{' '}
      <a href={a.url} target="_blank" rel="noreferrer">{a.name}</a> · <a href={a.licenseUrl} target="_blank" rel="noreferrer">{a.license}</a></p>)}
  </div>
}
