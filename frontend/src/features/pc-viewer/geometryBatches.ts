import { BufferAttribute, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// 같은 재질 안에서도 절곡면·인쇄 경계는 좌표가 같아도 법선과 UV가 다르다.
// 원래 공유하던 정점만 재사용하고, 비인덱스 조각은 원래 삼각형 순서를 그대로 잇는다.
function mergePieces(pieces: BufferGeometry[]) {
  if (pieces.some(piece => piece.index)) {
    for (const piece of pieces) {
      if (piece.index) continue
      const count = piece.getAttribute('position').count
      const index = count > 65535 ? new Uint32Array(count) : new Uint16Array(count)
      for (let i = 0; i < count; i++) index[i] = i
      piece.setIndex(new BufferAttribute(index, 1))
    }
  }
  const geometry = mergeGeometries(pieces)
  for (const piece of pieces) piece.dispose()
  return geometry
}

// add로 넘긴 임시 형상은 merge에서 소비한다. 회전부나 탈착 부품은 별도로 묶는다.
export function geometryBatches<Key>({ discardUv = false } = {}) {
  const batches = new Map<Key, BufferGeometry[]>()
  function add(key: Key, piece: BufferGeometry) {
    if (discardUv) piece.deleteAttribute('uv')
    const pieces = batches.get(key) ?? []
    pieces.push(piece)
    batches.set(key, pieces)
  }
  function merge() {
    const merged = Array.from(batches, ([key, pieces]) => [key, mergePieces(pieces)] as const)
    batches.clear()
    return merged
  }
  return { add, merge }
}
