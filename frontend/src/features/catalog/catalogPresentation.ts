import type { PartType } from '../pc-scan/types.ts'
import type { CatalogProduct, CatalogSpecification, PowerConnector, PsuPowerConnector } from './catalogTypes.ts'

export function formatCatalogPrice(price: CatalogProduct['referencePrice']): string {
  if (price.status === 'INSUFFICIENT_HISTORY') return '가격 자료 부족'
  if (price.status !== 'CONFIRMED' || price.amountKrw === null) return '가격 미확정'
  return `${price.amountKrw.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}원`
}

export function formatProjectPrice(product: CatalogProduct): string {
  const price = product.currentPrice ?? product.referenceEstimate
  return price ? `${price.amountKrw.toLocaleString('ko-KR')}원` : '가격 미확인'
}

// 참고 합계는 확인된 과거 관측도 사용한다. 현재 구매가 합계의 만료·장애 규칙과 별도로 계산한다.
export function hasObservedReferencePrice(product: CatalogProduct): boolean {
  const price = product.currentPrice
  if (!price || !Number.isSafeInteger(price.amountKrw) || price.amountKrw <= 0 || price.amountKrw > 999_999_999_999) return false
  const status = product.priceStatus
  return !status || status.origin === 'LOCAL' && status.lookupStatus === 'NOT_IN_SCOPE'
    || status.origin === 'SHARED' && Boolean(status.catalogVersion) && Boolean(status.lastSuccessAt)
    && ['OK', 'UNAVAILABLE'].includes(status.lookupStatus) && ['FRESH', 'STALE', 'EXPIRED'].includes(String(status.freshness))
}

// 중앙 서버가 전달한 신선도·합계 정책을 따른다. 브라우저 시계로 관측 나이를 다시 판정하지 않는다.
export function isCurrentPriceIncluded(product: CatalogProduct): boolean {
  const price = product.currentPrice
  if (!price || !Number.isSafeInteger(price.amountKrw) || price.amountKrw <= 0) return false
  const status = product.priceStatus
  if (!status) return true
  if (!status.includedInTotal) return false
  if (status.origin === 'LOCAL') return status.lookupStatus === 'NOT_IN_SCOPE' && status.freshness === null &&
    status.catalogVersion === null && status.checkedAt === null && status.lastSuccessAt === null
  return status.origin === 'SHARED' && status.lookupStatus === 'OK' &&
    (status.freshness === 'FRESH' || status.freshness === 'STALE') &&
    typeof status.catalogVersion === 'string' && status.catalogVersion.trim().length > 0 &&
    typeof status.checkedAt === 'string' && typeof status.lastSuccessAt === 'string'
}

type Field = [key: string, label: string, unit?: string]
const FIELDS: Partial<Record<PartType, Field[]>> = {
  CPU: [
    ['socketCode', '소켓'], ['coreCount', '총 코어', '개'], ['threadCount', '스레드', '개'],
    ['performanceCoreCount', 'P코어 (성능 코어)', '개'], ['efficientCoreCount', 'E코어 (효율 코어)', '개'],
    ['baseClockMhz', '기본 클럭', 'MHz'], ['boostClockMhz', '최대 부스트', 'MHz'],
    ['performanceCoreBaseClockMhz', 'P코어 기본 클럭', 'MHz'], ['efficientCoreBaseClockMhz', 'E코어 기본 클럭', 'MHz'],
    ['performanceCoreBoostClockMhz', 'P코어 최대 터보', 'MHz'], ['efficientCoreBoostClockMhz', 'E코어 최대 터보', 'MHz'],
    ['tdpW', 'TDP', 'W'], ['processorBasePowerW', '기본 전력 (PBP)', 'W'], ['maximumTurboPowerW', '최대 터보 전력 (MTP)', 'W'],
    ['hasIntegratedGraphics', '내장 그래픽 지원'], ['integratedGraphicsModel', '내장 그래픽 모델'],
  ],
  MOTHERBOARD: [
    ['socketCode', '소켓'], ['chipset', '칩셋'], ['formFactor', '규격'],
    ['memoryType', '메모리 세대'], ['memoryFormFactor', '메모리 모듈 규격'],
    ['memorySlotCount', '메모리 슬롯', '개'], ['maxMemoryBytes', '최대 메모리', 'GiB'], ['supportsEcc', 'ECC 지원'],
  ],
  RAM: [
    ['memoryType', '메모리 세대'], ['moduleCapacityBytes', '모듈 1개당 용량', 'GiB'],
    ['moduleCount', '제품 구성 모듈 수', '개'], ['dataRateMts', '전송률', 'MT/s'],
    ['moduleFormFactor', '모듈 규격'], ['pinCount', '핀 수', '개'], ['isEcc', 'ECC'],
    ['bufferType', '버퍼 방식'], ['voltageV', '전압', 'V'], ['heightMm', '높이', 'mm'],
  ],
  GPU: [
    ['chipVendor', '그래픽 칩 제조사'], ['chipset', '그래픽 칩'], ['vramBytes', '그래픽 메모리', 'GiB'],
    ['memoryType', '메모리 종류'], ['pcieVersion', 'PCIe 버전'],
    ['pcieConnectorLanes', '물리 슬롯 레인', '레인'], ['pcieActiveLanes', '실제 동작 레인', '레인'],
    ['lengthMm', '길이', 'mm'], ['heightMm', '높이', 'mm'], ['thicknessMm', '두께', 'mm'],
    ['slotWidth', '차지하는 슬롯', '슬롯'], ['cardPowerW', '카드 공표 전력', 'W'],
    ['psuRequirementW', '시스템 파워 요구량', 'W'],
  ],
  MONITOR: [
    ['screenSizeInches', '화면 크기', '인치'], ['panelType', '패널'],
    ['nativeStandardRefreshHz', '기본 해상도 최대 주사율', 'Hz'], ['hasRefreshOverclock', '주사율 오버클록 지원'],
    ['nativeOcRefreshHz', '오버클록 최대 주사율', 'Hz'], ['activePowerW', '사용 중 전력', 'W'],
    ['activePowerConditions', '전력 측정 조건'],
  ],
  STORAGE: [
    ['storageKind', '장치 종류'], ['advertisedCapacityGb', '제조사 표시 용량', 'GB'],
    ['capacityBytes', '명목 용량', 'bytes'], ['capacityBasis', '용량 표기 기준'],
    ['formFactor', '형태'], ['m2LengthCode', 'M.2 길이 규격'], ['connectorKey', 'M.2 키'],
    ['busInterface', '연결 버스'], ['interfaceProtocol', '프로토콜'],
    ['pcieVersion', 'PCIe 세대'], ['pcieLanes', 'PCIe 레인', '레인'],
    ['nvmeVersion', 'NVMe 버전'], ['sataVersion', 'SATA 버전'],
    ['lengthMm', '길이', 'mm'], ['widthMm', '너비', 'mm'], ['heightMm', '높이', 'mm'],
    ['dimensionsBasis', '치수 기준'], ['heatsinkIncluded', '방열판 포함'],
  ],
  PSU: [
    ['ratedPowerW', '정격 출력', 'W'], ['formFactor', '장착 규격'], ['atxVersion', 'ATX 전원 규격'],
    ['lengthMm', '깊이', 'mm'], ['widthMm', '너비', 'mm'], ['heightMm', '높이', 'mm'],
  ],
  CASE: [
    ['maxPsuLengthMm', '파워 최대 깊이', 'mm'], ['maxGpuLengthMm', '그래픽카드 최대 길이', 'mm'],
    ['maxGpuHeightMm', '그래픽카드 최대 높이', 'mm'], ['maxGpuThicknessMm', '그래픽카드 최대 두께', 'mm'],
    ['expansionSlotCount', '확장 슬롯', '개'], ['gpuClearanceConditions', '그래픽카드 공간 조건'],
    ['psuClearanceConditions', '파워 공간 조건'],
  ],
}

export function formatValue(value: CatalogSpecification[string] | undefined, unit?: string): string {
  if (value === null || value === undefined) return '미확인'
  if (typeof value === 'boolean') return value ? '지원' : '미지원'
  if (typeof value === 'number') {
    const number = unit === 'GiB' ? value / 1024 ** 3 : value
    return `${number.toLocaleString('ko-KR', { maximumFractionDigits: 3 })}${unit ? ` ${unit}` : ''}`
  }
  const labels: Record<string, string> = {
    MICRO_ATX: 'Micro-ATX', MINI_ITX: 'Mini-ITX', MINI_DTX: 'Mini-DTX', E_ATX: 'E-ATX', SFX_L: 'SFX-L',
    UNBUFFERED: '비버퍼', REGISTERED: '레지스터', LOAD_REDUCED: '부하 감소형',
    ATX_3_1: 'ATX 3.1', ATX_3_0: 'ATX 3.0',
  }
  return typeof value === 'string' ? labels[value] ?? value : '미확인'
}

// 검색 목록은 확인된 제원만 짧게 나열한다. 누락된 값은 상세 화면에서 따로 안내한다.
export function catalogSpecSummary(type: PartType, spec?: CatalogSpecification): string {
  if (!spec) return ''
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
  const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
  const measure = (value: unknown, unit: string) => typeof value === 'number' && Number.isFinite(value) && value > 0
    ? formatValue(value, unit) : ''
  const join = (...parts: string[]) => parts.filter(Boolean).join(' · ')

  switch (type) {
    case 'CPU':
      return join(text(spec.socketCode), count(spec.coreCount) ? `${spec.coreCount}코어` : '',
        count(spec.threadCount) ? `${spec.threadCount}스레드` : '')
    case 'GPU':
      return join(count(spec.vramBytes) ? `VRAM ${formatValue(spec.vramBytes, 'GiB')}` : '',
        measure(spec.lengthMm, 'mm'), measure(spec.cardPowerW, 'W'))
    case 'MOTHERBOARD':
      return join(text(spec.socketCode), text(spec.chipset), text(spec.memoryType))
    case 'RAM': {
      const capacity = count(spec.moduleCapacityBytes) ? formatValue(spec.moduleCapacityBytes, 'GiB') : ''
      const kit = !capacity ? '' : count(spec.moduleCount) ? `${capacity} × ${spec.moduleCount}개` : `개당 ${capacity}`
      return join(text(spec.memoryType), kit, count(spec.dataRateMts) ? formatValue(spec.dataRateMts, 'MT/s') : '')
    }
    default:
      return ''
  }
}

export function ramKitLabel(specs: CatalogSpecification): string {
  const capacity = specs.moduleCapacityBytes
  const count = specs.moduleCount
  if (typeof capacity !== 'number' || typeof count !== 'number') return '제품 구성 미확인'
  return `${formatValue(capacity, 'GiB')} × ${count}개 = 총 ${formatValue(capacity * count, 'GiB')}`
}

export function specificationRows(type: PartType, specs: CatalogSpecification): [string, string][] {
  const fields = (FIELDS[type] ?? []).filter(([key]) => !(type === 'CPU' && key === 'baseClockMhz'
    && typeof specs.performanceCoreCount === 'number' && specs.performanceCoreCount > 0
    && typeof specs.efficientCoreCount === 'number' && specs.efficientCoreCount > 0))
  const rows: [string, string][] = fields.map(([key, label, unit]) => {
    const absentCoreClock = type === 'CPU' && key.endsWith('ClockMhz') && (
      key.startsWith('performanceCore') && specs.performanceCoreCount === 0
      || key.startsWith('efficientCore') && specs.efficientCoreCount === 0)
    const notApplicable = type === 'STORAGE' && (
      specs.busInterface === 'SATA' && ['pcieVersion', 'pcieLanes', 'nvmeVersion'].includes(key) ||
      specs.busInterface === 'PCIE' && key === 'sataVersion' ||
      ['TWO_POINT_FIVE_INCH', 'THREE_POINT_FIVE_INCH'].includes(String(specs.formFactor)) && ['connectorKey', 'm2LengthCode'].includes(key))
    const storageLabels: Record<string, string> = {
      TWO_POINT_FIVE_INCH: '2.5형', THREE_POINT_FIVE_INCH: '3.5형', M2: 'M.2', DECIMAL_GB: '십진 GB (1GB = 1,000,000,000 bytes)',
      NOMINAL: '명목 규격', MANUFACTURER_MAXIMUM: '제조사 공표 최대치', PUBLISHED: '제조사 공표 치수',
    }
    const value = type === 'STORAGE' && key === 'heatsinkIncluded' && typeof specs[key] === 'boolean'
      ? specs[key] ? '포함' : '미포함'
      : type === 'STORAGE' && typeof specs[key] === 'string' && storageLabels[String(specs[key])]
      ? storageLabels[String(specs[key])] : formatValue(specs[key], unit)
    return [label, absentCoreClock || notApplicable ? '해당 없음' : value]
  })
  if (type === 'MONITOR') {
    rows.splice(1, 0, ['기본 해상도', typeof specs.nativeWidthPx === 'number' && typeof specs.nativeHeightPx === 'number'
      ? `${specs.nativeWidthPx} × ${specs.nativeHeightPx}` : '미확인'])
  }
  if (type === 'GPU' || type === 'PSU') {
    const connectors = Array.isArray(specs.powerConnectors) ? specs.powerConnectors.filter(
      (item): item is PowerConnector | PsuPowerConnector => typeof item === 'object' && item !== null && 'connectorType' in item) : null
    const names: Record<string, string> = {
      PCIE_6PIN: 'PCIe 6핀', PCIE_8PIN: 'PCIe 8핀', PCIE_16PIN_UNSPECIFIED: '16핀 (세부 규격 미확인)',
      PCIE_12VHPWR: '12VHPWR 16핀', PCIE_12V_2X6: '12V-2x6 16핀',
      ATX_24PIN: '메인보드 24핀', EPS_4_4PIN: 'CPU 4+4핀', PCIE_6_2PIN: 'PCIe 6+2핀',
    }
    rows.push([type === 'GPU' ? '보조전원 단자' : '제공 전원 플러그', specs.powerConnectorsKnown === true && connectors !== null
      ? connectors.length === 0 ? '없음' : connectors.map((connector) => {
        const cables = type === 'PSU' && 'independentCableCount' in connector
          ? ` (독립 케이블 ${connector.independentCableCount === null ? '미확인' : `${connector.independentCableCount}개`}${
            connector.maxPowerW === null ? '' : `, 케이블당 ${connector.maxPowerW} W`})` : ''
        return `${names[connector.connectorType] ?? connector.connectorType} × ${connector.connectorCount}${cables}`
      }).join(', ')
      : '미확인'])
  }
  if (type === 'GPU') {
    const basis: Record<string, string> = { RECOMMENDED: '권장', MINIMUM: '최소' }
    rows.push(['파워 요구량 기준', typeof specs.psuRequirementBasis === 'string'
      ? basis[specs.psuRequirementBasis] ?? specs.psuRequirementBasis : '미확인'])
  }
  if (type === 'CASE') {
    for (const [key, known, label] of [
      ['motherboardFormFactors', 'motherboardFormFactorsKnown', '지원 메인보드 규격'],
      ['psuFormFactors', 'psuFormFactorsKnown', '지원 파워 규격'],
    ]) {
      const factors = specs[key]
      rows.push([label, specs[known] === true && Array.isArray(factors)
        ? factors.length === 0 ? '없음' : factors.map((factor) => typeof factor === 'string' ? formatValue(factor) : '미확인').join(', ') : '미확인'])
    }
  }
  return rows
}
