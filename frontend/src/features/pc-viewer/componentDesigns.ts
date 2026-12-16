import type { CatalogDetail } from '../catalog/catalogTypes.ts'
import { referenceOnly } from '../catalog/productIdentity.ts'
import { catalogProductRender, renderProducts, type ProductRender } from '../catalog/productRenders.ts'
import type { PartInput } from '../pc-scan/types.ts'
import { gpuProfiles, isGpuKey, type GpuKey } from './gpuProfiles.ts'

// 제품 상세·추천 이미지·3D가 같은 식별 정보를 쓴다. Three와 기하는 뷰어를 열 때만 로드한다.
function profile<T extends ProductRender>(entry: T, size: string) {
  return { type: entry.kind as T['kind'], canonicalId: entry.canonicalId, sku: entry.partNumber,
    name: `${entry.manufacturer} ${entry.modelName}`, size, source: entry.manufacturerUrl }
}

function card(key: Exclude<GpuKey, 'pulse'>) {
  const { length, width, height } = gpuProfiles[key]
  return profile(renderProducts[key], `${length} × ${width} × ${height} mm`)
}

export const components = {
  core12700f: profile(renderProducts.core12700f, 'LGA1700 · 45 × 37.5 mm'),
  beast16: profile(renderProducts.beast16, 'DDR4 · 개당 8GB · 높이 34 mm'),
  ripjaws32: profile(renderProducts.ripjaws32, 'DDR4 · 개당 16GB · 높이 42 mm'),
  ventus1660: card('ventus1660'),
  ventus: card('ventus'),
  ventus3080: card('ventus3080'),
  challengerA580: card('challengerA580'),
  challengerB580: card('challengerB580'),
  pulse7600: card('pulse7600'),
  pulse: {
    type: 'GPU', canonicalId: '74721e70-72ea-3613-8e19-4455485a72e3', sku: '11350-03-20G',
    name: 'Sapphire PULSE Radeon RX 9060 XT OC 16GB', size: '240 × 111.25 × 46.08 mm',
    source: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9060-xt-16g-gddr6',
  },
  pulse7900: card('pulse7900'),
  pulse9070: card('pulse9070'),
} as const

export type ComponentKey = keyof typeof components
const keys = Object.keys(components) as ComponentKey[]

export function matchComponent(part: PartInput, { product, specification }: CatalogDetail): ComponentKey | undefined {
  const key = keys.find(k => components[k].canonicalId === product.canonicalId)
  if (!key || components[key].type !== part.type || product.type !== part.type || referenceOnly(product)) return
  // 기존 검증 상품과 달리 초기 카탈로그의 제품은 해당 분류 그대로 모델 참고로만 허용한다.
  const physical = key === 'ventus' || key === 'pulse'
  if (product.identityKind !== (physical ? 'PHYSICAL_VARIANT' : 'LEGACY_UNCLASSIFIED')) return
  if (key === 'pulse') {
    if (product.partNumber !== components.pulse.sku || product.manufacturer + ' ' + product.modelName !== components.pulse.name) return
  } else if (!catalogProductRender(product, specification)) return
  if (part.type === 'RAM' && (part.specs.capacityBytes != null && part.specs.capacityBytes !== specification.moduleCapacityBytes ||
    part.specs.memoryType != null && part.specs.memoryType !== 'DDR4')) return
  if (isGpuKey(key)) {
    const vram = (key === 'pulse' ? 16 : renderProducts[key].vramGiB) * 1024 ** 3
    if (part.specs.vramBytes != null && part.specs.vramBytes !== vram ||
      specification.vramBytes != null && specification.vramBytes !== vram) return
  }
  return key
}
