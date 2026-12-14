import {
  buildCompatibilityRequest, checkCompatibility, localCompatibilityChecks, mergeCompatibilityChecks,
  type CompatibilityResult,
} from '../builder/compatibility.ts'
import type { PartDraft } from '../pc/types.ts'
import type { PlatformOption } from './platformRecommendation.ts'

export type CheckedPlatform = {
  candidate: PlatformOption
  drafts: PartDraft[]
  result: CompatibilityResult
}

export type PlatformBatch = {
  selection: CheckedPlatform | null
  next: number
  rejected: string[]
}

// 전체 조합 수만큼 요청하지 않는다. 한 번에 최대 3개를 순차 검사하고, 첫 유효 조합에서 멈춘다.
// 비호환은 해당 CPU·보드·메모리 조합에만 적용한다. 조회 실패는 비호환으로 처리하지 않는다.
export async function checkPlatformBatch(
  candidates: PlatformOption[], start: number, signal: AbortSignal, check = checkCompatibility,
): Promise<PlatformBatch> {
  const rejected: string[] = []
  const limit = Math.min(candidates.length, start + 3)
  for (let i = start; i < limit; i++) {
    signal.throwIfAborted()
    const candidate = candidates[i]
    const drafts: PartDraft[] = candidate.parts.map((part, index) => ({
      ...part, key: `${part.type}-${index}`, edited: false, persisted: false,
    }))
    const request = buildCompatibilityRequest(drafts)
    if (!request || request.cpuProductId !== candidate.cpu.id || request.motherboardProductId !== candidate.board.id ||
      !request.ram.length || (candidate.ram && request.ram[0]?.catalogProductId !== candidate.ram.id) ||
      (candidate.gpu && request.gpuProductId !== candidate.gpu.id)) {
      throw new Error('교체 조합의 부품 정보를 확인할 수 없습니다.')
    }
    const server = await check(request, signal)
    signal.throwIfAborted()
    const result = mergeCompatibilityChecks(server, localCompatibilityChecks(drafts))
    if (result.status === 'INCOMPATIBLE') {
      rejected.push(result.checks.find((row) => row.status === 'INCOMPATIBLE')?.message ?? '호환되지 않는 조합입니다.')
      continue
    }
    if (!result.checks.some((row) => row.code === 'CPU_SOCKET' && row.status === 'COMPATIBLE')) {
      throw new Error('CPU와 메인보드의 소켓 일치 여부를 서버에서 확인하지 못했습니다.')
    }
    return { selection: { candidate, drafts, result }, next: i + 1, rejected }
  }
  return { selection: null, next: limit, rejected }
}
