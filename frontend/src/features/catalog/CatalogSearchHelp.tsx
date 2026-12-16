import type { PartType } from '../pc-scan/types.ts'

const EXAMPLES: Partial<Record<PartType, string>> = {
  CPU: '9600X 또는 245K',
  COOLER: 'NH-U12S 또는 AK400',
  MOTHERBOARD: 'B650M MORTAR WIFI',
  RAM: 'Trident Z5 Neo',
  GPU: 'RTX 5060 VENTUS',
  STORAGE: '990 PRO 1TB',
  PSU: 'A750GL PCIE5 II 또는 CP-9020257-KR',
  CASE: 'AP201 또는 NR200',
}

export function CatalogSearchHelp({ type, mode, keyword, onShowModels }: {
  type: PartType
  keyword: string
  mode: 'product' | 'model'
  onShowModels?: () => void
}) {
  return <div className="catalog-no-match">
    <strong>{keyword ? '일치하는' : '등록된'} {mode === 'product' ? '제품' : '모델'}이 없습니다.</strong>
    {keyword && (mode === 'product' ? <>
      <p>핵심 모델명{EXAMPLES[type] && `(${EXAMPLES[type]})`}이나 정확한 부품번호로 다시 검색해 보세요.</p>
    </> : <>
      <p>{type === 'RAM' ? 'DDR5나 모듈 용량 같은 규격' : type === 'GPU' ? '그래픽 칩 모델명' : '짧은 모델명'}으로 다시 검색해 보세요.
        부품번호는 ‘제품 연결’에서 검색할 수 있습니다.</p>
    </>)}
    {onShowModels && <button type="button" className="button button--ghost" onClick={onShowModels}>모델만 확인으로 찾기</button>}
  </div>
}
