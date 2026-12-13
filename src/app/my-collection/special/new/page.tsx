'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSession, signIn } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { track } from '@vercel/analytics'
import type { SpecialSize } from '@prisma/client'
import SpecialForm, { emptySpecialForm, type AiField, type SpecialFormValues } from '@/components/specials/SpecialForm'
import PhotoPicker from '@/components/specials/PhotoPicker'
import Skeleton from '@/components/Skeleton'
import { compressImage } from '@/lib/compressImage'
import { formToBody, resolvePhotoUrl } from '@/lib/specialsClient'
import type { RegularMatch } from '@/lib/specials'

type Step = 'pick' | 'link' | 'form' | 'saved'
type Method = 'photo' | 'link' | 'manual'

type AnalyzeResult = {
  isBearbrick: boolean
  confidence: 'high' | 'medium' | 'low'
  name: string
  brandName: string
  sizes: SpecialSize[]
  otherSize: number | null
  releaseYear: number | null
  regular: RegularMatch[]
}

type SearchResult = { mine: { id: string; name: string; imageUrl: string | null }[]; regular: RegularMatch[] }

export default function NewSpecialPage() {
  const t = useTranslations('specials')
  const tc = useTranslations('common')
  const router = useRouter()
  const { status } = useSession()

  const [step, setStep] = useState<Step>('pick')
  const [method, setMethod] = useState<Method>('manual')
  const [values, setValues] = useState<SpecialFormValues>(emptySpecialForm)
  const [aiFields, setAiFields] = useState<Set<AiField>>(new Set())
  const [aiName, setAiName] = useState<string | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [savedWarning, setSavedWarning] = useState<string | null>(null)

  const [linkUrl, setLinkUrl] = useState('')
  const [linkLoading, setLinkLoading] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)

  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult | null>(null)

  // Fields the person has typed into since the photo was picked: a slow AI
  // answer must not overwrite them.
  const touched = useRef<Set<AiField>>(new Set())
  const analyzeRun = useRef(0)
  const lastSaved = useRef<Pick<SpecialFormValues, 'sizes' | 'otherSize' | 'brandName'> | null>(null)

  useEffect(() => {
    track('special_add_open')
  }, [])

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      setResults(null)
      return
    }
    const handle = setTimeout(() => {
      fetch(`/api/specials/search?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then(setResults)
        .catch(() => {})
    }, 300)
    return () => clearTimeout(handle)
  }, [query])

  const startForm = (m: Method, initial: Partial<SpecialFormValues> = {}) => {
    touched.current = new Set()
    setMethod(m)
    setAiFields(new Set())
    setAiName(null)
    setNotice(null)
    setError(null)
    setValues({
      ...emptySpecialForm(),
      // Registering several in a row: size and brand usually repeat.
      ...(lastSaved.current ?? {}),
      ...initial,
    })
    setStep('form')
  }

  const analyze = async (file: File) => {
    const run = ++analyzeRun.current
    setAnalyzing(true)
    setNotice(null)
    try {
      let small = file
      try {
        small = await compressImage(file, 1024)
      } catch {}
      const fd = new FormData()
      fd.append('image', small)
      const res = await fetch('/api/specials/analyze', { method: 'POST', body: fd })
      if (run !== analyzeRun.current) return
      if (res.status === 503) return // no API key configured: plain form
      if (res.status === 429) return setNotice(t('aiLimit'))
      if (!res.ok) return setNotice(t('aiFailed'))
      const r: AnalyzeResult = await res.json()
      if (!r.isBearbrick) return setNotice(t('aiFailed'))

      const filled = new Set<AiField>()
      setValues((prev) => {
        const next = { ...prev }
        if (r.name && !touched.current.has('name')) {
          next.name = r.name
          filled.add('name')
        }
        if (r.sizes.length && !touched.current.has('sizes')) {
          next.sizes = r.sizes
          next.otherSize = r.otherSize ? String(r.otherSize) : ''
          filled.add('sizes')
        }
        if (r.brandName && !touched.current.has('brandName')) {
          next.brandName = r.brandName
          filled.add('brandName')
        }
        if (r.releaseYear && !touched.current.has('releaseYear')) {
          next.releaseYear = String(r.releaseYear)
          filled.add('releaseYear')
        }
        return next
      })
      setAiFields(filled)
      setAiName(r.name || null)
      setNotice(r.name ? t('aiFilled') : t('aiLowConfidence'))
    } catch {
      if (run === analyzeRun.current) setNotice(t('aiFailed'))
    } finally {
      if (run === analyzeRun.current) setAnalyzing(false)
    }
  }

  const onPhoto = (file: File) => {
    const preview = URL.createObjectURL(file)
    if (step !== 'form') startForm('photo', { photo: { kind: 'file', file, preview } })
    else setValues((v) => ({ ...v, photo: { kind: 'file', file, preview } }))
    setMethod('photo')
    analyze(file)
  }

  const touchField = (f: AiField) => {
    touched.current.add(f)
    setAiFields((prev) => {
      if (!prev.has(f)) return prev
      const next = new Set(prev)
      next.delete(f)
      return next
    })
  }

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) setLinkUrl(text.trim())
    } catch {
      document.getElementById('special-link-input')?.focus()
    }
  }

  const fetchLink = async () => {
    const url = linkUrl.trim()
    if (!/^https?:\/\//i.test(url)) return setLinkError(t('linkInvalid'))
    setLinkLoading(true)
    setLinkError(null)
    try {
      const res = await fetch('/api/specials/link-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      if (!res.ok) throw new Error()
      const data: { title: string | null; image: string | null; url: string } = await res.json()
      startForm('link', {
        name: (data.title ?? '').slice(0, 100),
        photo: data.image ? { kind: 'url', url: data.image } : null,
        sourceUrl: data.url,
      })
    } catch {
      setLinkError(t('linkFailed'))
    } finally {
      setLinkLoading(false)
    }
  }

  const save = async () => {
    setSubmitting(true)
    setError(null)
    try {
      const imageUrl = await resolvePhotoUrl(values)
      const res = await fetch('/api/specials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formToBody(values, imageUrl), aiName }),
      })
      if (res.status === 429) throw new Error(t('dailyLimit'))
      if (!res.ok) throw new Error(t('saveFailed'))
      const data = await res.json()
      track('special_saved', { method, ai: aiName ? (aiName === values.name.trim() ? 'kept' : 'edited') : 'none' })
      lastSaved.current = { sizes: values.sizes, otherSize: values.otherSize, brandName: values.brandName }
      setSavedId(data.entry.id)
      setSavedWarning(data.imageFailed ? t('imageFailed') : null)
      setStep('saved')
      window.scrollTo(0, 0)
    } catch (e) {
      setError(e instanceof Error && e.message === t('dailyLimit') ? e.message : t('saveFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const back = () => {
    if (step === 'form' || step === 'link') {
      analyzeRun.current++
      setAnalyzing(false)
      setStep('pick')
    } else router.back()
  }

  const header = (
    <header className="border-b border-gray-100 pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-4">
        <button type="button" onClick={back} aria-label={tc('back')} className="-ml-1 p-1 text-gray-900 hover:text-gray-500">
          <svg width="22" height="22" viewBox="0 0 20 20" fill="none">
            <path d="M12.5 4.5L7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <h1 className="truncate text-lg font-bold text-gray-900">{step === 'form' ? t('formTitle') : t('addTitle')}</h1>
      </div>
    </header>
  )

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-white">
        {header}
        <main className="mx-auto max-w-xl space-y-3 px-4 py-6">
          <Skeleton className="h-48 rounded-3xl" />
          <Skeleton className="h-12 rounded-2xl" />
        </main>
      </div>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <div className="min-h-screen bg-white">
        {header}
        <main className="mx-auto max-w-xl px-4 py-10 text-center">
          <button onClick={() => signIn('google')} className="rounded-full bg-gray-900 px-4 py-2 text-sm font-semibold text-white">
            {tc('logIn')}
          </button>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white">
      {header}
      <main className="mx-auto max-w-xl px-4 py-6 pb-24">
        {step === 'pick' && (
          <div className="space-y-4">
            <PhotoPicker onSelect={onPhoto} variant="hero" />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setLinkError(null)
                  setStep('link')
                }}
                className="rounded-2xl py-3 text-sm font-semibold text-gray-700 ring-1 ring-gray-200 hover:ring-gray-400"
              >
                {t('link')}
              </button>
              <button
                type="button"
                onClick={() => startForm('manual', { name: query.trim() })}
                className="rounded-2xl py-3 text-sm font-semibold text-gray-700 ring-1 ring-gray-200 hover:ring-gray-400"
              >
                {t('manual')}
              </button>
            </div>

            <div className="border-t border-gray-100 pt-4">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('searchExisting')}
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-[15px] placeholder:text-gray-400 focus:border-gray-900 focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-gray-400">{t('searchScope')}</p>
              {results && (
                <ul className="mt-3 space-y-1.5">
                  {results.mine.map((m) => (
                    <li key={m.id}>
                      <Link href={`/my-collection/special/${m.id}`} className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm">
                        <span className="shrink-0 font-semibold text-amber-900">{t('inMine')}</span>
                        <span className="truncate text-amber-800">{m.name}</span>
                      </Link>
                    </li>
                  ))}
                  {results.regular.map((r) => (
                    <li key={r.id} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm">
                      <span className="shrink-0 font-semibold text-gray-900">{t('inRegular')}</span>
                      <span className="min-w-0 flex-1 truncate text-gray-600">
                        {r.name}
                        {r.seriesName ? ` · ${r.seriesName}` : ''}
                      </span>
                      {r.owned && <span className="shrink-0 text-xs text-gray-400">{t('owned')}</span>}
                    </li>
                  ))}
                  {results.mine.length === 0 && results.regular.length === 0 && (
                    <li className="py-2 text-center text-sm text-gray-400">{t('noResults')}</li>
                  )}
                </ul>
              )}
            </div>
          </div>
        )}

        {step === 'link' && (
          <div className="space-y-3">
            <p className="text-sm text-gray-600">{t('linkIntro')}</p>
            <div className="flex gap-2">
              <input
                id="special-link-input"
                type="url"
                inputMode="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder={t('linkPlaceholder')}
                className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2.5 text-[15px] placeholder:text-gray-400 focus:border-gray-900 focus:outline-none"
              />
              <button type="button" onClick={paste} className="shrink-0 rounded-xl px-3 text-sm font-semibold text-gray-700 ring-1 ring-gray-200">
                {t('paste')}
              </button>
            </div>
            {linkError && <p className="text-sm text-red-600">{linkError}</p>}
            <button
              type="button"
              onClick={fetchLink}
              disabled={linkLoading || !linkUrl.trim()}
              className="w-full rounded-full bg-gray-900 py-3 text-[15px] font-semibold text-white disabled:opacity-50"
            >
              {linkLoading ? t('fetching') : t('fetchLink')}
            </button>
            <div className="flex justify-between pt-1 text-sm">
              <a
                href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`BE@RBRICK ${query}`.trim())}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-600"
              >
                {t('searchWeb')}
              </a>
              {linkError && (
                <button type="button" onClick={() => startForm('manual')} className="font-semibold text-gray-700">
                  {t('manual')}
                </button>
              )}
            </div>
          </div>
        )}

        {step === 'form' && (
          <SpecialForm
            values={values}
            onChange={setValues}
            aiFields={aiFields}
            onTouchField={touchField}
            analyzing={analyzing}
            notice={notice}
            onPickPhoto={onPhoto}
            onOpenMatch={(id) => router.push(`/my-collection/special/${id}`)}
            submitLabel={tc('save')}
            submitting={submitting}
            error={error}
            onSubmit={save}
          />
        )}

        {step === 'saved' && (
          <div className="space-y-4 py-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-50 text-green-600">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p className="text-lg font-bold text-gray-900">{t('saved')}</p>
            {savedWarning && <p className="text-sm text-amber-700">{savedWarning}</p>}
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setStep('pick')
                }}
                className="rounded-full bg-gray-900 py-3 text-[15px] font-semibold text-white"
              >
                {t('addMore')}
              </button>
              <Link href="/my-collection?tab=special" className="rounded-full py-3 text-[15px] font-semibold text-gray-700 ring-1 ring-gray-200">
                {t('viewList')}
              </Link>
              {savedId && (
                <Link href={`/my-collection/special/${savedId}`} className="py-2 text-sm text-gray-500">
                  {t('viewDetail')}
                </Link>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
