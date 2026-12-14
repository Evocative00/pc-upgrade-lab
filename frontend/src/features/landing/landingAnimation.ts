export type VariantName = 'desktop' | 'mobile'
export type AnimationManifest = {
  version: number
  frameCount: number
  variants: Record<VariantName, { width: number; height: number; poster: string }>
  poses: { id: string; desktop: string; mobile: string }[]
  frames: number[]
  references: { product: string; feature: string; url: string }[]
}

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const assetPath = (value: unknown, variant: VariantName): value is string => typeof value === 'string' && new RegExp(`^${variant}/pose-\\d{4}\\.webp$`).test(value)

export function parseAnimationManifest(value: unknown): AnimationManifest | null {
  if (!record(value) || !Number.isSafeInteger(value.version) || !record(value.variants) || !Array.isArray(value.poses) || !Array.isArray(value.frames)) return null
  const variants = {} as AnimationManifest['variants']
  for (const name of ['desktop', 'mobile'] as const) {
    const variant = value.variants[name]
    if (!record(variant) || !Number.isSafeInteger(variant.width) || !Number.isSafeInteger(variant.height)
      || Number(variant.width) < 1 || Number(variant.width) > 4096 || Number(variant.height) < 1 || Number(variant.height) > 4096
      || variant.poster !== `poster-${name}.webp`) return null
    variants[name] = { width: Number(variant.width), height: Number(variant.height), poster: variant.poster }
  }
  const poses: AnimationManifest['poses'] = []
  const ids = new Set<string>()
  for (const pose of value.poses) {
    if (!record(pose) || typeof pose.id !== 'string' || ids.has(pose.id) || !assetPath(pose.desktop, 'desktop') || !assetPath(pose.mobile, 'mobile')) return null
    ids.add(pose.id)
    poses.push({ id: pose.id, desktop: pose.desktop, mobile: pose.mobile })
  }
  if (!poses.length || poses.length > 2000 || !value.frames.length || value.frames.length > 4000
    || value.frameCount !== value.frames.length || value.frames.some(index => !Number.isSafeInteger(index) || index < 0 || index >= poses.length)) return null
  const references: AnimationManifest['references'] = []
  for (const item of Array.isArray(value.references) ? value.references : []) {
    if (!record(item) || typeof item.product !== 'string' || typeof item.feature !== 'string' || typeof item.url !== 'string') continue
    try { if (new URL(item.url).protocol === 'https:') references.push({ product: item.product, feature: item.feature, url: item.url }) } catch { /* Invalid references are omitted. */ }
  }
  return { version: Number(value.version), frameCount: value.frames.length, variants, poses, frames: value.frames, references }
}

// 왕복(조립→분해→조립) 시퀀스에서 가장 많이 분해된 지점부터 끝까지, 분해→조립 구간만 남긴다.
export function assembleSequence(frames: number[]): number[] {
  if (!frames.length) return []
  const peak = Math.max(...frames)
  return frames.slice(frames.lastIndexOf(peak))
}

export function clampProgress(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
}

export function frameAtProgress(progress: number, count: number): number {
  return Math.round(clampProgress(progress) * Math.max(0, count - 1))
}

// 조립 4초 + 전원과 완료 안내 0.8초. 중간에서 다시 시작하면 남은 거리만큼만 재생한다.
export function playbackDuration(from: number, to: number): number {
  return Math.max(1, Math.abs(to - from) * 4800)
}

export function playbackPosition(elapsedMs: number, durationMs: number): number {
  const t = clampProgress(elapsedMs / durationMs)
  // 시작과 끝에서만 짧게 가감속해 부품이 한꺼번에 이동하는 중간 구간의 속도를 유지한다.
  const edge = .04
  const ramp = (x: number) => x * x / (2 * edge * (1 - edge))
  return t < edge ? ramp(t) : t > 1 - edge ? 1 - ramp(1 - t) : (t - edge / 2) / (1 - edge)
}

// 큰 입력은 속도를 제한하고, 목표 근처에서 지수적으로 감속한다. 두 구간의 경계에서도 속도가 이어진다.
export function advanceProgress(current: number, target: number, elapsedMs: number): number {
  const from = clampProgress(current), to = clampProgress(target)
  const gap = Math.abs(to - from)
  if (gap < 0.0001) return to
  const dt = Math.max(0, Math.min(50, Number.isFinite(elapsedMs) ? elapsedMs : 0))
  const speed = 0.0016, decayMs = 78
  const cruise = Math.min(dt, Math.max(0, gap / speed - decayMs))
  const remaining = (gap - cruise * speed) * Math.exp(-(dt - cruise) / decayMs)
  return to - Math.sign(to - from) * remaining
}

export type DesktopFramePlan = {
  canvasWidth: number; canvasHeight: number; pixelRatio: number; width: number; height: number
  motionWidth: number; motionHeight: number; nearbyLimit: number; anchorLimit: number
}

// 캔버스는 실제 표시 밀도를 유지하고 한 장의 정지용 HD와 이동용 이미지를 같은 예산에서 배정한다.
export function desktopFramePlan(cssWidth: number, cssHeight: number, dpr: number, sourceWidth: number, sourceHeight: number): DesktopFramePlan {
  const positive = (value: number) => Math.max(1, Number.isFinite(value) ? value : 1)
  const scale = Math.min(2, positive(dpr))
  const canvasWidth = Math.max(1, Math.round(positive(cssWidth) * scale)), canvasHeight = Math.max(1, Math.round(positive(cssHeight) * scale))
  const sourceW = positive(sourceWidth), sourceH = positive(sourceHeight)
  const containedWidth = Math.min(canvasWidth, canvasHeight * sourceW / sourceH)
  // Round upwards to avoid upscaling and needless cache rebuilds on tiny resizes.
  const width = Math.min(sourceW, Math.ceil(containedWidth / 64) * 64), height = Math.min(sourceH, Math.round(width * sourceH / sourceW))
  const ratio = Math.min(1, 960 / width, 720 / height)
  const motionWidth = Math.max(1, Math.round(width * ratio)), motionHeight = Math.max(1, Math.round(height * ratio))
  const capacity = Math.floor((320 * 1024 * 1024 - width * height * 4) / (motionWidth * motionHeight * 4))
  const anchorLimit = 64, nearbyLimit = Math.min(48, capacity - anchorLimit)
  return { canvasWidth, canvasHeight, pixelRatio: scale, width, height, motionWidth, motionHeight, nearbyLimit, anchorLimit }
}

// Load both ends and then fill the widest gaps, so even a partial pool covers the scene.
export function anchorPoseIndexes(poseCount: number, limit = 64): number[] {
  const length = Math.max(0, Math.floor(Number.isFinite(poseCount) ? poseCount : 0))
  const count = Math.min(length, Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 1)))
  if (!length) return []
  if (count === 1) return [0]
  const indexes = Array.from({ length: count }, (_, index) => Math.round(index * (length - 1) / (count - 1)))
  const order = [indexes[0], indexes[count - 1]], ranges = [[0, count - 1]]
  for (let cursor = 0; cursor < ranges.length; cursor++) {
    const [left, right] = ranges[cursor]
    if (right - left < 2) continue
    const middle = Math.floor((left + right) / 2)
    order.push(indexes[middle]); ranges.push([left, middle], [middle, right])
  }
  return order
}

// Use ready poses behind the eased position, never moving backwards while loading.
export function readyFrame(frames: number[], target: number, hasPose: (pose: number) => boolean, previous = -1, direction = 1): number | null {
  if (!frames.length) return null
  const desired = Math.max(0, Math.min(frames.length - 1, Math.round(Number.isFinite(target) ? target : 0)))
  // 방향을 빠르게 바꾸면 표시된 장면이 아직 목표의 뒤에 있을 수 있다. 표시 위치를 넘어가면 역주행한다.
  const hasPrevious = previous >= 0 && previous < frames.length
  const step = (hasPrevious ? previous > desired : direction < 0) ? 1 : -1
  for (let index = desired; index >= 0 && index < frames.length; index += step) {
    if (hasPrevious && (step < 0 ? index < previous : index > previous)) break
    if (hasPose(frames[index])) return index
  }
  return null
}

export function poseWindow(frames: number[], target: number, count: number, direction = 1): number[] {
  const indexes: number[] = [], seen = new Set<number>()
  const add = (index: number) => {
    if (index >= 0 && index < frames.length && !seen.has(frames[index])) { seen.add(frames[index]); indexes.push(frames[index]) }
  }
  // 바로 뒤 한 장을 남기고 이후에는 진행 방향에 3배 더 넓은 범위를 확보한다.
  for (let distance = 0; distance < frames.length * 3 && indexes.length < count; distance++) {
    add(target + distance * direction)
    if (distance % 3 === 1 && indexes.length < count) add(target - Math.ceil(distance / 3) * direction)
  }
  return indexes
}

export class FrameCache<T> {
  private entries = new Map<string, T>()
  private limit: number
  private dispose: (value: T) => void
  constructor(limit: number, dispose: (value: T) => void) { this.limit = Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 1)); this.dispose = dispose }
  get size() { return this.entries.size }
  has(key: string) { return this.entries.has(key) }
  get(key: string): T | undefined {
    const value = this.entries.get(key)
    if (value !== undefined) { this.entries.delete(key); this.entries.set(key, value) }
    return value
  }
  set(key: string, value: T) {
    const previous = this.entries.get(key)
    if (previous !== undefined && previous !== value) this.dispose(previous)
    this.entries.delete(key); this.entries.set(key, value)
    while (this.entries.size > this.limit) {
      const oldest = this.entries.keys().next().value as string
      const evicted = this.entries.get(oldest) as T
      this.entries.delete(oldest); this.dispose(evicted)
    }
  }
  clear() { this.entries.forEach(this.dispose); this.entries.clear() }
}
