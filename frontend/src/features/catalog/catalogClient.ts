import type { PartType } from '../pc-scan/types.ts'
import { PART_TYPES } from '../pc/partCategories.ts'
import type { CatalogAttribution, CatalogDetail, CatalogPage, CatalogProduct, CatalogSpecification } from './catalogTypes.ts'

type SearchOptions = { page?: number; size?: number; signal?: AbortSignal; includeSpecifications?: boolean }
export interface CatalogClient {
  search(type: PartType, query: string, options?: SearchOptions): Promise<CatalogPage>
  get(id: string, signal?: AbortSignal): Promise<CatalogDetail>
}

export class CatalogApiError extends Error {
  readonly status: number | null
  readonly code: string

  constructor(message: string, status: number | null, code: string) {
    super(message)
    this.name = 'CatalogApiError'
    this.status = status
    this.code = code
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown, max = 2048): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
}

function nullableText(value: unknown): boolean {
  return value === null || typeof value === 'string'
}

function isWebUrl(value: unknown): value is string {
  if (!isText(value)) return false
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch { return false }
}

function isPriceTimestamp(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value)
  if (!parts || !Number.isFinite(Date.parse(value))) return false
  const [, year, month, day, hour, minute, second, offsetHour, offsetMinute] = parts
  const leapYear = Number(year) % 4 === 0 && (Number(year) % 100 !== 0 || Number(year) % 400 === 0)
  const maxDay = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][Number(month) - 1]
  return Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= maxDay &&
    Number(hour) <= 23 && Number(minute) <= 59 && Number(second) <= 59 &&
    (offsetHour === undefined || Number(offsetHour) <= 23 && Number(offsetMinute) <= 59)
}

function isCurrentPrice(value: unknown): boolean {
  // 이전 서버의 응답에 현재가가 없으면 미확인으로 정규화한다. 기준가격으로 대체하지 않는다.
  return value === null || value === undefined || isObject(value) &&
    Number.isSafeInteger(value.amountKrw) && Number(value.amountKrw) > 0 &&
    isText(value.sourceName, 100) && isWebUrl(value.sourceUrl) && new URL(value.sourceUrl).protocol === 'https:' &&
    isPriceTimestamp(value.observedAt)
}

function isUtcPriceTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.endsWith('Z') && isPriceTimestamp(value) && Date.parse(value) >= 0
}

function isReferenceDate(value: unknown): boolean {
  return value === null || typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && isUtcPriceTimestamp(`${value}T00:00:00Z`)
}

function isReferenceEstimate(value: unknown, type: unknown): boolean {
  if (value === undefined || value === null) return true
  if (!isObject(value) || !Number.isSafeInteger(value.amountKrw) || Number(value.amountKrw) <= 0
    || Number(value.amountKrw) > 999_999_999_999 || !isReferenceDate(value.sourceDate)
    || !isUtcPriceTimestamp(value.reviewedAt) || !isText(value.notes, 1000)
    || !['HISTORICAL_RETAIL', 'MODEL_RETAIL_REFERENCE', 'LAUNCH_PRICE', 'SIMILAR_PART_ESTIMATE'].includes(String(value.basis))
    || !['EXACT_PRODUCT', 'MODEL', 'SIMILAR_SPEC'].includes(String(value.identityScope))
    || !['VERIFIED_MODEL', 'ESTIMATED'].includes(String(value.confidence))
    || !['DIRECT_MODEL_QUOTE', 'OFFICIAL_MODEL_LAUNCH', 'SPEC_NEIGHBOUR_MEDIAN'].includes(String(value.method))) return false
  if (value.saleUnit === 'RAM_KIT') {
    if (type !== 'RAM' || !Number.isSafeInteger(value.moduleCount) || Number(value.moduleCount) < 1 || Number(value.moduleCount) > 64) return false
  } else if (value.saleUnit !== 'PRODUCT' || value.moduleCount !== (type === 'RAM' ? 1 : null)) return false
  const low = value.rangeLowKrw, high = value.rangeHighKrw
  if (value.confidence === 'ESTIMATED') {
    if (value.basis !== 'SIMILAR_PART_ESTIMATE' || value.identityScope !== 'SIMILAR_SPEC' || value.method !== 'SPEC_NEIGHBOUR_MEDIAN'
      || !Number.isSafeInteger(low) || !Number.isSafeInteger(high) || Number(low) <= 0
      || Number(low) > Number(value.amountKrw) || Number(high) < Number(value.amountKrw) || Number(high) > 999_999_999_999) return false
  } else if (value.basis === 'SIMILAR_PART_ESTIMATE' || low !== null || high !== null
    || value.basis === 'LAUNCH_PRICE' && (value.identityScope !== 'MODEL' || value.method !== 'OFFICIAL_MODEL_LAUNCH')
    || value.basis === 'MODEL_RETAIL_REFERENCE' && (value.identityScope !== 'MODEL' || value.method !== 'DIRECT_MODEL_QUOTE')
    || value.basis === 'HISTORICAL_RETAIL' && (value.identityScope !== 'EXACT_PRODUCT' || value.method !== 'DIRECT_MODEL_QUOTE')) return false
  return Array.isArray(value.sourceQuotes) && value.sourceQuotes.length >= 1 && value.sourceQuotes.length <= 3
    && value.sourceQuotes.every((q: unknown) => isObject(q) && nullableText(q.canonicalId) && isText(q.modelName, 255)
      && Number.isSafeInteger(q.amountKrw) && Number(q.amountKrw) > 0 && Number(q.amountKrw) <= 999_999_999_999
      && isText(q.sourceName, 100) && isWebUrl(q.sourceUrl) && new URL(q.sourceUrl).protocol === 'https:'
      && isReferenceDate(q.sourceDate)
      && (q.saleUnit === 'RAM_KIT' ? type === 'RAM' && Number.isSafeInteger(q.moduleCount) && Number(q.moduleCount) >= 1 && Number(q.moduleCount) <= 64
        : q.saleUnit === 'PRODUCT' && q.moduleCount === (type === 'RAM' ? 1 : null))
      && (value.confidence === 'ESTIMATED' || q.saleUnit === value.saleUnit && q.moduleCount === value.moduleCount))
}

export function isPriceStatus(value: unknown, currentPrice: unknown): boolean {
  if (value === undefined || value === null) return true
  if (!isObject(value) || typeof value.includedInTotal !== 'boolean') return false
  const hasPrice = currentPrice !== null && currentPrice !== undefined
  if (value.origin === 'LOCAL') {
    return value.lookupStatus === 'NOT_IN_SCOPE' && value.freshness === null && value.catalogVersion === null &&
      value.checkedAt === null && value.lastSuccessAt === null && value.includedInTotal === hasPrice
  }
  if (value.origin !== 'SHARED' || !isText(value.catalogVersion, 128) || !isUtcPriceTimestamp(value.checkedAt) ||
    !(value.lastSuccessAt === null || isUtcPriceTimestamp(value.lastSuccessAt))) return false
  switch (value.lookupStatus) {
    case 'OK':
      return hasPrice && value.lastSuccessAt !== null && ['FRESH', 'STALE', 'EXPIRED'].includes(String(value.freshness)) &&
        value.includedInTotal === (value.freshness !== 'EXPIRED')
    case 'NO_PRICE':
    case 'UNKNOWN_PRODUCT':
      return !hasPrice && value.freshness === 'NO_PRICE' && value.lastSuccessAt !== null && !value.includedInTotal
    case 'UNAVAILABLE':
      if (value.includedInTotal) return false
      return hasPrice
        ? value.lastSuccessAt !== null && ['FRESH', 'STALE', 'EXPIRED'].includes(String(value.freshness))
        : value.lastSuccessAt === null ? value.freshness === null : value.freshness === 'NO_PRICE'
    default: return false
  }
}

function isProduct(value: unknown): value is CatalogProduct {
  if (!isObject(value) || !isObject(value.referencePrice)) return false
  const price = value.referencePrice
  return isText(value.id, 128) && PART_TYPES.some(({ type }) => type === value.type) &&
    (value.canonicalId === undefined || nullableText(value.canonicalId)) &&
    (value.modelId === undefined || nullableText(value.modelId)) &&
    (value.identityKind === undefined || ['LEGACY_UNCLASSIFIED', 'MODEL_REFERENCE', 'PHYSICAL_VARIANT', 'RETAIL_KIT'].includes(String(value.identityKind))) &&
    (value.role === undefined || ['UNASSIGNED', 'INSTALLED_PC_REFERENCE', 'PURCHASE_CANDIDATE', 'BOTH'].includes(String(value.role))) &&
    isText(value.manufacturer, 100) && isText(value.modelName, 255) && nullableText(value.partNumber) &&
    ['UNVERIFIED', 'PARTIAL', 'CORE_VERIFIED'].includes(String(value.verificationStatus)) &&
    typeof value.active === 'boolean' && isCurrentPrice(value.currentPrice) && isPriceStatus(value.priceStatus, value.currentPrice) &&
    isReferenceEstimate(value.referenceEstimate, value.type) &&
    isText(value.createdAt) && isText(value.updatedAt) &&
    isText(price.updatedAt) &&
    ['UNCONFIRMED', 'INSUFFICIENT_HISTORY', 'CONFIRMED'].includes(String(price.status)) &&
    (price.status === 'CONFIRMED'
      ? typeof price.amountKrw === 'number' && Number.isFinite(price.amountKrw) && price.amountKrw > 0
      : price.amountKrw === null)
}

function isAttributions(value: unknown): value is CatalogAttribution[] {
  return Array.isArray(value) && value.every((item: unknown) => isObject(item) &&
    isText(item.name) && isText(item.notice) && isWebUrl(item.url) &&
    isText(item.license) && isWebUrl(item.licenseUrl))
}

function isPage(value: unknown): value is CatalogPage {
  if (!(isObject(value) && Array.isArray(value.items) && value.items.every(isProduct) &&
    Number.isSafeInteger(value.page) && Number(value.page) >= 0 &&
    Number.isSafeInteger(value.size) && Number(value.size) >= 1 && Number(value.size) <= 100 &&
    value.items.length <= Number(value.size) &&
    Number.isSafeInteger(value.totalElements) && Number(value.totalElements) >= 0 &&
    Number.isSafeInteger(value.totalPages) && Number(value.totalPages) >= 0 &&
    isAttributions(value.attributions))) return false
  // 이전 서버는 제원 요청 옵션을 무시한다. 제원 맵을 보냈다면 누락·초과·중복 ID를 허용하지 않는다.
  const specs = value.specifications
  return specs === undefined || isObject(specs) && Object.keys(specs).length === value.items.length &&
    new Set(value.items.map((product) => product.id)).size === value.items.length &&
    value.items.every((product) => Object.hasOwn(specs, product.id) &&
      isRecommendationSpecification(product.type, specs[product.id]))
}

function isSpecification(type: PartType, value: unknown): value is CatalogSpecification {
  if (!isObject(value)) return false
  // 배열은 해당 부품의 검증한 전원 단자와 장착 규격 목록만 받는다.
  return Object.keys(value).length > 0 &&
    Object.entries(value).every(([key, item]) =>
      item === null || typeof item === 'string' || typeof item === 'boolean' ||
      (typeof item === 'number' && Number.isFinite(item)) ||
      (['GPU', 'PSU'].includes(type) && key === 'powerConnectors' && Array.isArray(item) && item.every((connector: unknown) =>
        isObject(connector) && isText(connector.connectorType) &&
        Number.isSafeInteger(connector.connectorCount) && Number(connector.connectorCount) > 0)) ||
      (type === 'COOLER' && key === 'supportedSockets' && Array.isArray(item)) ||
      (type === 'CASE' && ['motherboardFormFactors', 'psuFormFactors'].includes(key)
        && Array.isArray(item) && item.every((factor) => typeof factor === 'string'))) &&
    validHardwareSpecification(type, value)
}

function isRecommendationSpecification(type: PartType, value: unknown): boolean {
  if (!isSpecification(type, value)) return false
  // null은 미확인 값이다. 추천에 필요한 필드 자체가 없거나 다른 단위의 값이면 응답을 거절한다.
  const quantity = (item: unknown) => item === null || typeof item === 'number' && Number.isInteger(item) && item > 0
  if (type === 'CPU') return (value.socketCode === null || isText(value.socketCode, 32)) && quantity(value.coreCount)
  if (type === 'GPU') return quantity(value.vramBytes)
  if (type === 'MOTHERBOARD') return (value.socketCode === null || isText(value.socketCode, 32)) &&
    (value.memoryType === null || isText(value.memoryType, 10)) &&
    (value.memoryFormFactor === null || isText(value.memoryFormFactor, 16)) &&
    quantity(value.memorySlotCount) && quantity(value.maxMemoryBytes)
  if (type === 'RAM') return (value.memoryType === null || isText(value.memoryType, 10)) &&
    quantity(value.moduleCount) && quantity(value.moduleCapacityBytes)
  return false
}

function isDetail(value: unknown): value is CatalogDetail {
  if (!isObject(value) || !isProduct(value.product) || !isSpecification(value.product.type, value.specification)) return false
  return Array.isArray(value.sources) && value.sources.length > 0 &&
    value.sources.every((source: unknown) => isObject(source) &&
      ['BUILDCORES', 'MANUFACTURER', 'MANUAL'].includes(String(source.sourceName)) &&
      nullableText(source.externalId) && nullableText(source.sourceRevision) &&
      isWebUrl(source.sourceUrl) && isText(source.retrievedAt)) && isAttributions(value.attributions)
}

function validHardwareSpecification(type: PartType, specs: Record<string, unknown>): boolean {
  const positive = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0
  const integer = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0
  const optional = (value: unknown, validator: (value: unknown) => boolean) => value === null || validator(value)
  const uniqueCodes = (value: unknown, allowed: string[]) => Array.isArray(value)
    && new Set(value).size === value.length && value.every((code) => typeof code === 'string' && allowed.includes(code))
  const psuFactors = ['ATX', 'SFX', 'SFX_L']
  if (type === 'COOLER') {
    const sockets = specs.supportedSockets
    return specs.coolingType === 'AIR'
      && ['heightMm', 'widthMm', 'depthMm'].every((key) => optional(specs[key],
        (value) => positive(value) && Number(value) < 1_000_000 && Number(Number(value).toFixed(2)) === value))
      && optional(specs.fanDiameterMm, (value) => integer(value) && Number(value) <= 32767)
      && Array.isArray(sockets) && new Set(sockets).size === sockets.length
      && sockets.every((code) => isText(code, 32) && /^[A-Z0-9][A-Z0-9_+.-]*$/.test(code))
  }
  if (type === 'PSU') {
    const allowed = ['ATX_24PIN', 'EPS_4_4PIN', 'PCIE_6_2PIN', 'PCIE_6PIN', 'PCIE_8PIN',
      'PCIE_16PIN_UNSPECIFIED', 'PCIE_12VHPWR', 'PCIE_12V_2X6']
    return optional(specs.ratedPowerW, integer) && optional(specs.formFactor, (value) => psuFactors.includes(String(value)))
      && ['lengthMm', 'widthMm', 'heightMm'].every((key) => optional(specs[key], positive))
      && optional(specs.atxVersion, (value) => typeof value === 'string' && /^[1-9][0-9]?\.[0-9]{1,2}$/.test(value))
      && typeof specs.powerConnectorsKnown === 'boolean' && Array.isArray(specs.powerConnectors)
      && (specs.powerConnectorsKnown || specs.powerConnectors.length === 0)
      && new Set(specs.powerConnectors.map((item) => isObject(item) ? item.connectorType : null)).size === specs.powerConnectors.length
      && specs.powerConnectors.every((item) => isObject(item) && allowed.includes(String(item.connectorType))
        && integer(item.connectorCount) && optional(item.independentCableCount, integer)
        && (item.independentCableCount === null || Number(item.independentCableCount) <= Number(item.connectorCount))
        && optional(item.maxPowerW, integer))
  }
  if (type === 'CASE') {
    return typeof specs.motherboardFormFactorsKnown === 'boolean' && typeof specs.psuFormFactorsKnown === 'boolean'
      && uniqueCodes(specs.motherboardFormFactors, ['ATX', 'MICRO_ATX', 'MINI_ITX', 'MINI_DTX', 'E_ATX'])
      && uniqueCodes(specs.psuFormFactors, psuFactors)
      && (specs.motherboardFormFactorsKnown || (specs.motherboardFormFactors as string[]).length === 0)
      && (specs.psuFormFactorsKnown || (specs.psuFormFactors as string[]).length === 0)
      && ['maxPsuLengthMm', 'maxGpuLengthMm', 'maxGpuHeightMm', 'maxGpuThicknessMm'].every((key) => optional(specs[key], positive))
      && optional(specs.expansionSlotCount, integer)
      && ['gpuClearanceConditions', 'psuClearanceConditions'].every((key) => optional(specs[key], (value) => typeof value === 'string'))
      && typeof specs.gpuClearanceUnconditional === 'boolean' && typeof specs.psuClearanceUnconditional === 'boolean'
      && (!specs.gpuClearanceUnconditional || ['maxGpuLengthMm', 'maxGpuHeightMm', 'maxGpuThicknessMm'].some((key) => positive(specs[key])))
      && (!specs.psuClearanceUnconditional || positive(specs.maxPsuLengthMm))
  }
  return true
}

// 상대 주소를 사용하므로 Vite의 기존 /api 프록시와 연결된다. 오류 시 예시 데이터로 대체하지 않는다.
export function createHttpCatalogClient(
  fetcher: typeof fetch = globalThis.fetch,
  baseUrl = '/api/catalog/products',
  timeoutMs = 10_000,
): CatalogClient {
  async function request<T>(path: string, validate: (body: unknown) => body is T, signal?: AbortSignal): Promise<T> {
    const controller = new AbortController()
    const cancel = () => controller.abort()
    signal?.addEventListener('abort', cancel, { once: true })
    if (signal?.aborted) controller.abort()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)
    try {
      controller.signal.throwIfAborted()
      const response = await fetcher(`${baseUrl}${path}`, {
        method: 'GET', headers: { Accept: 'application/json' },
        cache: 'no-store', signal: controller.signal,
      })
      const body: unknown = await response.json().catch(() => null)
      controller.signal.throwIfAborted()
      if (!response.ok) {
        const code = isObject(body) && typeof body.code === 'string' ? body.code : 'HTTP_ERROR'
        const message = response.status === 404 && code !== 'CATALOG_PRODUCT_NOT_FOUND'
          ? '부품 조회 API를 사용할 수 없습니다. 백엔드가 local 프로필로 실행 중인지 확인해 주세요.'
          : isObject(body) && isText(body.message) ? body.message : `부품 조회에 실패했습니다 (HTTP ${response.status}).`
        throw new CatalogApiError(message, response.status, code)
      }
      if (response.status !== 200 || !validate(body)) {
        throw new CatalogApiError('부품 응답 형식이 올바르지 않습니다. 백엔드 버전을 확인해 주세요.',
          response.status, 'INVALID_RESPONSE')
      }
      return body
    } catch (error) {
      // 사용자가 닫거나 다시 검색한 요청은 실패 메시지를 표시하지 않도록 취소로 전달한다.
      if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError')
      if (error instanceof CatalogApiError) throw error
      throw new CatalogApiError(controller.signal.aborted
        ? '부품 조회 시간이 초과되었습니다. 다시 시도해 주세요.'
        : '부품 서버에 연결하지 못했습니다. 백엔드 실행 상태를 확인해 주세요.',
      null, controller.signal.aborted ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR')
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', cancel)
    }
  }

  return {
    async search(type, query, { page = 0, size = 20, signal, includeSpecifications = false } = {}) {
      const params = new URLSearchParams({ type, q: query.trim(), page: String(page), size: String(size) })
      if (includeSpecifications) params.set('includeSpecifications', 'true')
      const result = await request(`?${params}`, isPage, signal)
      if (result.page !== page || result.size !== size || result.items.some((product) => product.type !== type)) {
        throw new CatalogApiError('검색 조건과 다른 부품 응답을 받았습니다.', 200, 'INVALID_RESPONSE')
      }
      return { ...result, items: result.items.map((product) => ({ ...product, currentPrice: product.currentPrice ?? null })) }
    },
    async get(id, signal) {
      const detail = await request(`/${encodeURIComponent(id)}`, isDetail, signal)
      if (detail.product.id !== id) {
        throw new CatalogApiError('선택한 제품과 상세 응답이 일치하지 않습니다.', 200, 'INVALID_RESPONSE')
      }
      return { ...detail, product: { ...detail.product, currentPrice: detail.product.currentPrice ?? null } }
    },
  }
}

export const catalogClient = createHttpCatalogClient()
