import type { Resolution, VideoResolution } from './plannerGoal.ts'

// 게임·편집 해상도는 같은 이름으로 표시하되 저장과 성능 계산에는 기존 키를 그대로 사용한다.
export const RESOLUTION_TEXT: Record<Resolution | VideoResolution, string> = {
  FHD: 'FHD(1080p)',
  QHD: 'QHD(1440p)',
  '4K': '4K(2160p)',
  '8K': '8K(4320p)',
}
