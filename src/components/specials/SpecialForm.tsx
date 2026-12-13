'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { SpecialCondition, SpecialSize } from '@prisma/client'
import { SPECIAL_CONDITIONS, SPECIAL_SIZES, SIZE_PERCENT, NAME_MAX, type RegularMatch } from '@/lib/specials'
import PhotoPicker from './PhotoPicker'

export type PhotoValue = { kind: 'file'; file: File; preview: string } | { kind: 'url'; url: string } | null

export type SpecialFormValues = {
  photo: PhotoValue
  name: string
  sizes: SpecialSize[]
  otherSize: string
  brandName: string
  releaseYear: string
  sourceUrl: string
  isPublic: boolean
  quantity: string
  condition: SpecialCondition | ''
  purchasePrice: string
  purchasedAt: string
  memo: string
}

export type AiField = 'name' | 'sizes' | 'brandName' | 'releaseYear'

export const emptySpecialForm = (): SpecialFormValues => ({
  photo: null,
  name: '',
  sizes: ['S100'],
  otherSize: '',
  brandName: '',
  releaseYear: '',
  sourceUrl: '',
  isPublic: true,
  quantity: '1',
  condition: '',
  purchasePrice: '',
  purchasedAt: '',
  memo: '',
})

type Matches = { mine: { id: string; name: string; imageUrl: string | null }[]; regular: RegularMatch[] }

function AiBadge() {
  return (
    <span className="ml-1.5 inline-flex items-center rounded px-1 text-[10px] font-bold leading-4 text-blue-700 bg-blue-50 ring-1 ring-blue-200">
      AI
    </span>
  )
}

const inputCls =
  'w-full rounded-xl border border-gray-200 px-3 py-2.5 text-[15px] text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none disabled:bg-gray-50 disabled:text-gray-500'

export default function SpecialForm({
  values,
  onChange,
  aiFields,
  onTouchField,
  analyzing,
  notice,
  canEditItem = true,
  hidden = false,
  onPickPhoto,
  onOpenMatch,
  submitLabel,
  submitting,
  error,
  onSubmit,
  extraActions,
}: {
  values: SpecialFormValues
  onChange: (next: SpecialFormValues) => void
  aiFields: Set<AiField>
  onTouchField: (field: AiField) => void
  analyzing?: boolean
  notice?: string | null
  canEditItem?: boolean
  hidden?: boolean
  onPickPhoto: (file: File) => void
  onOpenMatch?: (collectionId: string) => void
  submitLabel: string
  submitting: boolean
  error?: string | null
  onSubmit: () => void
  extraActions?: React.ReactNode
}) {
  const t = useTranslations('specials')
  const [more, setMore] = useState(
    () => !!(values.brandName || values.releaseYear || values.purchasePrice || values.memo || values.condition)
  )
  const [matches, setMatches] = useState<Matches | null>(null)
  const [addedRegular, setAddedRegular] = useState<Set<string>>(new Set())
  const [validation, setValidation] = useState<string | null>(null)
  const firstName = useRef(values.name)

  const set = <K extends keyof SpecialFormValues>(key: K, value: SpecialFormValues[K]) =>
    onChange({ ...values, [key]: value })

  // "Already have it?" hint while typing a name, debounced. Skipped for the
  // name the form opened with on the edit screen - that one is this item.
  useEffect(() => {
    const q = values.name.trim()
    if (q.length < 2 || (!canEditItem && q === firstName.current)) {
      setMatches(null)
      return
    }
    const handle = setTimeout(() => {
      fetch(`/api/specials/search?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: Matches | null) => setMatches(data))
        .catch(() => {})
    }, 400)
    return () => clearTimeout(handle)
  }, [values.name, canEditItem])

  const toggleSize = (size: SpecialSize) => {
    onTouchField('sizes')
    const has = values.sizes.includes(size)
    set('sizes', has ? values.sizes.filter((s) => s !== size) : [...values.sizes, size])
  }

  const addToRegular = async (id: string) => {
    const res = await fetch('/api/collection/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bearbrickId: id }),
    })
    if (res.ok) setAddedRegular((prev) => new Set(prev).add(id))
  }

  const submit = () => {
    if (!values.name.trim()) return setValidation(t('nameMissing'))
    if (values.sizes.length === 0) return setValidation(t('sizeMissing'))
    setValidation(null)
    onSubmit()
  }

  const photoSrc = values.photo?.kind === 'file' ? values.photo.preview : values.photo?.kind === 'url' ? values.photo.url : null
  const mineMatches = matches?.mine.filter((m) => m.name.trim() !== firstName.current.trim() || canEditItem) ?? []
  const regularMatches = matches?.regular ?? []

  return (
    <div className="space-y-5">
      {notice && <p className="rounded-xl bg-blue-50 px-3 py-2.5 text-sm text-blue-900">{notice}</p>}
      {hidden && <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">{t('hiddenNotice')}</p>}

      {/* Photo */}
      <div>
        <div className="relative aspect-[3/4] w-full max-w-[240px] mx-auto overflow-hidden rounded-2xl bg-gray-50 ring-1 ring-gray-100">
          {photoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoSrc} alt="" className="h-full w-full object-contain" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/bearbrick-placeholder.svg" alt="" className="mx-auto h-4/5 w-4/5 translate-y-[12%] object-contain" />
          )}
          {analyzing && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/70 backdrop-blur-[1px]">
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900" />
              <span className="text-sm font-medium text-gray-900">{t('analyzing')}</span>
            </div>
          )}
        </div>
        {canEditItem && (
          <div className="mt-2 flex justify-center gap-2">
            <PhotoPicker onSelect={onPickPhoto} variant="compact" />
            {values.photo && (
              <button type="button" onClick={() => set('photo', null)} className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-900">
                {t('photoRemove')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Name */}
      <div>
        <label className="mb-1.5 flex items-center text-sm font-semibold text-gray-900">
          {t('name')} <span className="ml-1 font-normal text-gray-400">{t('required')}</span>
          {aiFields.has('name') && <AiBadge />}
        </label>
        <input
          value={values.name}
          maxLength={NAME_MAX}
          disabled={!canEditItem}
          onChange={(e) => {
            onTouchField('name')
            set('name', e.target.value)
          }}
          placeholder={t('namePlaceholder')}
          className={inputCls}
        />
        {(mineMatches.length > 0 || regularMatches.length > 0) && (
          <div className="mt-2 space-y-1.5">
            {mineMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenMatch?.(m.id)}
                className="flex w-full items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-left text-sm"
              >
                <span className="shrink-0 font-semibold text-amber-900">{t('inMine')}</span>
                <span className="truncate text-amber-800">{m.name}</span>
              </button>
            ))}
            {regularMatches.map((r) => (
              <div key={r.id} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm">
                <span className="shrink-0 font-semibold text-gray-900">{t('inRegular')}</span>
                <span className="min-w-0 flex-1 truncate text-gray-600">
                  {r.name}
                  {r.seriesName ? ` · ${r.seriesName}` : ''}
                </span>
                {r.owned || addedRegular.has(r.id) ? (
                  <span className="shrink-0 text-xs text-gray-400">{t('owned')}</span>
                ) : (
                  <button type="button" onClick={() => addToRegular(r.id)} className="shrink-0 text-xs font-semibold text-blue-600">
                    {t('addToRegular')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sizes */}
      <div>
        <label className="mb-1.5 flex items-center text-sm font-semibold text-gray-900">
          {t('size')} <span className="ml-1 font-normal text-gray-400">{t('required')}</span>
          {aiFields.has('sizes') && <AiBadge />}
        </label>
        <div className="flex flex-wrap gap-2">
          {SPECIAL_SIZES.map((size) => {
            const on = values.sizes.includes(size)
            return (
              <button
                key={size}
                type="button"
                disabled={!canEditItem}
                onClick={() => toggleSize(size)}
                aria-pressed={on}
                className={`min-w-[64px] rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition-colors ${
                  on ? 'bg-gray-900 text-white ring-gray-900' : 'bg-white text-gray-700 ring-gray-200 hover:ring-gray-400'
                } disabled:opacity-60`}
              >
                {size === 'OTHER' ? t('sizeOther') : `${SIZE_PERCENT[size]}%`}
              </button>
            )
          })}
        </div>
        {values.sizes.includes('OTHER') && (
          <input
            inputMode="numeric"
            value={values.otherSize}
            disabled={!canEditItem}
            onChange={(e) => set('otherSize', e.target.value.replace(/\D/g, '').slice(0, 5))}
            placeholder={t('otherSizePlaceholder')}
            className={`${inputCls} mt-2 max-w-[200px]`}
          />
        )}
        <p className="mt-1.5 text-xs text-gray-400">{t('sizeHint')}</p>
      </div>

      {/* More */}
      <div className="rounded-2xl ring-1 ring-gray-100">
        <button
          type="button"
          onClick={() => setMore((m) => !m)}
          className="flex w-full items-center justify-between px-4 py-3 text-left"
          aria-expanded={more}
        >
          <span>
            <span className="block text-sm font-semibold text-gray-900">{t('more')}</span>
            {!more && <span className="block text-xs text-gray-400">{t('moreHint')}</span>}
          </span>
          <svg width="16" height="16" viewBox="0 0 20 20" className={`text-gray-400 transition-transform ${more ? 'rotate-180' : ''}`}>
            <path d="M5 7.5l5 5 5-5" stroke="currentColor" strokeWidth="1.75" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {more && (
          <div className="grid grid-cols-2 gap-3 border-t border-gray-100 px-4 py-4">
            <div className="col-span-2">
              <label className="mb-1 flex items-center text-xs font-semibold text-gray-600">
                {t('brand')}
                {aiFields.has('brandName') && <AiBadge />}
              </label>
              <input
                value={values.brandName}
                maxLength={100}
                disabled={!canEditItem}
                onChange={(e) => {
                  onTouchField('brandName')
                  set('brandName', e.target.value)
                }}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 flex items-center text-xs font-semibold text-gray-600">
                {t('year')}
                {aiFields.has('releaseYear') && <AiBadge />}
              </label>
              <input
                inputMode="numeric"
                value={values.releaseYear}
                disabled={!canEditItem}
                onChange={(e) => {
                  onTouchField('releaseYear')
                  set('releaseYear', e.target.value.replace(/\D/g, '').slice(0, 4))
                }}
                placeholder="2024"
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600">{t('quantity')}</label>
              <input
                inputMode="numeric"
                value={values.quantity}
                onChange={(e) => set('quantity', e.target.value.replace(/\D/g, '').slice(0, 4))}
                className={inputCls}
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-semibold text-gray-600">{t('condition')}</label>
              <div className="flex flex-wrap gap-2">
                {SPECIAL_CONDITIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={values.condition === c}
                    onClick={() => set('condition', values.condition === c ? '' : c)}
                    className={`rounded-full px-3 py-1.5 text-sm ring-1 ${
                      values.condition === c ? 'bg-gray-900 text-white ring-gray-900' : 'text-gray-700 ring-gray-200'
                    }`}
                  >
                    {t(`condition_${c}`)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600">{t('purchasePrice')}</label>
              <input
                inputMode="numeric"
                value={values.purchasePrice}
                onChange={(e) => set('purchasePrice', e.target.value.replace(/\D/g, '').slice(0, 10))}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600">{t('purchasedAt')}</label>
              <input type="date" value={values.purchasedAt} onChange={(e) => set('purchasedAt', e.target.value)} className={inputCls} />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-semibold text-gray-600">{t('memo')}</label>
              <textarea
                value={values.memo}
                maxLength={1000}
                rows={2}
                onChange={(e) => set('memo', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        )}
      </div>

      {/* Publish */}
      {canEditItem && !hidden && (
        <label className="flex cursor-pointer items-start gap-3">
          <span className="flex-1">
            <span className="block text-sm font-semibold text-gray-900">{t('publish')}</span>
            <span className="block text-xs text-gray-500">{t('publishHint')}</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={values.isPublic}
            onChange={(e) => set('isPublic', e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-gray-200 transition-colors peer-checked:bg-blue-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-300 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
          />
        </label>
      )}

      {(validation || error) && <p className="text-sm text-red-600">{validation || error}</p>}

      <div className="flex gap-2">
        {extraActions}
        <button
          type="button"
          onClick={submit}
          disabled={submitting || analyzing}
          className="flex-1 rounded-full bg-gray-900 py-3 text-[15px] font-semibold text-white hover:bg-gray-700 disabled:opacity-50"
        >
          {submitting ? t('saving') : submitLabel}
        </button>
      </div>
    </div>
  )
}
