import type { PartType } from '../pc-scan/types.ts'
import { shorterCatalogQuery } from './catalogSearchState.ts'

export function CatalogSearchHelp({ type, mode, keyword, onSearch, onSwitch }: {
  type: PartType
  keyword: string
  mode: 'product' | 'model'
  onSearch: (keyword: string) => void
  onSwitch?: () => void
}) {
  const product = mode === 'product'
  const shorter = shorterCatalogQuery(type, keyword)
  return <div className="catalog-no-match">
    <strong>{keyword ? '일치하는' : '등록된'} {product ? '제품' : '모델'}이 없습니다.</strong>
    {keyword && <p>{product
      ? '제조사나 용량을 빼고 모델명만 입력하거나 정확한 부품번호로 찾아보세요.'
      : '모델명을 짧게 입력해 보세요. 부품번호는 제품 연결에서 검색할 수 있습니다.'}</p>}
    {keyword && (shorter || onSwitch) && <div className="catalog-search-actions">
      {shorter && <button type="button" className="button button--ghost" onClick={() => onSearch(shorter)}>
        ‘{shorter}’ 검색
      </button>}
      {onSwitch && <button type="button" className="button button--ghost" onClick={onSwitch}>
        {product ? '같은 검색어로 모델 찾기' : '같은 검색어로 제품 찾기'}
      </button>}
    </div>}
  </div>
}
