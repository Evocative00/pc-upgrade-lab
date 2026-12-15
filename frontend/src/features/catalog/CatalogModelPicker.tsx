import { useState } from 'react'
import type { PartDraft } from '../pc/types.ts'
import type { CatalogModel } from './catalogTypes.ts'

function UnlinkedNotice({ current }: { current?: PartDraft }) {
  return <p className="catalog-effect">{current?.catalogProductId
    ? '현재 제품 연결이 해제되고 이 부품의 가격은 합계에 포함되지 않습니다.'
    : '판매 제품과 가격은 연결되지 않습니다.'}</p>
}

export function CatalogModelPreview({ model, current, onSelect }: {
  model: CatalogModel; current?: PartDraft; onSelect: (model: CatalogModel) => void
}) {
  const group = model.kind === 'RAM_SPEC_GROUP'
  return <section className="catalog-detail" aria-label="모델 정보">
    <div className="catalog-detail__body">
      <p className="muted">{model.manufacturer} · {group ? 'RAM 규격군' : model.kind === 'GPU_CHIP_MODEL' ? '그래픽 칩' : '부품 모델'}</p>
      <h3>{model.modelName}</h3>
      {model.family && <p>{model.family} {model.series}</p>}
      <p>{group ? '같은 규격의 메모리를 묶은 정보입니다. 장착한 모듈 수와 개당 용량은 부품 입력란에서 확인하세요.'
        : model.kind === 'GPU_CHIP_MODEL' ? '그래픽 칩만 기록합니다. 카드 길이와 전원 규격은 판매 제품에 따라 달라집니다.'
        : '세부 제품 번호를 모를 때 모델명만 기록할 수 있습니다.'}</p>
    </div>
    <div className="catalog-commit">
      <UnlinkedNotice current={current} />
      <button className="button button--primary" type="button" onClick={() => onSelect(model)}>
        {group ? '이 규격군만 기록' : '이 모델만 기록'}
      </button>
    </div>
  </section>
}

export function ManualEntry({ initial, current, onManual }: {
  initial: string; current?: PartDraft; onManual: (name: string) => void
}) {
  const [value, setValue] = useState(initial)
  const name = value.trim()
  return <section className="catalog-detail" aria-label="부품 이름 직접 입력">
    <div className="catalog-detail__body">
      <h3>부품 이름 직접 입력</h3>
      <label className="catalog-name">부품 이름
        <input autoFocus type="text" value={value} maxLength={255} placeholder="제조사와 모델명"
          onChange={event => setValue(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault()
          }} />
      </label>
      <p>입력한 이름으로 기록합니다. 카탈로그에서 제품을 찾으면 나중에 연결할 수 있습니다.</p>
    </div>
    <div className="catalog-commit">
      <UnlinkedNotice current={current} />
      <button className="button button--primary" type="button" disabled={!name || name.length > 255}
        onClick={() => onManual(name)}>이 이름으로 입력</button>
    </div>
  </section>
}
