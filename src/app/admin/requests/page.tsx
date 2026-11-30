'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import TopMenu from '@/components/TopMenu'
import AdminTabs from '@/components/AdminTabs'
import LoadingSpinner from '@/components/LoadingSpinner'

interface RequestData {
  name?: string
  seriesId?: string | null
  categoryId?: string | null
  description?: string | null
  isSecret?: boolean
  rarityPercentage?: number | null
  imageUrl?: string | null
}

interface EditRequest {
  id: string
  description: string | null
  oldData: RequestData | null
  newData: RequestData
  createdAt: string
  type: string
  bearbricks: { id: string; name: string } | null
  users: { name: string | null; email: string }
}

interface Person {
  name: string | null
  email: string
}

interface HistoryRequest extends EditRequest {
  status: 'APPROVED' | 'REJECTED' | 'ROLLED_BACK'
  reviewedAt: string | null
  reviewer: Person | null
  rolledBackAt: string | null
  rolledBackBy: Person | null
}

const FIELD_LABELS: Record<string, string> = {
  name: '이름',
  seriesId: '시리즈',
  categoryId: '카테고리',
  description: '설명',
  isSecret: '시크릿',
  rarityPercentage: '확률',
  image: '대표 이미지',
}

type View = 'pending' | 'history'

interface Series {
  id: string
  name: string
}

interface Category {
  id: string
  name: string
}

export default function AdminRequestsPage() {
  const router = useRouter()
  const { data: session, status } = useSession()
  const [requests, setRequests] = useState<EditRequest[]>([])
  const [seriesList, setSeriesList] = useState<Series[]>([])
  const [categoryList, setCategoryList] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [view, setView] = useState<View>('pending')
  const [history, setHistory] = useState<HistoryRequest[]>([])
  const [historyCursor, setHistoryCursor] = useState<string | null>(null)
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)

  useEffect(() => {
    if (status === 'loading') return
    const role = session?.user?.role
    if (role !== 'ADMIN' && role !== 'OWNER') {
      router.push('/')
      return
    }
    fetchRequests()
    fetch('/api/series')
      .then((res) => (res.ok ? res.json() : []))
      .then(setSeriesList)
      .catch(() => setSeriesList([]))
    fetch('/api/categories')
      .then((res) => (res.ok ? res.json() : []))
      .then(setCategoryList)
      .catch(() => setCategoryList([]))
  }, [status, session])

  const fetchRequests = async () => {
    try {
      const res = await fetch('/api/admin/edit-requests')
      if (res.ok) {
        setRequests(await res.json())
      }
    } catch (error) {
      console.error('Failed to fetch requests:', error)
    } finally {
      setLoading(false)
    }
  }

  const fetchHistory = async (cursor: string | null) => {
    setHistoryLoading(true)
    try {
      const qs = cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
      const res = await fetch(`/api/admin/edit-requests?view=history${qs}`)
      if (res.ok) {
        const data: { requests: HistoryRequest[]; nextCursor: string | null } = await res.json()
        setHistory((prev) => (cursor ? [...prev, ...data.requests] : data.requests))
        setHistoryCursor(data.nextCursor)
        setHistoryLoaded(true)
      }
    } catch (error) {
      console.error('Failed to fetch request history:', error)
    } finally {
      setHistoryLoading(false)
    }
  }

  const handleRollback = async (req: HistoryRequest) => {
    const name = req.bearbricks?.name || req.oldData?.name || '베어브릭'
    if (!confirm(`'${name}'에 승인된 수정을 롤백할까요?\n요청 전 값으로 되돌리고, 이 요청으로 추가된 이미지는 삭제됩니다.`)) return

    const send = (force: boolean) =>
      fetch(`/api/admin/edit-requests/${req.id}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      })

    setProcessingId(req.id)
    try {
      let res = await send(false)
      if (res.status === 409) {
        const data: { error: string; conflicts?: string[]; imageUnknown?: boolean } = await res.json()
        if (data.error !== 'conflict') {
          alert('롤백할 수 없습니다: 베어브릭이 삭제되었습니다')
          return
        }
        const lines: string[] = []
        if (data.conflicts?.length) {
          lines.push(
            `승인 이후 다시 바뀐 항목: ${data.conflicts.map((f) => FIELD_LABELS[f] || f).join(', ')}`,
            '롤백하면 이 항목들의 최근 변경도 요청 전 값으로 덮어씁니다.'
          )
        }
        if (data.imageUnknown) {
          lines.push('이 요청으로 추가된 이미지를 찾을 수 없어 이미지는 그대로 둡니다.')
        }
        if (!confirm(`${lines.join('\n')}\n\n그래도 롤백할까요?`)) return
        res = await send(true)
      }
      if (!res.ok) {
        alert('롤백 실패')
        return
      }
      const data: { rolledBackAt: string; rolledBackBy: Person } = await res.json()
      setHistory((prev) =>
        prev.map((r) =>
          r.id === req.id
            ? {
                ...r,
                status: 'ROLLED_BACK',
                rolledBackAt: data.rolledBackAt,
                rolledBackBy: data.rolledBackBy,
                // The title shows the bearbrick's live name, which the rollback just restored.
                bearbricks:
                  r.bearbricks && r.oldData?.name ? { ...r.bearbricks, name: r.oldData.name } : r.bearbricks,
              }
            : r
        )
      )
    } catch (error) {
      console.error('Failed to roll back request:', error)
      alert('롤백 실패')
    } finally {
      setProcessingId(null)
    }
  }

  const switchView = (next: View) => {
    setView(next)
    if (next === 'history' && !historyLoaded) fetchHistory(null)
  }

  const seriesName = (id: string | null | undefined) => {
    if (!id) return '(없음)'
    return seriesList.find((s) => s.id === id)?.name || id
  }

  const categoryName = (id: string | null | undefined) => {
    if (!id) return '(없음)'
    return categoryList.find((c) => c.id === id)?.name || id
  }

  const handleReview = async (id: string, action: 'approve' | 'reject') => {
    setProcessingId(id)
    try {
      const res = await fetch(`/api/admin/edit-requests/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      if (res.ok) {
        setRequests((prev) => prev.filter((r) => r.id !== id))
        // Refetch the history from the top next time it's opened, so the
        // request just reviewed shows up first.
        setHistoryLoaded(false)
      } else {
        alert('처리 실패')
      }
    } catch (error) {
      console.error('Failed to review request:', error)
      alert('처리 실패')
    } finally {
      setProcessingId(null)
    }
  }

  const Field = ({ label, oldVal, newVal }: { label: string; oldVal: string; newVal: string }) => {
    const changed = oldVal !== newVal
    return (
      <div className="flex gap-2 text-sm">
        <span className="w-16 shrink-0 text-gray-500">{label}</span>
        {changed ? (
          <span>
            <span className="text-gray-400 line-through">{oldVal || '(없음)'}</span>
            {' → '}
            <span className="text-blue-600 font-medium">{newVal || '(없음)'}</span>
          </span>
        ) : (
          <span className="text-gray-700">{oldVal || '(없음)'}</span>
        )}
      </div>
    )
  }

  const renderDiff = (req: EditRequest) => (
    <>
      {req.description && (
        <p className="text-sm bg-gray-50 border rounded p-3 mb-4">사유: {req.description}</p>
      )}

      <div className="space-y-1 mb-4">
        <Field label="이름" oldVal={req.oldData?.name || ''} newVal={req.newData.name || ''} />
        <Field
          label="시리즈"
          oldVal={seriesName(req.oldData?.seriesId)}
          newVal={seriesName(req.newData.seriesId)}
        />
        <Field
          label="카테고리"
          oldVal={categoryName(req.oldData?.categoryId)}
          newVal={categoryName(req.newData.categoryId)}
        />
        <Field label="설명" oldVal={req.oldData?.description || ''} newVal={req.newData.description || ''} />
        <Field
          label="시크릿"
          oldVal={req.oldData?.isSecret ? '예' : '아니오'}
          newVal={req.newData.isSecret ? '예' : '아니오'}
        />
        <Field
          label="확률"
          oldVal={req.oldData?.rarityPercentage != null ? `${req.oldData.rarityPercentage}%` : ''}
          newVal={req.newData.rarityPercentage != null ? `${req.newData.rarityPercentage}%` : ''}
        />
      </div>

      {req.type === 'NEW_ITEM' ? (
        req.newData.imageUrl && (
          <div className="mb-4">
            <p className="text-sm text-gray-500 mb-1">첨부 이미지</p>
            <img src={req.newData.imageUrl} alt="" className="w-32 h-32 object-cover object-top rounded border" />
          </div>
        )
      ) : (
        (req.oldData?.imageUrl || req.newData.imageUrl) && (
          <div className="mb-4">
            <p className="text-sm text-gray-500 mb-1">이미지</p>
            <div className="flex items-center gap-3">
              <div className="text-center">
                {req.oldData?.imageUrl ? (
                  <img
                    src={req.oldData.imageUrl}
                    alt=""
                    className="w-32 h-32 object-cover object-top rounded border"
                  />
                ) : (
                  <div className="w-32 h-32 flex items-center justify-center rounded border border-dashed text-xs text-gray-400">
                    없음
                  </div>
                )}
                <p className="text-xs text-gray-400 mt-1">기존</p>
              </div>
              {req.newData.imageUrl && req.newData.imageUrl !== req.oldData?.imageUrl && (
                <>
                  <span className="text-gray-300">→</span>
                  <div className="text-center">
                    <img
                      src={req.newData.imageUrl}
                      alt=""
                      className="w-32 h-32 object-cover object-top rounded border-2 border-blue-500"
                    />
                    <p className="text-xs text-blue-600 font-medium mt-1">변경 후</p>
                  </div>
                </>
              )}
            </div>
          </div>
        )
      )}
    </>
  )

  const typeBadge = (req: EditRequest) =>
    req.type === 'NEW_ITEM' ? (
      <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded-full bg-green-50 text-green-700">
        신규
      </span>
    ) : (
      <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded-full bg-blue-50 text-blue-700">
        수정
      </span>
    )

  // A deleted bearbrick leaves its requests with no bearbricks row; fall back
  // to the name captured in the request itself.
  const titleFor = (req: EditRequest) =>
    req.bearbricks ? (
      <Link href={`/bearbricks/${req.bearbricks.id}`} className="text-lg font-bold text-blue-600 hover:underline">
        {req.bearbricks.name}
      </Link>
    ) : req.type === 'NEW_ITEM' ? (
      <span className="text-lg font-bold text-gray-900">{req.newData.name || '신규 베어브릭'}</span>
    ) : (
      <span className="text-lg font-bold text-gray-400">
        {req.oldData?.name || req.newData.name || '베어브릭'} <span className="text-sm font-normal">(삭제됨)</span>
      </span>
    )

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-gray-100 pt-[env(safe-area-inset-top)]">
        <div className="max-w-5xl mx-auto px-4 py-4 flex justify-between items-center">
          <Link href="/">
            <img src="/logo-gombrick.png" alt="GomBrick" className="h-9 md:h-[42px] w-auto" />
          </Link>
          <TopMenu />
        </div>
      </header>
      <div className="max-w-5xl mx-auto px-4 pt-6">
        <AdminTabs />
        <h1 className="text-2xl font-bold text-gray-900">수정 요청 승인</h1>
        <div className="mt-4 inline-flex rounded-lg bg-gray-100 p-1 text-sm">
          {([
            ['pending', `대기 중${requests.length ? ` ${requests.length}` : ''}`],
            ['history', '처리 내역'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => switchView(key)}
              className={`px-4 py-1.5 rounded-md font-medium transition-colors ${
                view === key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        {view === 'history' ? (
          !historyLoaded ? (
            <div className="flex justify-center py-12">
              <LoadingSpinner />
            </div>
          ) : history.length === 0 ? (
            <p className="text-center text-gray-500 py-12">처리된 수정 요청이 없습니다</p>
          ) : (
            <>
              {history.map((req) => (
                <div key={req.id} className="bg-white rounded-lg shadow p-6">
                  <div className="flex justify-between items-start gap-4 mb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        {typeBadge(req)}
                        {titleFor(req)}
                      </div>
                      <p className="text-sm text-gray-500 mt-1">
                        요청자: {req.users.name || req.users.email} · {new Date(req.createdAt).toLocaleString('ko-KR')}
                      </p>
                      <p className="text-sm text-gray-500">
                        처리자: {req.reviewer ? req.reviewer.name || req.reviewer.email : '(알 수 없음)'}
                        {req.reviewedAt && ` · ${new Date(req.reviewedAt).toLocaleString('ko-KR')}`}
                      </p>
                      {req.status === 'ROLLED_BACK' && (
                        <p className="text-sm text-amber-700">
                          롤백: {req.rolledBackBy ? req.rolledBackBy.name || req.rolledBackBy.email : '(알 수 없음)'}
                          {req.rolledBackAt && ` · ${new Date(req.rolledBackAt).toLocaleString('ko-KR')}`}
                        </p>
                      )}
                    </div>
                    {req.status === 'APPROVED' ? (
                      <span className="shrink-0 px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-50 text-blue-700">
                        승인됨
                      </span>
                    ) : req.status === 'ROLLED_BACK' ? (
                      <span className="shrink-0 px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-50 text-amber-700">
                        롤백됨
                      </span>
                    ) : (
                      <span className="shrink-0 px-2.5 py-1 text-xs font-semibold rounded-full bg-red-50 text-red-700">
                        거절됨
                      </span>
                    )}
                  </div>

                  {renderDiff(req)}

                  {/* New-item suggestions are undone by deleting the bearbrick itself. */}
                  {req.status === 'APPROVED' && req.type !== 'NEW_ITEM' && req.bearbricks && (
                    <button
                      onClick={() => handleRollback(req)}
                      disabled={processingId === req.id}
                      className="px-4 py-2 text-sm rounded border border-amber-300 text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                    >
                      {processingId === req.id ? '롤백 중…' : '롤백'}
                    </button>
                  )}
                </div>
              ))}
              {historyCursor && (
                <div className="flex justify-center">
                  <button
                    onClick={() => fetchHistory(historyCursor)}
                    disabled={historyLoading}
                    className="px-4 py-2 text-sm rounded border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    {historyLoading ? '불러오는 중…' : '더 보기'}
                  </button>
                </div>
              )}
            </>
          )
        ) : requests.length === 0 ? (
          <p className="text-center text-gray-500 py-12">대기 중인 수정 요청이 없습니다</p>
        ) : (
          requests.map((req) => (
            <div key={req.id} className="bg-white rounded-lg shadow p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    {typeBadge(req)}
                    {titleFor(req)}
                  </div>
                  <p className="text-sm text-gray-500 mt-1">
                    요청자: {req.users.name || req.users.email} · {new Date(req.createdAt).toLocaleString('ko-KR')}
                  </p>
                </div>
              </div>

              {renderDiff(req)}

              <div className="flex gap-3">
                <button
                  onClick={() => handleReview(req.id, 'approve')}
                  disabled={processingId === req.id}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                >
                  승인
                </button>
                <button
                  onClick={() => handleReview(req.id, 'reject')}
                  disabled={processingId === req.id}
                  className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50"
                >
                  거절
                </button>
              </div>
            </div>
          ))
        )}
      </main>
    </div>
  )
}
