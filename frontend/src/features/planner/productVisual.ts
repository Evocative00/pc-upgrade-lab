import type { UpgradePartKind } from './upgradeRecommendation.ts'

const images = '/planner-products/'
const pulseFrames = Array.from({ length: 16 }, (_, i) => `${images}rotate-${String(i).padStart(2, '0')}.webp`)

export type ProductVisual = { label: string; front: string; back: string; frames?: string[] }

function sides(key: string, label: string): ProductVisual {
  return { label, front: `${images}${key}.webp`, back: `${images}${key}-back.webp` }
}

// 프로젝트의 RX 9060 XT PULSE와 RTX 5060 VENTUS 모델을 미리 렌더한 참고 외형이다.
// 상품명은 표시할 시리즈를 고를 때만 쓴다. 제품 식별과 호환 판정에는 사용하지 않는다.
export function productVisual(kind: UpgradePartKind, name: string): ProductVisual {
  if (kind === 'CPU') return sides('cpu', 'CPU')
  if (kind === 'RAM') return sides('ram', '메모리')
  if (/^SAPPHIRE\b.*\bPULSE\b/i.test(name)) return { ...sides('pulse', 'PULSE 시리즈'), frames: pulseFrames }
  if (/^MSI\b.*\bVENTUS\b/i.test(name)) return sides('ventus', 'VENTUS 시리즈')
  return sides('gpu', '그래픽카드')
}
