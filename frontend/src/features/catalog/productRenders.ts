import type { CatalogProduct, CatalogSpecification } from './catalogTypes.ts'
import { catalogIdentity, matchesIdentity, referenceOnly, type CatalogIdentity } from './productIdentity.ts'

export type ProductRender = CatalogIdentity & { manufacturerUrl: string; render: string } & (
  | { kind: 'CPU'; socketCode: string }
  | { kind: 'GPU'; vramGiB: number; chipset: string }
  | { kind: 'RAM'; moduleGiB: number; moduleCount: number }
)

// 부품 선택과 추천 미리보기에서 함께 쓰는 참고 이미지. 원본 사진 및 회전 프레임과 구분한다.
export const renderProducts = {
  core12700f: {
    canonicalId: 'bbb86d7d-b822-3488-8fbf-62f25a0d64df', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i7-12700F', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/134592/intel-core-i712700f-processor-25m-cache-up-to-4-90-ghz/specifications.html',
    render: 'i7-12700f.webp', socketCode: 'LGA1700',
  },
  ventus1660: {
    canonicalId: '4213982f-d6df-37e8-8854-3773db974b30', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1660 SUPER VENTUS XS OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1660-SUPER-VENTUS-XS-OC/Specification',
    render: 'gtx-1660-super.webp', vramGiB: 6, chipset: 'GeForce GTX 1660 SUPER',
  },
  beast16: {
    canonicalId: '78d6e046-9b50-3b9e-8565-727df0146737', kind: 'RAM', manufacturer: 'Kingston',
    modelName: 'FURY Beast DDR4-3200 CL16 16GB (2x8GB)', partNumber: 'KF432C16BBK2/16',
    manufacturerUrl: 'https://www.kingston.com/datasheets/KF432C16BBK2_16.pdf',
    render: 'kingston-beast-16.webp', moduleGiB: 8, moduleCount: 2,
  },
  challengerB580: {
    canonicalId: '32ad6e3d-6369-31c9-9b63-98b11cba8955', kind: 'GPU', manufacturer: 'ASRock',
    modelName: 'Intel Arc B580 Challenger 12GB OC', partNumber: 'B580 CL 12GO',
    manufacturerUrl: 'https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20B580%20Challenger%2012GB%20OC/index.us.asp',
    render: 'arc-b580.webp', vramGiB: 12, chipset: 'Arc B580',
  },
  ventus3080: {
    canonicalId: '075551b2-65a6-315a-8f6e-b2e8fc616ad8', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3080 VENTUS 3X PLUS 10G OC LHR', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3080-VENTUS-3X-PLUS-10G-OC-LHR/Specification',
    render: 'rtx-3080.webp', vramGiB: 10, chipset: 'GeForce RTX 3080',
  },
  pulse7900: {
    canonicalId: 'fc413955-d4fd-38a2-804e-da71489a4769', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 7900 XT 20GB', partNumber: '11323-02-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7900-xt-20g-gddr6',
    render: 'rx-7900-xt.webp', vramGiB: 20, chipset: 'Radeon RX 7900 XT',
  },
  pulse9070: {
    canonicalId: '547658f3-ec37-3be1-a49c-de300de2b722', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 9070 16GB', partNumber: '11349-03-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9070-16g-gddr6',
    render: 'rx-9070.webp', vramGiB: 16, chipset: 'Radeon RX 9070',
  },
  ripjaws32: {
    canonicalId: '98163a70-96e7-3e4c-a5c5-c8c334637867', kind: 'RAM', manufacturer: 'G.SKILL',
    modelName: 'Ripjaws V DDR4-3200 32GB (2x16GB)', partNumber: 'F4-3200C16D-32GVK',
    manufacturerUrl: 'https://www.gskill.com/specification/165/184/1536110922/F4-3200C16D-32GVK-Specification',
    render: 'ripjaws-v-32.webp', moduleGiB: 16, moduleCount: 2,
  },
  challengerA580: {
    canonicalId: '635555ba-5a75-32e9-a8af-9ca5dab78d87', kind: 'GPU', manufacturer: 'ASRock',
    modelName: 'Intel Arc A580 Challenger 8GB OC', partNumber: 'A580 CL 8GO',
    manufacturerUrl: 'https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A580%20Challenger%208GB%20OC/index.us.asp',
    render: 'arc-a580.webp', vramGiB: 8, chipset: 'Arc A580',
  },
  ventus: {
    canonicalId: 'c9cdf3a7-9d2b-3742-bc00-4906b0dddeef', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 5060 8G VENTUS 2X OC', partNumber: 'G5060-8V2C',
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-5060-8G-VENTUS-2X-OC/Specification',
    render: 'rtx-5060.webp', vramGiB: 8, chipset: 'GeForce RTX 5060',
  },
  pulse7600: {
    canonicalId: '0d13a0a7-1460-33a2-8f25-828223ebb555', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 7600 8GB', partNumber: '11324-01-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7600-8g-gddr6',
    render: 'rx-7600.webp', vramGiB: 8, chipset: 'Radeon RX 7600',
  },
} as const satisfies Record<string, ProductRender>

export const productRenders: ProductRender[] = Object.values(renderProducts)

export function renderUrl(entry: ProductRender) {
  return `/planner-products/renders/${entry.render}`
}

export function matchesRenderSpec(entry: ProductRender, spec?: CatalogSpecification) {
  switch (entry.kind) {
    case 'RAM':
      // 두 장을 묘사한 키트는 모듈 수와 개당 용량이 명시된 경우에만 표시한다.
      return spec?.moduleCount === entry.moduleCount && spec.moduleCapacityBytes === entry.moduleGiB * 1024 ** 3 &&
        (spec.memoryType == null || spec.memoryType === 'DDR4') && (spec.dataRateMts == null || spec.dataRateMts === 3200)
    case 'GPU':
      return (spec?.vramBytes == null || spec.vramBytes === entry.vramGiB * 1024 ** 3) &&
        (spec?.chipset == null || spec.chipset === entry.chipset)
    case 'CPU':
      return spec?.socketCode == null || spec.socketCode === entry.socketCode
  }
}

export function catalogProductRender(product: CatalogProduct, specification: CatalogSpecification, listed = product) {
  if (referenceOnly(product) || referenceOnly(listed)) return
  const identity = catalogIdentity(product, listed)
  if (!identity) return
  return productRenders.find(entry => entry.kind === product.type &&
    matchesIdentity(entry, identity) && matchesRenderSpec(entry, specification))
}
