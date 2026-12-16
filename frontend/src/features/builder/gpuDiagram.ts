import type { PartInput } from '../pc-scan/types.ts'
import { gpuProfiles, isGpuKey } from '../pc-viewer/gpuProfiles.ts'
import { matchProduct } from '../pc-viewer/viewerModel.ts'
import type { DetailEntry } from './useCatalogDetails.ts'

export const GPU_BOX = { x: 88, y: 298, w: 304, h: 96 } as const
export type GpuDiagram = { width: number; fanCenters: number[]; radius: number }

// 3D와 같은 제품 식별 결과를 쓰되, 부품명만 있거나 상세 조회 중이면 팬을 그리지 않는다.
export function gpuDiagram(part: PartInput | undefined, entries: Record<string, DetailEntry>): GpuDiagram | undefined {
  if (part?.type !== 'GPU') return
  const { design } = matchProduct(part, entries)
  if (!isGpuKey(design)) return
  const { length, fans } = gpuProfiles[design]
  // 길이 320 mm를 슬롯 전체 폭으로 삼아 제품 간 상대적인 길이만 보여 준다.
  const width = Math.min(GPU_BOX.w, Math.round(GPU_BOX.w * length / 320))
  const pitch = (width - 16) / fans
  const fanCenters = Array.from({ length: fans }, (_, i) => 8 + pitch * (i + 0.5))
  return { width, fanCenters, radius: Math.min(30, pitch / 2 - 4) }
}
