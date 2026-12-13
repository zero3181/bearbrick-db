'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession, signIn } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { track } from '@vercel/analytics'
import type { SpecialSize } from '@prisma/client'
import SpecialForm, {
  emptySpecialForm,
  validateSpecialForm,
  type AiField,
  type SpecialFormValues,
} from '@/components/specials/SpecialForm'
import SheetNav, { navTextButton } from '@/components/specials/SheetNav'
import { SearchIcon } from '@/components/specials/icons'
import Skeleton from '@/components/Skeleton'
import { compressImage } from '@/lib/compressImage'
import { cropImage, type CropBox } from '@/lib/cropImage'
import { formToBody, resolvePhotoUrl } from '@/lib/specialsClient'
import { lastSavedDefaults, rememberSaved, takePendingPhoto } from '@/lib/specialsDraft'
import type { RegularMatch } from '@/lib/specials'

type Step = 'link' | 'form'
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
  box: CropBox | null
}

const LIST = '/my-collection?tab=special'

// Reached from the list's "+" sheet: ?from=photo (a picked photo waits in
// specialsDraft), ?from=link, or nothing for typing it in.
export default function NewSpecialPage() {
  const t = useTranslations('specials')
  const tc = useTranslations('common')
  const router = useRouter()
  const { status } = useSession()

  const [step, setStep] = useState<Step | null>(null)
  const [method, setMethod] = useState<Method>('manual')
  const [values, setValues] = useState<SpecialFormValues>(emptySpecialForm)
  const [aiFields, setAiFields] = useState<Set<AiField>>(new Set())
  const [aiName, setAiName] = useState<string | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [linkUrl, setLinkUrl] = useState('')
  const [linkLoading, setLinkLoading] = useState(false)
  const [linkFailed, setLinkFailed] = useState(false)

  // Fields the person has typed into since the photo was picked: a slow AI
  // answer must not overwrite them.
  const touched = useRef<Set<AiField>>(new Set())
  const analyzeRun = useRef(0)
  // The photo as picked, kept while the form shows the AI-cropped version.
  const [original, setOriginal] = useState<File | null>(null)
  const currentPhoto = useRef<File | null>(null)
  useEffect(() => {
    currentPhoto.current = values.photo?.kind === 'file' ? values.photo.file : null
  }, [values.photo])

  const leave = () => {
    analyzeRun.current++
    // Opened from the list: go back to it. Opened directly: replace.
    if (window.history.length > 1) router.back()
    else router.replace(LIST)
  }

  const startForm = (m: Method, initial: Partial<SpecialFormValues> = {}) => {
    touched.current = new Set()
    setMethod(m)
    setAiFields(new Set())
    setAiName(null)
    setNotice(null)
    setError(null)
    // Registering several in a row: size and brand usually repeat.
    setValues({ ...emptySpecialForm(), ...lastSavedDefaults(), ...initial })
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
      // The sparkle marks say what AI filled; only an empty name needs words.
      setNotice(r.name ? null : t('aiLowConfidence'))

      // Screenshots and shelf shots: keep just the figure.
      if (r.box) {
        try {
          const cropped = await cropImage(file, r.box)
          if (run !== analyzeRun.current || cropped === file) return
          // The person may have picked another photo meanwhile.
          if (currentPhoto.current !== file) return
          setValues((prev) => ({ ...prev, photo: { kind: 'file', file: cropped, preview: URL.createObjectURL(cropped) } }))
          setOriginal(file)
        } catch {}
      }
    } catch {
      if (run === analyzeRun.current) setNotice(t('aiFailed'))
    } finally {
      if (run === analyzeRun.current) setAnalyzing(false)
    }
  }

  const restoreOriginal = () => {
    if (!original) return
    setValues((v) => ({ ...v, photo: { kind: 'file', file: original, preview: URL.createObjectURL(original) } }))
    setOriginal(null)
  }

  const onPhoto = (file: File, first = false) => {
    setOriginal(null)
    const photo = { kind: 'file' as const, file, preview: URL.createObjectURL(file) }
    if (first) startForm('photo', { photo })
    else setValues((v) => ({ ...v, photo }))
    setMethod('photo')
    analyze(file)
  }

  // Runs once: pick up what the "+" sheet chose.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    track('special_add_open')
    const from = new URLSearchParams(window.location.search).get('from')
    if (from === 'link') return setStep('link')
    const file = from === 'photo' ? takePendingPhoto() : null
    if (file) onPhoto(file, true)
    else startForm('manual')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
    if (!/^https?:\/\//i.test(url)) return setLinkFailed(true)
    setLinkLoading(true)
    setLinkFailed(false)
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
      setLinkFailed(true)
    } finally {
      setLinkLoading(false)
    }
  }

  const save = async () => {
    const problem = validateSpecialForm(values)
    if (problem) return setError(t(problem))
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
      const data: { imageFailed?: boolean } = await res.json()
      track('special_saved', { method, ai: aiName ? (aiName === values.name.trim() ? 'kept' : 'edited') : 'none' })
      rememberSaved(values)
      router.replace(`${LIST}&saved=${data.imageFailed ? 'noimage' : '1'}`)
    } catch (e) {
      setError(e instanceof Error && e.message === t('dailyLimit') ? e.message : t('saveFailed'))
      window.scrollTo(0, 0)
      setSubmitting(false)
    }
  }

  const cancel = (
    <button type="button" onClick={leave} className={navTextButton}>
      {tc('cancel')}
    </button>
  )

  if (status === 'loading' || step === null) {
    return (
      <div className="min-h-screen bg-[#f2f2f7]">
        <SheetNav left={cancel} title={t('newItem')} />
        <main className="mx-auto max-w-xl space-y-6 px-4 py-4">
          <Skeleton className="mx-auto aspect-[3/4] w-48 rounded-[20px]" />
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-14 rounded-xl" />
        </main>
      </div>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <div className="min-h-screen bg-[#f2f2f7]">
        <SheetNav left={cancel} title={t('newItem')} />
        <main className="mx-auto max-w-xl px-4 py-10 text-center">
          <button onClick={() => signIn('google')} className="rounded-full bg-gray-900 px-5 py-2.5 text-[15px] font-semibold text-white">
            {tc('logIn')}
          </button>
        </main>
      </div>
    )
  }

  if (step === 'link') {
    return (
      <div className="min-h-screen bg-[#f2f2f7]">
        <SheetNav
          left={cancel}
          title={t('linkShort')}
          right={
            <button
              type="button"
              onClick={fetchLink}
              disabled={linkLoading || !linkUrl.trim()}
              className={`${navTextButton} font-semibold`}
            >
              {linkLoading ? t('fetching') : t('next')}
            </button>
          }
        />
        <main className="mx-auto max-w-xl px-4 py-4">
          <div className="flex min-h-12 items-center gap-2 rounded-xl bg-white pl-4 pr-2">
            <label htmlFor="special-link-input" className="sr-only">
              {t('linkShort')}
            </label>
            <input
              id="special-link-input"
              type="url"
              inputMode="url"
              autoFocus
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchLink()}
              placeholder="https://"
              className="min-w-0 flex-1 bg-transparent text-[17px] text-gray-900 placeholder:text-[#8e8e93] focus:outline-none"
            />
            <button type="button" onClick={paste} className="h-8 shrink-0 rounded-full bg-[#f2f2f7] px-3 text-[15px] font-semibold text-gray-900">
              {t('paste')}
            </button>
          </div>
          {linkFailed && (
            <p role="alert" className="mx-4 mt-2 text-[13px] text-[#d70015]">
              {t('linkFailedShort')}{' '}
              <button type="button" onClick={() => startForm('manual')} className="font-semibold text-gray-900 underline">
                {t('manual')}
              </button>
            </p>
          )}
          <a
            href="https://www.google.com/search?tbm=isch&q=BE%40RBRICK"
            target="_blank"
            rel="noopener noreferrer"
            className="mx-4 mt-5 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#0a66d6]"
          >
            <SearchIcon />
            {t('searchWeb')}
          </a>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f2f2f7]">
      <SheetNav
        left={cancel}
        title={t('newItem')}
        right={
          <button type="button" onClick={save} disabled={submitting || analyzing} className={`${navTextButton} font-bold`}>
            {submitting ? t('saving') : tc('save')}
          </button>
        }
      />
      <main className="mx-auto max-w-xl px-4 pb-16 pt-4">
        <SpecialForm
          values={values}
          onChange={setValues}
          aiFields={aiFields}
          onTouchField={touchField}
          analyzing={analyzing}
          notice={notice}
          onPickPhoto={(file) => onPhoto(file)}
          onRestoreOriginal={original ? restoreOriginal : undefined}
          onOpenMatch={(id) => router.push(`/my-collection/special/${id}`)}
          error={error}
        />
      </main>
    </div>
  )
}
