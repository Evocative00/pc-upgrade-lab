import type { CatalogDetail, CatalogModel, CatalogProduct } from '../catalog/catalogTypes.ts'
import type { PartInput } from '../pc-scan/types.ts'
import { components } from './componentDesigns.ts'

// 판매 상품, 모델 참조 행, 독립 모델의 공통 ID는 각각 다른 네임스페이스다.
// 기하 모듈은 뷰어가 열린 다음에만 로드한다.
export const cases = {
  pop: {
    type: 'CASE', canonicalId: '5ffeb16d-2a45-331f-9630-3de784ef358e', sku: 'FD-C-POA1A-01',
    name: 'Fractal Design Pop Air Black Solid', size: '215 × 454 × 473.5 mm',
    source: 'https://www.fractal-design.com/products/cases/pop-series/pop-air/pop-air-black-solid/',
  },
  ap201: {
    type: 'CASE', canonicalId: '084baffd-2ae4-3ada-b49d-3c1457d0b73c', sku: '90DC00G0-B39000',
    name: 'ASUS Prime AP201 Mesh Black', size: '205 × 350 × 460 mm',
    source: 'https://www.asus.com/sg/motherboards-components/cases/prime/asus-prime-ap201-microatx-case/techspec/',
  },
  nr200: {
    type: 'CASE', canonicalId: 'c3306ba5-4f2d-3d66-865b-4650cd4f363d', sku: 'MCB-NR200-KNNN-S00',
    name: 'Cooler Master MasterBox NR200 Black', size: '185 × 292 × 376 mm',
    source: 'https://www.coolermaster.com/en-us/products/masterbox-nr200.html',
  },
} as const

export const boards = {
  proB760: {
    type: 'MOTHERBOARD', canonicalId: '04008807-a4e5-3ff0-b042-1b8d8e692170', sku: null, modelId: null,
    name: 'MSI PRO B760M-P DDR4', size: 'Micro-ATX · 243.84 × 243.84 mm',
    source: 'https://www.msi.com/Motherboard/PRO-B760M-P-DDR4/Specification',
  },
  tuf: {
    type: 'MOTHERBOARD', canonicalId: 'f5d69333-0ab1-382d-bc72-9434811daccf', sku: null,
    modelId: '3650ed66-d0bf-3906-9a1c-a77544ce34cf',
    name: 'ASUS TUF GAMING B860-PLUS WIFI', size: 'ATX · 305 × 244 mm',
    source: 'https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b860-plus-wifi/techspec/',
  },
  b650m: {
    type: 'MOTHERBOARD', canonicalId: 'cd5cb06e-c2c0-389d-97c2-94c7c53f0020', sku: 'MAG B650M MORTAR WIFI',
    modelId: '58ede536-a32a-3905-b9ad-2818d6653475',
    name: 'MSI MAG B650M MORTAR WIFI', size: 'Micro-ATX · 243.84 × 243.84 mm',
    source: 'https://www.msi.com/Motherboard/MAG-B650M-MORTAR-WIFI/Specification',
  },
  b860m: {
    type: 'MOTHERBOARD', canonicalId: '109952f9-01de-3293-9034-ab93de7f98d0', sku: null,
    modelId: 'c76cadd1-ceb2-3e7d-8d8b-5d9331a2ca32',
    name: 'MSI MAG B860M MORTAR WIFI', size: 'Micro-ATX · 243.84 × 243.84 mm',
    source: 'https://www.msi.com/Motherboard/MAG-B860M-MORTAR-WIFI/Specification',
  },
  proRS: {
    type: 'MOTHERBOARD', canonicalId: '656c192f-dfee-3cb1-893f-f0000cc8f53b', sku: null,
    modelId: '11350a6b-d7fc-37b6-8b33-5186eb815dda',
    name: 'ASRock B850M Pro RS', size: 'Micro-ATX · 244 × 244 mm',
    source: 'https://www.asrock.com/mb/AMD/B850M%20Pro%20RS/index.asp#Specification',
  },
  edge: {
    type: 'MOTHERBOARD', canonicalId: 'ed68f819-73eb-3cac-b2d2-b90ca6865d61', sku: null, modelId: null,
    name: 'MSI MPG B650I EDGE WIFI', size: 'Mini-ITX · 170 × 170 mm',
    source: 'https://www.msi.com/Motherboard/MPG-B650I-EDGE-WIFI/Specification',
  },
} as const

// 품번이 없는 Noctua 제품도 이름만으로 연결하지 않는다. 제품 공통 ID와 상세 응답을 함께 대조한다.
export const coolers = {
  u12s: {
    type: 'COOLER', canonicalId: 'da83964c-92c5-4a66-ac1b-0f2f86b33cf8', sku: null,
    name: 'Noctua NH-U12S', size: '125 × 158 × 71 mm',
    source: 'https://www.noctua.at/en/products/nh-u12s/specifications',
  },
  ak400: {
    type: 'COOLER', canonicalId: 'e892d604-c891-4839-86a3-24b3e58c00a9', sku: 'R-AK400-BKNNMN-G-2',
    name: 'DeepCool AK400 ZERO DARK', size: '127 × 155 × 97 mm',
    source: 'https://global.deepcool.com/products/Cooling/cpuaircoolers/AK400-ZERO-DARK-Performance-CPU-Cooler-1700-AM5/2022/16140.shtml',
  },
  l9a: {
    type: 'COOLER', canonicalId: '6afe7ec4-8c1b-4b3e-bf2d-3a278bbd05c9', sku: null,
    name: 'Noctua NH-L9a-AM5', size: '114 × 37 × 92 mm',
    source: 'https://www.noctua.at/en/products/nh-l9a-am5/specifications',
  },
} as const

export type CaseKey = keyof typeof cases
export type BoardKey = keyof typeof boards
export type CoolerKey = keyof typeof coolers
export const previews = { ...cases, ...boards, ...coolers, ...components }
export type PreviewKey = keyof typeof previews

function sameName(product: CatalogModel | CatalogProduct, name: string) {
  return product.manufacturer + ' ' + product.modelName === name
}

export function matchBoardModel(model: CatalogModel): BoardKey | undefined {
  if (model.type !== 'MOTHERBOARD' || model.kind !== 'BOARD_MODEL') return
  return (Object.keys(boards) as BoardKey[]).find(key => {
    const board = boards[key]
    return board.modelId !== null && model.canonicalId === board.modelId && sameName(model, board.name)
  })
}

// 시연 보드는 독립 모델이나 검증된 판매 품번이 없는 초기 상품이다.
// 상세 응답과 수집 제원 중 확인된 항목이 하나라도 다르면 공통 외형을 유지한다.
const proB760Specs = {
  socketCode: 'LGA1700', chipset: 'B760', formFactor: 'MICRO_ATX',
  memoryType: 'DDR4', memoryFormFactor: 'DIMM', memorySlotCount: 4, maxMemoryBytes: 128 * 1024 ** 3, supportsEcc: false,
} as const

export function matchCatalogDesign(part: PartInput, { product, specification }: CatalogDetail): PreviewKey | undefined {
  if (product.type === 'CASE' || product.type === 'COOLER') {
    if (product.identityKind !== 'PHYSICAL_VARIANT') return
    const options = product.type === 'CASE' ? cases : coolers
    return (Object.keys(options) as (CaseKey | CoolerKey)[]).find(key => {
      const item = previews[key]
      return product.canonicalId === item.canonicalId && product.partNumber === item.sku && sameName(product, item.name)
    })
  }
  if (product.type !== 'MOTHERBOARD') return
  return (Object.keys(boards) as BoardKey[]).find(key => {
    const item = boards[key]
    if (product.partNumber !== item.sku || !sameName(product, item.name)) return false
    if (key === 'tuf' && product.identityKind === 'MODEL_REFERENCE') {
      return product.canonicalId === '688c711d-70d2-39f5-9642-d1c2a87d4bb7'
    }
    if (product.canonicalId !== item.canonicalId) return false
    if (key === 'proB760') {
      if (product.identityKind !== 'LEGACY_UNCLASSIFIED' || product.manufacturer !== 'MSI' ||
        product.role === 'INSTALLED_PC_REFERENCE' || product.modelId != null ||
        part.recognitionLevel != null || part.catalogModelId != null) return false
      return Object.entries(proB760Specs).every(([field, expected]) =>
        (specification[field] == null || specification[field] === expected) &&
        (part.specs[field] == null || part.specs[field] === expected))
    }
    const kind = key === 'tuf' ? 'PHYSICAL_VARIANT' : key === 'edge' ? 'LEGACY_UNCLASSIFIED' : 'MODEL_REFERENCE'
    return product.identityKind === kind
  })
}
