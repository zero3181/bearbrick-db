'use client'

import { use, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useLocale, useTranslations } from 'next-intl'
import SpecialForm, { validateSpecialForm, type AiField, type SpecialFormValues } from '@/components/specials/SpecialForm'
import SheetNav, { navTextButton } from '@/components/specials/SheetNav'
import { BackIcon, ExternalIcon } from '@/components/specials/icons'
import BearbrickThumb from '@/components/BearbrickThumb'
import Skeleton from '@/components/Skeleton'
import { entryToForm, formToBody, resolvePhotoUrl } from '@/lib/specialsClient'
import { sizeLabel, type SpecialEntry } from '@/lib/specials'

const NO_AI = new Set<AiField>()
const LIST = '/my-collection?tab=special'

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

// Shows the item; "Edit" opens it as a form. Someone who didn't register the
// item only gets their ownership fields in the form.
export default function SpecialDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const t = useTranslations('specials')
  const tc = useTranslations('common')
  const locale = useLocale()
  const router = useRouter()
  const { status } = useSession()

  const [entry, setEntry] = useState<SpecialEntry | null>(null)
  const [values, setValues] = useState<SpecialFormValues | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (status !== 'authenticated') return
    fetch(`/api/specials/${id}`)
      .then(async (res) => {
        if (!res.ok) return setNotFound(true)
        const data: { entry: SpecialEntry } = await res.json()
        setEntry(data.entry)
      })
      .catch(() => setNotFound(true))
  }, [id, status])

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/my-collection')
  }, [status, router])

  const back = () => {
    if (window.history.length > 1) router.back()
    else router.replace(LIST)
  }

  const startEdit = () => {
    if (!entry) return
    setError(null)
    setValues(entryToForm(entry))
  }

  const save = async () => {
    if (!values) return
    const problem = validateSpecialForm(values)
    if (problem) return setError(t(problem))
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
      if (data.imageFailed) setError(t('imageFailed'))
      else setValues(null)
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
    if (res.ok) router.replace(LIST)
    else {
      setDeleting(false)
      setError(t('saveFailed'))
    }
  }

  // Edit mode: the form, as its own modal-style screen.
  if (entry && values) {
    return (
      <div className="min-h-screen bg-[#f2f2f7]">
        <SheetNav
          left={
            <button type="button" onClick={() => setValues(null)} className={navTextButton}>
              {tc('cancel')}
            </button>
          }
          title={t('edit')}
          right={
            <button type="button" onClick={save} disabled={submitting} className={`${navTextButton} font-bold`}>
              {submitting ? t('saving') : tc('save')}
            </button>
          }
        />
        <main className="mx-auto max-w-xl px-4 pb-16 pt-4">
          <SpecialForm
            values={values}
            onChange={setValues}
            aiFields={NO_AI}
            onTouchField={() => {}}
            canEditItem={entry.item.isMine}
            selfId={entry.id}
            hidden={entry.item.visibility === 'HIDDEN'}
            onPickPhoto={(file) => setValues({ ...values, photo: { kind: 'file', file, preview: URL.createObjectURL(file) } })}
            error={error}
          />
        </main>
      </div>
    )
  }

  const it = entry?.item
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'KRW', maximumFractionDigits: 0 })
  const subtitle = it
    ? [it.sizes.map((s) => sizeLabel(s, it.otherSize, t('sizeOther'))).join(' · '), it.brandName, it.releaseYear]
        .filter(Boolean)
        .join(' · ')
    : ''
  const rows: [string, string][] = entry
    ? [
        [t('quantity'), String(entry.quantity)],
        ...(entry.condition ? [[t('condition'), t(`condition_${entry.condition}`)] as [string, string]] : []),
        ...(entry.purchasePrice != null ? [[t('purchasePriceShort'), money.format(entry.purchasePrice)] as [string, string]] : []),
        ...(entry.purchasedAt
          ? [[t('purchasedAt'), new Date(entry.purchasedAt).toLocaleDateString(locale)] as [string, string]]
          : []),
        ...(entry.item.isMine
          ? [
              [
                t('catalog'),
                entry.item.visibility === 'PUBLIC' ? t('public') : entry.item.visibility === 'HIDDEN' ? t('hidden') : t('private'),
              ] as [string, string],
            ]
          : []),
      ]
    : []

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-11 max-w-xl items-center justify-between px-2">
          <button type="button" onClick={back} aria-label={tc('back')} className="flex h-11 w-11 items-center justify-center text-gray-900">
            <BackIcon />
          </button>
          {entry && (
            <button type="button" onClick={startEdit} className={`${navTextButton} font-semibold`}>
              {t('edit')}
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pb-16 pt-2">
        {notFound ? (
          <p className="py-16 text-center text-sm text-[#6e6e73]">{t('notFound')}</p>
        ) : !entry || !it ? (
          <div className="space-y-4">
            <Skeleton className="aspect-[3/4] w-full rounded-3xl" />
            <Skeleton className="h-7 w-3/4 rounded" />
            <Skeleton className="h-4 w-1/2 rounded" />
          </div>
        ) : (
          <>
            <div className="mx-auto aspect-[3/4] max-w-md overflow-hidden rounded-3xl bg-[#f2f2f4]">
              <BearbrickThumb src={it.imageUrl} alt={it.name} />
            </div>
            <h1 className="mt-5 text-2xl font-bold leading-tight tracking-tight text-gray-900">{it.name}</h1>
            {subtitle && <p className="mt-1 text-[15px] text-[#6e6e73]">{subtitle}</p>}

            <dl className="mt-6 border-t border-[#e5e5ea]">
              {rows.map(([k, v]) => (
                <div key={k} className="flex min-h-12 items-center border-b border-[#e5e5ea]">
                  <dt className="flex-1 text-[17px] text-gray-900">{k}</dt>
                  <dd className="text-[17px] text-[#6e6e73]">{v}</dd>
                </div>
              ))}
            </dl>
            {entry.memo && <p className="whitespace-pre-line border-b border-[#e5e5ea] py-3 text-[15px] text-gray-900">{entry.memo}</p>}
            {it.sourceUrl && (
              <a
                href={it.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center gap-1.5 border-b border-[#e5e5ea] text-[17px] text-[#0a66d6]"
              >
                <span className="truncate">{hostOf(it.sourceUrl)}</span>
                <ExternalIcon />
              </a>
            )}

            {error && (
              <p role="alert" className="mt-4 text-sm text-[#d70015]">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={remove}
              disabled={deleting}
              className="mt-8 h-[50px] w-full rounded-xl bg-[#f2f2f7] text-[17px] text-[#d70015] active:bg-[#e5e5ea] disabled:opacity-50"
            >
              {t('deleteFromCollection')}
            </button>
          </>
        )}
      </main>
    </div>
  )
}
