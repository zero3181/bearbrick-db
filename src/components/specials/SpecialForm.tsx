'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { SpecialCondition, SpecialSize } from '@prisma/client'
import { SPECIAL_CONDITIONS, SPECIAL_SIZES, SIZE_PERCENT, NAME_MAX, type RegularMatch } from '@/lib/specials'
import ActionSheet from './ActionSheet'
import { CameraIcon, PhotosIcon, SparkleIcon, TrashIcon } from './icons'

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

// Returns the message key for the first problem, or null if it can be saved.
export function validateSpecialForm(values: SpecialFormValues): 'nameMissing' | 'sizeMissing' | null {
  if (!values.name.trim()) return 'nameMissing'
  if (values.sizes.length === 0) return 'sizeMissing'
  return null
}

const digits = (s: string, max: number) => s.replace(/\D/g, '').slice(0, max)

// iOS grouped-list building blocks.
function Group({ title, footer, children }: { title?: string; footer?: string; children: React.ReactNode }) {
  return (
    <section>
      {title && <h2 className="mx-4 mb-1.5 text-[13px] font-medium text-[#6e6e73]">{title}</h2>}
      <div className="overflow-hidden rounded-xl bg-white">{children}</div>
      {footer && <p className="mx-4 mt-1.5 text-[13px] text-[#6e6e73]">{footer}</p>}
    </section>
  )
}

const ROW = 'flex min-h-12 items-center gap-2 border-b border-[#e5e5ea] px-4 last:border-b-0'
const FIELD =
  'min-w-0 bg-transparent text-[17px] text-gray-900 placeholder:text-[#8e8e93] focus:outline-none disabled:text-[#6e6e73]'
const VALUE_FIELD = `${FIELD} text-right text-[#6e6e73] focus:text-gray-900`

function LabeledRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className={ROW}>
      <label htmlFor={htmlFor} className="flex-1 text-[17px] text-gray-900">
        {label}
      </label>
      {children}
    </div>
  )
}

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
  onRestoreOriginal,
  onOpenMatch,
  selfId,
  error,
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
  // Set while the photo shown is an automatic crop of the one picked.
  onRestoreOriginal?: () => void
  onOpenMatch?: (collectionId: string) => void
  // The collection row being edited, so it isn't offered as its own duplicate.
  selfId?: string
  error?: string | null
}) {
  const t = useTranslations('specials')
  const [matches, setMatches] = useState<Matches | null>(null)
  const [addedRegular, setAddedRegular] = useState<Set<string>>(new Set())
  const [photoSheet, setPhotoSheet] = useState(false)
  const firstName = useRef(values.name)

  const set = <K extends keyof SpecialFormValues>(key: K, value: SpecialFormValues[K]) =>
    onChange({ ...values, [key]: value })

  // "Already have it?" hint while typing a name, debounced. Skipped for the
  // name the form opened with on the edit screen - that one is this item.
  useEffect(() => {
    const q = values.name.trim()
    if (q.length < 2 || (selfId && q === firstName.current.trim())) {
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
  }, [values.name, selfId])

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

  const quantity = Math.max(1, Number(values.quantity) || 1)
  const photoSrc = values.photo?.kind === 'file' ? values.photo.preview : values.photo?.kind === 'url' ? values.photo.url : null
  const mineMatches = matches?.mine.filter((m) => m.id !== selfId) ?? []
  // Regular series figures are 100% only: a 400%/1000% item can't be one of them.
  const regularMatches = values.sizes.length === 0 || values.sizes.includes('S100') ? (matches?.regular ?? []) : []
  const ai = (f: AiField) => aiFields.has(f) && <SparkleIcon label={t('aiAutofill')} />

  return (
    <div className="space-y-7">
      {/* Photo */}
      <div>
        <div className="relative mx-auto aspect-[3/4] w-48 overflow-hidden rounded-[20px] bg-white">
          {photoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoSrc} alt="" className="h-full w-full object-contain" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/bearbrick-placeholder.svg" alt="" className="mx-auto h-4/5 w-4/5 translate-y-[12%] object-contain opacity-55" />
          )}
          {analyzing && (
            <div role="status" aria-label={t('analyzing')} className="absolute inset-0 flex items-center justify-center bg-white/70">
              <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-black/10 border-t-gray-900" />
            </div>
          )}
          {canEditItem && (
            <button
              type="button"
              onClick={() => setPhotoSheet(true)}
              aria-label={t('photoChange')}
              className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-gray-900/75 text-white active:bg-gray-900"
            >
              <CameraIcon size={18} />
            </button>
          )}
        </div>
        {notice && <p className="mx-auto mt-3 max-w-xs text-center text-[13px] text-[#6e6e73]">{notice}</p>}
      </div>
      <ActionSheet
        open={photoSheet}
        onClose={() => setPhotoSheet(false)}
        label={t('photoChange')}
        actions={[
          { key: 'camera', label: t('takePhoto'), icon: <CameraIcon />, photo: 'camera', onPhoto: onPickPhoto },
          { key: 'photos', label: t('library'), icon: <PhotosIcon />, photo: 'photos', onPhoto: onPickPhoto },
          ...(onRestoreOriginal
            ? [{ key: 'original', label: t('photoOriginal'), icon: <PhotosIcon />, onClick: onRestoreOriginal }]
            : []),
          ...(values.photo
            ? [{ key: 'remove', label: t('photoRemove'), icon: <TrashIcon />, destructive: true, onClick: () => set('photo', null) }]
            : []),
        ]}
      />

      {hidden && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{t('hiddenNotice')}</p>}
      {!canEditItem && <p className="px-4 text-[13px] text-[#6e6e73]">{t('notMineNotice')}</p>}
      {error && (
        <p role="alert" className="px-4 text-sm font-medium text-[#d70015]">
          {error}
        </p>
      )}

      {/* Name */}
      <div>
        <Group>
          <div className={ROW}>
            <label htmlFor="special-name" className="sr-only">
              {t('name')}
            </label>
            <input
              id="special-name"
              value={values.name}
              maxLength={NAME_MAX}
              disabled={!canEditItem}
              onChange={(e) => {
                onTouchField('name')
                set('name', e.target.value)
              }}
              placeholder={t('name')}
              className={`${FIELD} flex-1`}
            />
            {ai('name')}
          </div>
        </Group>
        {(mineMatches.length > 0 || regularMatches.length > 0) && (
          <div className="mt-2 space-y-1.5">
            {mineMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenMatch?.(m.id)}
                className="flex w-full items-center gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-left text-sm"
              >
                <span className="shrink-0 font-semibold text-amber-900">{t('dupMine')}</span>
                <span className="min-w-0 flex-1 truncate text-amber-800">{m.name}</span>
                <span className="shrink-0 text-xs font-semibold text-amber-900">{t('view')} ›</span>
              </button>
            ))}
            {regularMatches.map((r) => (
              <div key={r.id} className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm">
                <span className="shrink-0 font-semibold text-gray-900">{t('inRegular100')}</span>
                <span className="min-w-0 flex-1 truncate text-[#6e6e73]">
                  {r.name}
                  {r.seriesName ? ` · ${r.seriesName}` : ''}
                </span>
                {r.owned || addedRegular.has(r.id) ? (
                  <span className="shrink-0 text-xs text-[#6e6e73]">{t('owned')}</span>
                ) : (
                  <button type="button" onClick={() => addToRegular(r.id)} className="shrink-0 text-xs font-semibold text-[#0a66d6]">
                    {t('addToRegular')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sizes */}
      <section>
        <h2 className="mx-4 mb-1.5 flex items-center gap-1 text-[13px] font-medium text-[#6e6e73]">
          {t('size')}
          {aiFields.has('sizes') && <SparkleIcon size={14} label={t('aiAutofill')} />}
        </h2>
        <div className="space-y-2.5 rounded-xl bg-white px-3 py-2.5">
          <div className="flex flex-wrap gap-1.5">
            {SPECIAL_SIZES.map((size) => {
              const on = values.sizes.includes(size)
              return (
                <button
                  key={size}
                  type="button"
                  disabled={!canEditItem}
                  onClick={() => toggleSize(size)}
                  aria-pressed={on}
                  className={`h-[34px] min-w-16 rounded-full px-3.5 text-[15px] disabled:opacity-60 ${
                    on ? 'bg-gray-900 font-semibold text-white' : 'bg-[#f2f2f7] font-medium text-gray-900'
                  }`}
                >
                  {size === 'OTHER' ? t('sizeOther') : `${SIZE_PERCENT[size]}%`}
                </button>
              )
            })}
          </div>
          {values.sizes.includes('OTHER') && (
            <input
              inputMode="numeric"
              aria-label={t('otherSizePlaceholder')}
              value={values.otherSize}
              disabled={!canEditItem}
              onChange={(e) => set('otherSize', digits(e.target.value, 5))}
              placeholder={t('otherSizePlaceholder')}
              className={`${FIELD} w-full rounded-lg bg-[#f2f2f7] px-3 py-2`}
            />
          )}
        </div>
      </section>

      {/* Ownership */}
      <Group title={t('groupOwn')}>
        <div className={ROW}>
          <span className="flex-1 text-[17px] text-gray-900">{t('quantity')}</span>
          <div className="flex items-center rounded-lg bg-[#f2f2f7]">
            <button
              type="button"
              aria-label={t('qtyDec')}
              disabled={quantity <= 1}
              onClick={() => set('quantity', String(quantity - 1))}
              className="h-8 w-11 text-xl text-gray-900 disabled:text-[#c7c7cc]"
            >
              −
            </button>
            <span aria-live="polite" className="min-w-6 text-center text-[17px] font-semibold tabular-nums">
              {quantity}
            </span>
            <button
              type="button"
              aria-label={t('qtyInc')}
              onClick={() => set('quantity', String(Math.min(9999, quantity + 1)))}
              className="h-8 w-11 text-xl text-gray-900"
            >
              +
            </button>
          </div>
        </div>
        <div className={`${ROW} py-2`}>
          <div role="radiogroup" aria-label={t('condition')} className="grid flex-1 grid-cols-3 gap-0.5 rounded-[9px] bg-[#f2f2f7] p-0.5">
            {SPECIAL_CONDITIONS.map((c) => {
              const on = values.condition === c
              return (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  // Tapping the selected one again clears it: condition is optional.
                  onClick={() => set('condition', on ? '' : c)}
                  className={`h-[30px] rounded-[7px] text-[13px] text-gray-900 ${
                    on ? 'bg-white font-semibold shadow-[0_1px_3px_rgba(0,0,0,.12)]' : 'font-medium'
                  }`}
                >
                  {t(`condition_${c}`)}
                </button>
              )
            })}
          </div>
        </div>
        <LabeledRow label={t('purchasePriceShort')} htmlFor="special-price">
          <input
            id="special-price"
            inputMode="numeric"
            value={values.purchasePrice}
            onChange={(e) => set('purchasePrice', digits(e.target.value, 10))}
            placeholder="₩0"
            className={`${VALUE_FIELD} w-36`}
          />
        </LabeledRow>
        <LabeledRow label={t('purchasedAt')} htmlFor="special-date">
          <input
            id="special-date"
            type="date"
            value={values.purchasedAt}
            onChange={(e) => set('purchasedAt', e.target.value)}
            className={`${VALUE_FIELD} w-40`}
          />
        </LabeledRow>
      </Group>

      {/* Item info */}
      <Group title={t('groupInfo')}>
        <LabeledRow label={t('brandShort')} htmlFor="special-brand">
          <input
            id="special-brand"
            value={values.brandName}
            maxLength={100}
            disabled={!canEditItem}
            onChange={(e) => {
              onTouchField('brandName')
              set('brandName', e.target.value)
            }}
            placeholder={t('none')}
            className={`${VALUE_FIELD} w-44`}
          />
          {ai('brandName')}
        </LabeledRow>
        <LabeledRow label={t('year')} htmlFor="special-year">
          <input
            id="special-year"
            inputMode="numeric"
            value={values.releaseYear}
            disabled={!canEditItem}
            onChange={(e) => {
              onTouchField('releaseYear')
              set('releaseYear', digits(e.target.value, 4))
            }}
            placeholder={t('none')}
            className={`${VALUE_FIELD} w-24`}
          />
          {ai('releaseYear')}
        </LabeledRow>
      </Group>

      <Group>
        <div className="px-4 py-3">
          <label htmlFor="special-memo" className="sr-only">
            {t('memo')}
          </label>
          <textarea
            id="special-memo"
            value={values.memo}
            maxLength={1000}
            rows={3}
            onChange={(e) => set('memo', e.target.value)}
            placeholder={t('memo')}
            className={`${FIELD} w-full resize-none`}
          />
        </div>
      </Group>

      {canEditItem && !hidden && (
        <Group footer={t('publicNote')}>
          <div className={ROW}>
            <span id="special-public" className="flex-1 text-[17px] text-gray-900">
              {t('catalogPublic')}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={values.isPublic}
              aria-labelledby="special-public"
              onClick={() => set('isPublic', !values.isPublic)}
              className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 ${
                values.isPublic ? 'bg-[#34c759]' : 'bg-[#e9e9eb]'
              }`}
            >
              <span
                className={`absolute left-0.5 top-0.5 h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,.18)] transition-transform ${
                  values.isPublic ? 'translate-x-5' : ''
                }`}
              />
            </button>
          </div>
        </Group>
      )}
    </div>
  )
}
