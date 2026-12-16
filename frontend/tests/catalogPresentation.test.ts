import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { shorterCatalogQuery } from '../src/features/catalog/catalogSearchState.ts'
import { catalogSpecSummary, formatCatalogPrice, formatProjectPrice, ramKitLabel, specificationRows } from '../src/features/catalog/catalogPresentation.ts'
import type { CatalogPriceStatus, CatalogProduct, CurrentPrice, ReferenceEstimate } from '../src/features/catalog/catalogTypes.ts'

const price: CurrentPrice = { amountKrw: 123456, sourceName: 'DANAWA', sourceUrl: 'https://shop.example/p/1', observedAt: '2026-10-06T01:00:00Z' }
const sharedStatus = (overrides: Partial<CatalogPriceStatus> = {}): CatalogPriceStatus => ({
  origin: 'SHARED', lookupStatus: 'OK', freshness: 'FRESH', catalogVersion: 'pilot-2026-10-10-v1',
  checkedAt: '2026-10-10T12:00:00Z', lastSuccessAt: '2026-10-10T11:00:00Z', includedInTotal: true, ...overrides,
})

test('짧은 재검색 제안은 부품 종류별로 검색어에 있는 모델명이나 규격만 사용한다', () => {
  assert.equal(shorterCatalogQuery('GPU', 'MSI GTX1660SUPER 6GB'), '1660')
  assert.equal(shorterCatalogQuery('GPU', 'Arc B580 Challenger 12GB'), 'B580')
  assert.equal(shorterCatalogQuery('CPU', 'i7-12700F'), '12700')
  assert.equal(shorterCatalogQuery('MOTHERBOARD', 'MSI B760M-P DDR4'), 'B760')
  assert.equal(shorterCatalogQuery('RAM', 'FURY DDR4-3200 16GB'), 'DDR4')
  assert.equal(shorterCatalogQuery('STORAGE', 'Samsung 990 Pro 1TB'), '990')
  assert.equal(shorterCatalogQuery('CASE', 'NR200 Black'), 'NR200')
  assert.equal(shorterCatalogQuery('COOLER', 'AK400 ZERO DARK'), 'AK400')
  assert.equal(shorterCatalogQuery('PSU', 'MAG A650BN'), '650')
  assert.equal(shorterCatalogQuery('GPU', ' 1660 '), null)
  assert.equal(shorterCatalogQuery('GPU', 'RTX 8GB'), null)
  assert.equal(shorterCatalogQuery('GPU', '123456789'), null)
  assert.equal(shorterCatalogQuery('STORAGE', '1000GB'), null)
  assert.equal(shorterCatalogQuery('MONITOR', '24인치'), null)
})

test('CPU 쿨러는 냉각 방식·치수·팬 지름과 제조사가 명시한 소켓을 구분한다', () => {
  const spec = { coolingType: 'AIR', heightMm: 155, widthMm: 127, depthMm: 97.5, fanDiameterMm: 120,
    supportedSockets: ['LGA1700', 'AM5', 'AM4'] }
  assert.deepEqual(specificationRows('COOLER', spec), [
    ['냉각 방식', '공랭'], ['높이', '155 mm'], ['너비', '127 mm'], ['깊이', '97.5 mm'],
    ['팬 지름', '120 mm'], ['지원 소켓', 'LGA1700, AM5, AM4'],
  ])
  const partial = specificationRows('COOLER', { ...spec, supportedSockets: [], fanDiameterMm: null })
  assert.deepEqual(partial.slice(-2), [['팬 지름', '미확인'], ['지원 소켓', '미확인']])
})

test('부품 가격은 출처에 관계없이 한 금액만 표시하고 확인된 관측을 우선한다', () => {
  const preview = JSON.parse(readFileSync(new URL('../../data/catalog-shared/reference-prices-preview-2026-10-10.json', import.meta.url), 'utf8'))
  const referenceEstimate = preview.products.find((p: { referenceEstimate: ReferenceEstimate }) => p.referenceEstimate.confidence === 'ESTIMATED').referenceEstimate as ReferenceEstimate
  const product = { currentPrice: null, referenceEstimate } as CatalogProduct
  const expected = `${referenceEstimate.amountKrw.toLocaleString('ko-KR')}원`
  assert.equal(formatProjectPrice(product), expected)
  assert.equal(product.currentPrice, null)
  assert.equal(formatProjectPrice({ ...product, currentPrice: price }), '123,456원')
  assert.equal(formatProjectPrice({ ...product, currentPrice: price,
    priceStatus: sharedStatus({ freshness: 'EXPIRED', includedInTotal: false }) }), '123,456원')
  assert.equal(formatProjectPrice({ ...product, currentPrice: price,
    priceStatus: sharedStatus({ lookupStatus: 'UNAVAILABLE', includedInTotal: false }) }), '123,456원')
  assert.equal(formatProjectPrice({ ...product, currentPrice: price,
    priceStatus: sharedStatus({ lookupStatus: 'UNAVAILABLE', lastSuccessAt: null, includedInTotal: false }) }), expected)
  const launch = preview.products.find((p: { referenceEstimate: ReferenceEstimate }) => p.referenceEstimate.basis === 'LAUNCH_PRICE').referenceEstimate as ReferenceEstimate
  assert.equal(formatProjectPrice({ currentPrice: null, referenceEstimate: launch } as CatalogProduct),
    `${launch.amountKrw.toLocaleString('ko-KR')}원`)
})

test('잘못된 가격은 표시하지 않고 계산에 쓸 수 있는 다른 가격이 있으면 그 금액을 표시한다', () => {
  const product = { type: 'CPU', currentPrice: price, referenceEstimate: { amountKrw: 90000 } } as CatalogProduct
  for (const amountKrw of [0, -1, 123.4, Number.NaN, Number.POSITIVE_INFINITY, 1_000_000_000_000]) {
    const invalid = { ...product, currentPrice: { ...price, amountKrw } }
    assert.equal(formatProjectPrice(invalid), '90,000원')
    assert.equal(formatProjectPrice({ ...invalid, referenceEstimate: { ...product.referenceEstimate!, amountKrw } }), '가격 미확인')
  }
})

test('SSD 십진 광고 용량·실제 공표 치수와 SATA 비해당을 구분한다', () => {
  const sata = Object.fromEntries(specificationRows('STORAGE', { storageKind: 'SSD', advertisedCapacityGb: 1000,
    capacityBytes: 1_000_000_000_000, capacityBasis: 'DECIMAL_GB', formFactor: 'TWO_POINT_FIVE_INCH',
    busInterface: 'SATA', pcieVersion: null, pcieLanes: null, nvmeVersion: null, heatsinkIncluded: false }))
  assert.equal(sata['제조사 표시 용량'], '1,000 GB')
  assert.equal(sata['명목 용량'], '1,000,000,000,000 bytes')
  assert.equal(sata['PCIe 세대'], '해당 없음')
  assert.equal(sata['M.2 키'], '해당 없음')
  assert.equal(sata['SATA 버전'], '미확인')
  assert.equal(sata['방열판 포함'], '미포함')
  const nvme = Object.fromEntries(specificationRows('STORAGE', { busInterface: 'PCIE', formFactor: 'M2',
    lengthMm: 80.15, widthMm: 22.15, dimensionsBasis: 'MANUFACTURER_MAXIMUM', heatsinkIncluded: null }))
  assert.equal(nvme['길이'], '80.15 mm')
  assert.equal(nvme['SATA 버전'], '해당 없음')
  assert.equal(nvme['방열판 포함'], '미확인')
})

test('가격 미확정·자료 부족을 0원으로 표시하지 않는다', () => {
  assert.equal(formatCatalogPrice({ amountKrw: null, status: 'UNCONFIRMED', updatedAt: '' }), '가격 미확정')
  assert.equal(formatCatalogPrice({ amountKrw: null, status: 'INSUFFICIENT_HISTORY', updatedAt: '' }), '가격 자료 부족')
  assert.equal(formatCatalogPrice({ amountKrw: 123456.78, status: 'CONFIRMED', updatedAt: '' }), '123,456.78원')
})

test('상품가와 참고 가격이 모두 없으면 가격 미확인으로 표시한다', () => {
  const product = { currentPrice: null, referenceEstimate: null } as CatalogProduct
  assert.equal(formatProjectPrice(product), '가격 미확인')
  const noPrice = sharedStatus({ lookupStatus: 'NO_PRICE', freshness: 'NO_PRICE', includedInTotal: false })
  const unknown = { ...noPrice, lookupStatus: 'UNKNOWN_PRODUCT' as const }
  const unavailable = sharedStatus({ lookupStatus: 'UNAVAILABLE', includedInTotal: false })
  for (const priceStatus of [noPrice, unknown, unavailable]) {
    assert.equal(formatProjectPrice({ ...product, priceStatus }), '가격 미확인')
  }
})

test('부품 목록에 CPU·그래픽카드·메인보드별 핵심 제원을 한 줄로 표시한다', () => {
  assert.equal(catalogSpecSummary('CPU', { socketCode: 'LGA1700', coreCount: 14, threadCount: 20 }),
    'LGA1700 · 14코어 · 20스레드')
  assert.equal(catalogSpecSummary('GPU', { vramBytes: 12 * 1024 ** 3, lengthMm: 285.5, cardPowerW: 200, psuRequirementW: 650 }),
    'VRAM 12 GiB · 285.5 mm · 200 W')
  assert.equal(catalogSpecSummary('MOTHERBOARD', { socketCode: 'AM5', chipset: 'B650', memoryType: 'DDR5' }),
    'AM5 · B650 · DDR5')
})

test('RAM 목록은 모듈당 용량과 묶음 개수를 구분하고 누락된 수량을 추정하지 않는다', () => {
  const spec = { memoryType: 'DDR5', moduleCapacityBytes: 16 * 1024 ** 3, moduleCount: 2, dataRateMts: 6000 }
  assert.equal(catalogSpecSummary('RAM', spec), 'DDR5 · 16 GiB × 2개 · 6,000 MT/s')
  assert.equal(catalogSpecSummary('RAM', { ...spec, moduleCount: null }), 'DDR5 · 개당 16 GiB · 6,000 MT/s')
  assert.equal(catalogSpecSummary('RAM', { ...spec, moduleCapacityBytes: null }), 'DDR5 · 6,000 MT/s')
})

test('목록 제원이 없거나 지원하지 않는 부품은 요약을 생략하고 불완전한 값은 채워 넣지 않는다', () => {
  assert.equal(catalogSpecSummary('CPU'), '')
  assert.equal(catalogSpecSummary('PSU', { ratedPowerW: 850, lengthMm: 140 }), '')
  assert.equal(catalogSpecSummary('GPU', { vramBytes: 0, lengthMm: NaN, cardPowerW: null, psuRequirementW: 600 }), '')
  assert.equal(catalogSpecSummary('CPU', { socketCode: '  ', coreCount: 6, threadCount: 1.5 }), '6코어')
  assert.equal(catalogSpecSummary('MOTHERBOARD', { socketCode: ' AM4 ', chipset: null, memoryType: 'DDR4' }), 'AM4 · DDR4')
})

test('RAM은 모듈당 용량·묶음 개수·합계를 구분한다', () => {
  const specs = { moduleCapacityBytes: 16 * 1024 ** 3, moduleCount: 2 }
  assert.equal(ramKitLabel(specs), '16 GiB × 2개 = 총 32 GiB')
  const rows = Object.fromEntries(specificationRows('RAM', specs))
  assert.equal(rows['모듈 1개당 용량'], '16 GiB')
  assert.equal(rows['제품 구성 모듈 수'], '2 개')
  assert.equal(ramKitLabel({ moduleCapacityBytes: null, moduleCount: 2 }), '제품 구성 미확인')
})

test('모니터 OC·기본 주사율·미확인과 미지원 값을 구분한다', () => {
  const rows = Object.fromEntries(specificationRows('MONITOR', { nativeWidthPx: 2560, nativeHeightPx: 1440,
    nativeStandardRefreshHz: 165, hasRefreshOverclock: true, nativeOcRefreshHz: 180, activePowerW: null }))
  assert.equal(rows['기본 해상도'], '2560 × 1440')
  assert.equal(rows['기본 해상도 최대 주사율'], '165 Hz')
  assert.equal(rows['오버클록 최대 주사율'], '180 Hz')
  assert.equal(rows['사용 중 전력'], '미확인')
  for (const [value, label] of [[false, '미지원'], [null, '미확인']] as const) {
    assert.equal(Object.fromEntries(specificationRows('MONITOR', { hasRefreshOverclock: value }))['주사율 오버클록 지원'], label)
  }
})

test('GPU 보조전원 미확인·없음·알려진 규격을 구분한다', () => {
  const format = (specs: Parameters<typeof specificationRows>[1]) => Object.fromEntries(specificationRows('GPU', specs))['보조전원 단자']
  assert.equal(format({ powerConnectorsKnown: false, powerConnectors: [] }), '미확인')
  assert.equal(format({ powerConnectorsKnown: true, powerConnectors: [] }), '없음')
  assert.equal(format({ powerConnectorsKnown: true, powerConnectors: [{ connectorType: 'PCIE_12VHPWR', connectorCount: 1 }] }), '12VHPWR 16핀 × 1')
})

test('파워 플러그 수·독립 케이블 수·출력은 서로 구분해서 표시한다', () => {
  const rows = Object.fromEntries(specificationRows('PSU', {
    ratedPowerW: 850, formFactor: 'ATX', atxVersion: '3.1', lengthMm: 140,
    powerConnectorsKnown: true, powerConnectors: [
      { connectorType: 'PCIE_6_2PIN', connectorCount: 4, independentCableCount: 2, maxPowerW: null },
      { connectorType: 'PCIE_16PIN_UNSPECIFIED', connectorCount: 1, independentCableCount: 1, maxPowerW: 600 },
    ],
  }))
  assert.equal(rows['정격 출력'], '850 W')
  assert.equal(rows['ATX 전원 규격'], '3.1')
  assert.equal(rows['깊이'], '140 mm')
  assert.match(rows['제공 전원 플러그'], /PCIe 6\+2핀 × 4 \(독립 케이블 2개\)/)
  assert.match(rows['제공 전원 플러그'], /16핀 \(세부 규격 미확인\) × 1 \(독립 케이블 1개, 케이블당 600 W\)/)
  const unknown = Object.fromEntries(specificationRows('PSU', { powerConnectorsKnown: true,
    powerConnectors: [{ connectorType: 'PCIE_6_2PIN', connectorCount: 2, independentCableCount: null, maxPowerW: null }] }))
  assert.match(unknown['제공 전원 플러그'], /독립 케이블 미확인/)
})

test('케이스 지원 목록과 조건부 공간·미확인을 표시한다', () => {
  const rows = Object.fromEntries(specificationRows('CASE', {
    motherboardFormFactorsKnown: true, motherboardFormFactors: ['MICRO_ATX', 'MINI_ITX'],
    psuFormFactorsKnown: true, psuFormFactors: ['ATX'], maxGpuLengthMm: 338,
    maxGpuHeightMm: null, gpuClearanceConditions: '파워 위치와 길이에 따라 공간이 달라집니다.',
  }))
  assert.equal(rows['지원 메인보드 규격'], 'Micro-ATX, Mini-ITX')
  assert.equal(rows['지원 파워 규격'], 'ATX')
  assert.equal(rows['그래픽카드 최대 길이'], '338 mm')
  assert.equal(rows['그래픽카드 최대 높이'], '미확인')
  assert.equal(rows['그래픽카드 공간 조건'], '파워 위치와 길이에 따라 공간이 달라집니다.')
  assert.equal(Object.fromEntries(specificationRows('CASE', { psuFormFactorsKnown: false, psuFormFactors: [] }))['지원 파워 규격'], '미확인')
})

test('CPU는 총 코어·P/E 코어·각 클럭과 TDP·PBP·MTP를 구분한다', () => {
  const rows = Object.fromEntries(specificationRows('CPU', {
    coreCount: 14, threadCount: 20, baseClockMhz: null, boostClockMhz: 5100,
    performanceCoreCount: 6, efficientCoreCount: 8,
    performanceCoreBaseClockMhz: 3500, efficientCoreBaseClockMhz: 2600,
    performanceCoreBoostClockMhz: 5100, efficientCoreBoostClockMhz: 3900,
    tdpW: null, processorBasePowerW: 125, maximumTurboPowerW: 181,
  }))
  assert.equal(rows['총 코어'], '14 개')
  assert.equal(rows['스레드'], '20 개')
  assert.equal(rows['P코어 (성능 코어)'], '6 개')
  assert.equal(rows['E코어 (효율 코어)'], '8 개')
  assert.equal(rows['기본 클럭'], undefined)
  assert.equal(rows['최대 부스트'], '5,100 MHz')
  assert.equal(rows['P코어 기본 클럭'], '3,500 MHz')
  assert.equal(rows['E코어 기본 클럭'], '2,600 MHz')
  assert.equal(rows['P코어 최대 터보'], '5,100 MHz')
  assert.equal(rows['E코어 최대 터보'], '3,900 MHz')
  assert.equal(rows['TDP'], '미확인')
  assert.equal(rows['기본 전력 (PBP)'], '125 W')
  assert.equal(rows['최대 터보 전력 (MTP)'], '181 W')
})

test('기존 CPU와 코어 유형 없음·미확인을 표시할 때 추가 수치를 추정하지 않는다', () => {
  const legacy = Object.fromEntries(specificationRows('CPU', { coreCount: 6, baseClockMhz: 3600, tdpW: 65 }))
  assert.equal(legacy['기본 클럭'], '3,600 MHz')
  assert.equal(legacy['TDP'], '65 W')
  assert.equal(legacy['기본 전력 (PBP)'], '미확인')
  assert.equal(legacy['최대 터보 전력 (MTP)'], '미확인')
  assert.equal(legacy['P코어 (성능 코어)'], '미확인')
  assert.equal(legacy['E코어 (효율 코어)'], '미확인')
  const noEfficient = Object.fromEntries(specificationRows('CPU', {
    performanceCoreCount: 6, efficientCoreCount: 0, baseClockMhz: 2500,
    efficientCoreBaseClockMhz: null, efficientCoreBoostClockMhz: null,
  }))
  assert.equal(noEfficient['E코어 (효율 코어)'], '0 개')
  assert.equal(noEfficient['기본 클럭'], '2,500 MHz')
  assert.equal(noEfficient['E코어 기본 클럭'], '해당 없음')
  assert.equal(noEfficient['E코어 최대 터보'], '해당 없음')
})
