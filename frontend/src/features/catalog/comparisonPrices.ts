import type { CatalogProduct } from './catalogTypes.ts'

type ComparisonPrice = Pick<CatalogProduct, 'manufacturer' | 'modelName' | 'partNumber'> & {
  type: 'COOLER' | 'STORAGE' | 'PSU' | 'CASE' | 'CPU' | 'GPU'
  amountKrw: number
  replaces?: { amountKrw: number; observedAt: string } | { amountKrw: number; reviewedAt: string }
}

// 2026-12-15 시연용 금액. 실제 판매가나 가격 판단의 관측 기록으로 사용하지 않는다.
// 원본 가격을 보정할 때는 당시 금액과 시각이 모두 일치해야 한다. 새 자료에는 적용하지 않는다.
const referenceReview = '2026-10-10T14:21:39.957Z'
const prices = new Map<string, ComparisonPrice>([
  // 카탈로그 확장 13종
  ['da83964c-92c5-4a66-ac1b-0f2f86b33cf8', { type: 'COOLER', manufacturer: 'Noctua', modelName: 'NH-U12S',
    partNumber: null, amountKrw: 109_000 }],
  ['e892d604-c891-4839-86a3-24b3e58c00a9', { type: 'COOLER', manufacturer: 'DeepCool', modelName: 'AK400 ZERO DARK',
    partNumber: 'R-AK400-BKNNMN-G-2', amountKrw: 39_000 }],
  ['6afe7ec4-8c1b-4b3e-bf2d-3a278bbd05c9', { type: 'COOLER', manufacturer: 'Noctua', modelName: 'NH-L9a-AM5',
    partNumber: null, amountKrw: 79_000 }],
  ['6544495b-7ee3-43db-a990-feb8a0c10b34', { type: 'STORAGE', manufacturer: 'Samsung', modelName: '870 EVO 500GB',
    partNumber: 'MZ-77E500BW', amountKrw: 139_000 }],
  ['2332cfa8-505f-44cf-b05c-819a89505f3b', { type: 'STORAGE', manufacturer: 'Samsung', modelName: '970 EVO Plus 1TB',
    partNumber: 'MZ-V7S1T0BW', amountKrw: 239_000 }],
  ['5eb2558e-e8ea-49d3-a1fb-dab8f789782a', { type: 'STORAGE', manufacturer: 'Samsung', modelName: '990 PRO 2TB',
    partNumber: 'MZ-V9P2T0BW', amountKrw: 699_000 }],
  ['104b7f2f-d320-4df3-863c-b9089d6686ca', { type: 'STORAGE', manufacturer: 'Samsung', modelName: '9100 PRO 1TB',
    partNumber: 'MZ-VAP1T0BW', amountKrw: 469_000 }],
  ['e05fa5f2-e734-4434-8b1c-83f5bddb3643', { type: 'STORAGE', manufacturer: 'KIOXIA', modelName: 'EXCERIA PLUS G3 1TB',
    partNumber: 'LSD10Z001TG8', amountKrw: 219_000 }],
  ['86fad4a5-b8f1-4b4a-b65f-d42948d5507e', { type: 'PSU', manufacturer: 'MSI', modelName: 'MAG A550BN',
    partNumber: null, amountKrw: 62_000 }],
  ['c00a66f9-585b-42f8-9099-7001abfd1da9', { type: 'PSU', manufacturer: 'MSI', modelName: 'MAG A750BN PCIE5',
    partNumber: null, amountKrw: 82_000 }],
  ['6a75d5c8-af80-4743-a8d5-3349f3fe3ada', { type: 'PSU', manufacturer: 'Corsair', modelName: 'RM850x ATX 3.1',
    partNumber: 'CP-9020270-KR', amountKrw: 181_000 }],
  ['96b613c7-352a-4626-83cb-47edeb87ec9a', { type: 'CASE', manufacturer: 'Fractal Design', modelName: 'Pop Mini Air RGB Black TG Clear Tint',
    partNumber: 'FD-C-POR1M-06', amountKrw: 125_000 }],
  ['8f5aca31-bc07-4c57-943c-92a459f9b858', { type: 'CASE', manufacturer: 'Fractal Design', modelName: 'Pop 2 Air Black TG',
    partNumber: 'FD-C-POA2A-02', amountKrw: 159_000 }],
  // 기존 가격 미확인 5종
  ['dbf4bdec-6871-39bf-8765-338795b644e8', { type: 'PSU', manufacturer: 'MSI', modelName: 'MAG A750GL PCIE5 II',
    partNumber: null, amountKrw: 139_000 }],
  ['0d0ffb4a-7815-37c1-a988-0b0ce0ba6917', { type: 'PSU', manufacturer: 'MSI', modelName: 'MAG A850GL PCIE5 II',
    partNumber: null, amountKrw: 159_000 }],
  ['339c869d-4db6-38c4-a32a-cc488058616f', { type: 'PSU', manufacturer: 'Corsair', modelName: 'SF1000 Platinum (2024)',
    partNumber: 'CP-9020257-KR', amountKrw: 319_000 }],
  ['084baffd-2ae4-3ada-b49d-3c1457d0b73c', { type: 'CASE', manufacturer: 'ASUS', modelName: 'Prime AP201 Mesh Black',
    partNumber: '90DC00G0-B39000', amountKrw: 99_000 }],
  ['c3306ba5-4f2d-3d66-865b-4650cd4f363d', { type: 'CASE', manufacturer: 'Cooler Master', modelName: 'MasterBox NR200 Black',
    partNumber: 'MCB-NR200-KNNN-S00', amountKrw: 109_000 }],
  // 같은 용도에서 가격 차이가 크게 역전된 기존 CPU·GPU의 특정 스냅샷
  ['cb11f240-2d1d-32a8-af69-ae3645dd8037', { type: 'CPU', manufacturer: 'AMD', modelName: 'Ryzen 9 7950X',
    partNumber: '100-100000514WOF', amountKrw: 795_000, replaces: { amountKrw: 1_840_490, observedAt: '2026-10-10T10:26:37.901Z' } }],
  ['fcf16199-884c-36a3-94c1-b36b1abc206c', { type: 'CPU', manufacturer: 'Intel', modelName: 'Core i7-12700KF',
    partNumber: 'BX8071512700KF', amountKrw: 419_000, replaces: { amountKrw: 494_000, observedAt: '2026-10-10T08:10:32.249Z' } }],
  ['0f41a56a-4b08-3997-9ed9-0e61402c91c3', { type: 'CPU', manufacturer: 'Intel', modelName: 'Core i7-13700KF',
    partNumber: 'BX8071513700KF', amountKrw: 529_000, replaces: { amountKrw: 688_000, reviewedAt: referenceReview } }],
  ['b588c48e-d605-3a0a-9f68-6b56f8a1ffcf', { type: 'GPU', manufacturer: 'MSI', modelName: 'GeForce GTX 1080 Ti GAMING X 11G',
    partNumber: null, amountKrw: 440_000, replaces: { amountKrw: 883_000, reviewedAt: referenceReview } }],
  ['62571053-cdfa-34fb-828f-bc138f080fb4', { type: 'GPU', manufacturer: 'MSI', modelName: 'GeForce GTX 1080 GAMING X 8G',
    partNumber: null, amountKrw: 420_000, replaces: { amountKrw: 594_000, reviewedAt: referenceReview } }],
  ['3668c7fb-058a-3b6d-91de-ba789660a74e', { type: 'GPU', manufacturer: 'ASRock', modelName: 'Intel Arc A770 Phantom Gaming 16GB OC',
    partNumber: 'A770 PG 16GO', amountKrw: 795_000, replaces: { amountKrw: 1_450_000, reviewedAt: referenceReview } }],
  ['83b139a5-1b56-364b-8dfd-682b964a6f57', { type: 'GPU', manufacturer: 'Sapphire', modelName: 'PULSE Radeon RX 5700 XT 8GB',
    partNumber: '11293-01-20G', amountKrw: 425_000, replaces: { amountKrw: 543_000, reviewedAt: referenceReview } }],
])

export function comparisonAmount(product: CatalogProduct): number | null {
  const { canonicalId, type, manufacturer, modelName, partNumber, currentPrice, referenceEstimate } = product
  const price = canonicalId && prices.get(canonicalId)
  if (!price || price.type !== type || price.manufacturer !== manufacturer ||
    price.modelName !== modelName || price.partNumber !== partNumber) return null

  const old = price.replaces
  if (!old) return !currentPrice && !referenceEstimate ? price.amountKrw : null
  if ('observedAt' in old) {
    return currentPrice?.observedAt === old.observedAt && currentPrice.amountKrw === old.amountKrw ? price.amountKrw : null
  }
  return !currentPrice && referenceEstimate?.reviewedAt === old.reviewedAt &&
    referenceEstimate.amountKrw === old.amountKrw ? price.amountKrw : null
}
