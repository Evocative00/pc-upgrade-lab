import {
  anchorPoseIndexes, FrameCache, poseWindow, readyFrame,
  type AnimationManifest, type DesktopFramePlan,
} from './landingAnimation.ts'

const retryDelay = 5_000
const settleDelay = 160

/** 스크롤 중에는 같은 해상도로 준비한 포즈만 사용하고 정지한 위치 한 장만 HD로 교체한다. */
export function createAssemblyFrames(manifest: AnimationManifest, frames: number[], plan: DesktopFramePlan,
  invalidate: () => void) {
  const anchors = anchorPoseIndexes(manifest.poses.length, plan.anchorLimit)
  const fixed = new Set(anchors)
  const key = (index: number) => manifest.poses[index].id
  const nearby = new FrameCache<ImageBitmap>(plan.nearbyLimit, bitmap => bitmap.close())
  const baseline = new FrameCache<ImageBitmap>(anchors.length, bitmap => bitmap.close())
  const pool = (index: number) => fixed.has(index) ? baseline : nearby
  const has = (index: number) => pool(index).has(key(index))
  const requests = new Map<number, AbortController>()
  const failed = new Map<number, number>()
  let detail: { pose: number; bitmap: ImageBitmap } | null = null
  let detailRequest: AbortController | null = null
  let idleTimer = 0, retryTimer = 0, exact = -1
  const { motionWidth, motionHeight } = plan

  async function decode(pose: number, hd: boolean, signal: AbortSignal) {
    // 같은 포즈의 960px 이동용 원본은 기존 manifest의 mobile 경로에 있다.
    const source = hd ? 'desktop' : 'mobile'
    const path = manifest.poses[pose][source]
    const url = `/pc-assembly/${path}?v=${manifest.version}-${manifest.variants[source].width}`
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error('Image unavailable')
    const blob = await response.blob()
    signal.throwIfAborted()
    const width = hd ? plan.width : motionWidth, height = hd ? plan.height : motionHeight
    const bitmap = await createImageBitmap(blob, {
      resizeWidth: width, resizeHeight: height, resizeQuality: hd ? 'high' : 'medium',
    })
    if (signal.aborted || bitmap.width !== width || bitmap.height !== height) {
      bitmap.close()
      throw new Error('Image discarded')
    }
    return bitmap
  }

  function load(pose: number) {
    if (requests.size >= 4 || has(pose) || requests.has(pose) || (failed.get(pose) ?? 0) > performance.now()) return
    const controller = new AbortController()
    requests.set(pose, controller)
    void decode(pose, false, controller.signal).then(bitmap => {
      if (controller.signal.aborted) { bitmap.close(); return }
      pool(pose).set(key(pose), bitmap)
      failed.delete(pose)
    }).catch(() => {
      if (!controller.signal.aborted) failed.set(pose, performance.now() + retryDelay)
    }).finally(() => {
      if (requests.get(pose) === controller) {
        requests.delete(pose)
        invalidate()
      }
    })
  }

  function releaseDetail() {
    window.clearTimeout(idleTimer)
    detailRequest?.abort()
    detailRequest = null
    detail?.bitmap.close()
    detail = null
  }

  function settle(pose: number) {
    if (pose === exact) return
    releaseDetail()
    window.clearTimeout(retryTimer)
    exact = pose
    if (pose < 0) return
    // 양 끝은 이미 별도 HD 정지 컷이 있다. 경량 이미지가 누락된 경우에만 원본으로 재시도한다.
    if ((pose === frames[0] || pose === frames.at(-1)) && has(pose)) return
    const controller = new AbortController()
    detailRequest = controller
    idleTimer = window.setTimeout(() => {
      if ((pose === frames[0] || pose === frames.at(-1)) && has(pose)) return
      void decode(pose, true, controller.signal).then(bitmap => {
        if (controller.signal.aborted) { bitmap.close(); return }
        detail = { pose, bitmap }
        invalidate()
      }).catch(() => {
        if (!controller.signal.aborted) retryTimer = window.setTimeout(() => {
          exact = -1
          invalidate()
        }, retryDelay)
      })
    }, settleDelay)
  }

  function select(desired: number, target: number, previous: number, direction: number, stopped: boolean) {
    const pose = frames[desired]
    settle(stopped ? pose : -1)
    // 목표와 바로 다음 장면을 먼저 요청한다. 나머지 슬롯으로 먼 이동과 역방향에 대비한다.
    load(pose)
    load(frames[target])
    if (frames[desired + direction] !== undefined) load(frames[desired + direction])
    const missingAnchor = anchors.find(index => !has(index) && !requests.has(index) && (failed.get(index) ?? 0) <= performance.now())
    if (missingAnchor !== undefined) load(missingAnchor)
    for (const index of poseWindow(frames, desired, plan.nearbyLimit - 1, direction)) {
      if (requests.size >= 4) break
      load(index)
    }
    if (detail?.pose === pose) return { frame: desired, bitmap: detail.bitmap, quality: 'high' }
    const frame = readyFrame(frames, desired, has, previous, direction)
    if (frame === null) return null
    const index = frames[frame]
    return { frame, bitmap: pool(index).get(key(index))!, quality: 'motion' }
  }

  function clear() {
    exact = -1
    window.clearTimeout(retryTimer)
    releaseDetail()
    requests.forEach(request => request.abort())
    requests.clear()
    failed.clear()
    nearby.clear()
    baseline.clear()
  }

  return {
    select, clear,
    get count() { return baseline.size + nearby.size + Number(!!detail) },
    get bytes() {
      return 4 * ((baseline.size + nearby.size) * motionWidth * motionHeight + (detail ? plan.width * plan.height : 0))
    },
  }
}
