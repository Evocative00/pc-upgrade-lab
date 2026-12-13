import { resolveVram } from '../pc/gpuVram.ts'
import type { PartInput } from '../pc-scan/types.ts'
import { findPartModel } from './benchmarkComparison.ts'
import { GPU_RELATIVE_DATASET } from './gpuRelativeScores.ts'

// 내장·외장 GPU 열거 순서에 관계없이 성능과 VRAM의 근거를 같은 장치로 고정한다.
// 동점일 때만 확인된 VRAM과 모델명으로 순서를 정한다.
export function primaryGpu(parts: PartInput[]): PartInput | undefined {
  const gpus = parts.filter((part) => part.type === 'GPU' && part.displayName.trim() &&
    Number.isSafeInteger(part.quantity) && part.quantity >= 1 && part.quantity <= 64)
  if (gpus.length <= 1) return gpus[0]
  const ranked = gpus.map((part) => {
    const model = findPartModel(part.displayName, GPU_RELATIVE_DATASET)
    return { part, score: model ? GPU_RELATIVE_DATASET.scores[model] : 0, memory: resolveVram(part).gib ?? 0 }
  })
  return ranked.sort((a, b) => b.score - a.score || b.memory - a.memory ||
    a.part.displayName.localeCompare(b.part.displayName))[0].part
}
