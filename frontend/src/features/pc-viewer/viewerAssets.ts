// 클릭 이후에만 시작한다. GLB를 받는 동안 Three.js와 렌더러도 내려받는다.
export const viewerModelUrl = '/pc-viewer/assembly-v2.glb'

async function readModel(signal: AbortSignal) {
  const response = await fetch(viewerModelUrl, { signal })
  if (!response.ok) throw new Error('3D 모델을 불러오지 못했습니다.')
  return response.arrayBuffer()
}

export async function loadViewer(signal: AbortSignal) {
  signal.throwIfAborted()
  const [{ openViewer }, bytes] = await Promise.all([import('./renderer.ts'), readModel(signal)])
  signal.throwIfAborted()
  return { openViewer, bytes }
}
