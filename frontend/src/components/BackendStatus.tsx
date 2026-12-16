import { useState } from 'react'

type HealthResponse = {
  status: string
  service: string
}

// Vite 개발 서버에서 ?debug로 연 경우에만 연결 확인 도구를 표시한다.
export function BackendStatus() {
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('아직 연결을 확인하지 않았습니다.')
  const [result, setResult] = useState<HealthResponse | null>(null)

  async function checkBackend() {
    setLoading(true)
    setMessage('백엔드에 요청하는 중입니다.')
    setResult(null)

    try {
      const response = await fetch('/api/health', {
        signal: AbortSignal.timeout(5000),
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} 오류`)
      }

      const data: unknown = await response.json()

      if (
        typeof data !== 'object' ||
        data === null ||
        !('status' in data) ||
        !('service' in data) ||
        data.status !== 'UP' ||
        data.service !== 'pc-upgrade-lab'
      ) {
        throw new Error('예상한 백엔드 응답과 다릅니다.')
      }

      setResult({
        status: data.status,
        service: data.service,
      })
      setMessage('백엔드 연결 성공')
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : '알 수 없는 오류'

      setMessage(`백엔드 연결 실패: ${detail}`)
    } finally {
      setLoading(false)
    }
  }

  if (!import.meta.env.DEV || !new URLSearchParams(window.location.search).has('debug')) return null

  return (
    <details className="backend-status app-footer">
      <summary>개발용 · 백엔드 연결 확인</summary>

      <button
        type="button"
        className="button"
        onClick={checkBackend}
        disabled={loading}
      >
        {loading ? '확인 중…' : '백엔드 연결 확인'}
      </button>

      <p role="status">{message}</p>

      {result && <pre>{JSON.stringify(result, null, 2)}</pre>}

      <p className="muted">
        DB 연결 상태는 /actuator/health에서 확인할 수 있습니다.
      </p>
    </details>
  )
}
