'use client'

import { use, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import SpecialForm, { type AiField, type SpecialFormValues } from '@/components/specials/SpecialForm'
import Skeleton from '@/components/Skeleton'
import { entryToForm, formToBody, resolvePhotoUrl } from '@/lib/specialsClient'
import type { SpecialEntry } from '@/lib/specials'

const NO_AI = new Set<AiField>()

function hostOf(url: string) {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

// Detail and edit are one screen: the item is shown as its filled-in form.
// Someone who didn't register the item only gets their ownership fields.
export default function SpecialDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const t = useTranslations('specials')
  const tc = useTranslations('common')
  const router = useRouter()
  const { status } = useSession()

  const [entry, setEntry] = useState<SpecialEntry | null>(null)
  const [values, setValues] = useState<SpecialFormValues | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState(0)
  const pristine = useRef<string>('')

  useEffect(() => {
    if (status !== 'authenticated') return
    fetch(`/api/specials/${id}`)
      .then(async (res) => {
        if (!res.ok) return setNotFound(true)
        const data: { entry: SpecialEntry } = await res.json()
        setEntry(data.entry)
        const v = entryToForm(data.entry)
        pristine.current = JSON.stringify(v)
        setValues(v)
      })
      .catch(() => setNotFound(true))
  }, [id, status])

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/my-collection')
  }, [status, router])

  const save = async () => {
    if (!values) return
    setSubmitting(true)
    setError(null)
    try {
      const imageUrl = await resolvePhotoUrl(values)
      const res = await fetch(`/api/specials/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formToBody(values, imageUrl)),
      })
      if (!res.ok) throw new Error()
      const data: { entry: SpecialEntry; imageFailed: boolean } = await res.json()
      setEntry(data.entry)
      const v = entryToForm(data.entry)
      pristine.current = JSON.stringify(v)
      setValues(v)
      setSavedAt(Date.now())
      if (data.imageFailed) setError(t('imageFailed'))
    } catch {
      setError(t('saveFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const remove = async () => {
    if (!confirm(t('deleteConfirm'))) return
    setDeleting(true)
    const res = await fetch(`/api/specials/${id}`, { method: 'DELETE' })
    if (res.ok) router.replace('/my-collection?tab=special')
    else {
      setDeleting(false)
      setError(t('saveFailed'))
    }
  }

  const dirty = values ? JSON.stringify(values) !== pristine.current : false

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-gray-100 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-4">
          <button type="button" onClick={() => router.back()} aria-label={tc('back')} className="-ml-1 p-1 text-gray-900 hover:text-gray-500">
            <svg width="22" height="22" viewBox="0 0 20 20" fill="none">
              <path d="M12.5 4.5L7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h1 className="truncate text-lg font-bold text-gray-900">{entry?.item.name ?? t('detailTitle')}</h1>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-6 pb-24">
        {notFound ? (
          <p className="py-16 text-center text-sm text-gray-400">{t('notFound')}</p>
        ) : !entry || !values ? (
          <div className="space-y-4">
            <Skeleton className="mx-auto aspect-[3/4] w-full max-w-[240px] rounded-2xl" />
            <Skeleton className="h-11 rounded-xl" />
            <Skeleton className="h-9 w-2/3 rounded-full" />
            <Skeleton className="h-14 rounded-2xl" />
          </div>
        ) : (
          <>
            {!entry.item.isMine && <p className="mb-4 rounded-xl bg-gray-50 px-3 py-2.5 text-sm text-gray-600">{t('notMineNotice')}</p>}
            <SpecialForm
              values={values}
              onChange={setValues}
              aiFields={NO_AI}
              onTouchField={() => {}}
              canEditItem={entry.item.isMine}
              hidden={entry.item.visibility === 'HIDDEN'}
              onPickPhoto={(file) => setValues({ ...values, photo: { kind: 'file', file, preview: URL.createObjectURL(file) } })}
              submitLabel={!dirty && savedAt ? t('savedShort') : tc('save')}
              submitting={submitting}
              error={error}
              onSubmit={save}
              extraActions={
                <button
                  type="button"
                  onClick={remove}
                  disabled={deleting}
                  className="rounded-full px-5 py-3 text-[15px] font-semibold text-red-600 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-50"
                >
                  {t('delete')}
                </button>
              }
            />
            {entry.item.sourceUrl && (
              <p className="mt-4 truncate text-center text-xs text-gray-400">
                {t('source')}:{' '}
                <a href={entry.item.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                  {hostOf(entry.item.sourceUrl)}
                </a>
              </p>
            )}
          </>
        )}
      </main>
    </div>
  )
}
