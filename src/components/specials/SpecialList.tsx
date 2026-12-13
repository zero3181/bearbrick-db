'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import type { SpecialSize } from '@prisma/client'
import BearbrickThumb from '@/components/BearbrickThumb'
import Skeleton from '@/components/Skeleton'
import { SPECIAL_SIZES, sizeLabel, type SpecialEntry } from '@/lib/specials'

type SortKey = 'recent' | 'name' | 'purchased'

function ListSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl border border-gray-100">
          <Skeleton className="aspect-[3/4] w-full" />
          <div className="space-y-1.5 p-2.5">
            <Skeleton className="h-3.5 w-4/5 rounded" />
            <Skeleton className="h-3 w-1/3 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}

function AddButton({ label }: { label: string }) {
  return (
    <Link
      href="/my-collection/special/new"
      aria-label={label}
      className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-5 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-gray-900 text-white shadow-lg hover:bg-gray-700"
    >
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </Link>
  )
}

export default function SpecialList() {
  const t = useTranslations('specials')
  const locale = useLocale()
  const [entries, setEntries] = useState<SpecialEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [size, setSize] = useState<SpecialSize | 'ALL'>('ALL')
  const [sort, setSort] = useState<SortKey>('recent')

  useEffect(() => {
    fetch('/api/specials')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { entries: SpecialEntry[] }) => setEntries(d.entries))
      .catch(() => setFailed(true))
  }, [])

  const visible = useMemo(() => {
    if (!entries) return []
    const q = query.trim().toLowerCase()
    const list = entries.filter(
      (e) =>
        (size === 'ALL' || e.item.sizes.includes(size)) &&
        (!q || e.item.name.toLowerCase().includes(q) || (e.item.brandName ?? '').toLowerCase().includes(q))
    )
    if (sort === 'name') list.sort((a, b) => a.item.name.localeCompare(b.item.name, locale))
    if (sort === 'purchased') list.sort((a, b) => (b.purchasedAt ?? '').localeCompare(a.purchasedAt ?? ''))
    return list
  }, [entries, query, size, sort, locale])

  if (failed) return <p className="py-16 text-center text-sm text-gray-400">{t('loadFailed')}</p>
  if (!entries) return <ListSkeleton />

  if (entries.length === 0) {
    return (
      <div className="rounded-2xl bg-gray-50 px-6 py-12 text-center">
        <p className="mb-1 text-lg font-semibold text-gray-900">{t('emptyTitle')}</p>
        <p className="mb-5 text-sm text-gray-500">{t('emptyBody')}</p>
        <Link href="/my-collection/special/new" className="inline-block rounded-full bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white">
          {t('addFirst')}
        </Link>
      </div>
    )
  }

  const count = entries.reduce((n, e) => n + e.quantity, 0)
  const spent = entries.reduce((n, e) => n + (e.purchasePrice ?? 0) * e.quantity, 0)
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'KRW', maximumFractionDigits: 0 })

  return (
    <div>
      <p className="mb-3 text-sm text-gray-500">
        {spent > 0 ? t('summary', { count, amount: money.format(spent) }) : t('summaryNoPrice', { count })}
      </p>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('listSearch')}
        className="mb-3 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-[15px] placeholder:text-gray-400 focus:border-gray-900 focus:outline-none"
      />
      <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1">
        {(['ALL', ...SPECIAL_SIZES] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSize(s)}
            className={`shrink-0 rounded-full px-3 py-1 text-sm ring-1 ${
              size === s ? 'bg-gray-900 text-white ring-gray-900' : 'text-gray-700 ring-gray-200'
            }`}
          >
            {s === 'ALL' ? t('sizeAll') : sizeLabel(s, null, t('sizeOther'))}
          </button>
        ))}
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          className="ml-auto shrink-0 bg-transparent py-1 text-sm text-gray-600 focus:outline-none"
          aria-label={t('sortLabel')}
        >
          <option value="recent">{t('sortRecent')}</option>
          <option value="name">{t('sortName')}</option>
          <option value="purchased">{t('sortPurchased')}</option>
        </select>
      </div>

      {visible.length === 0 ? (
        <p className="py-12 text-center text-sm text-gray-400">{t('noResults')}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((e) => (
            <Link
              key={e.id}
              href={`/my-collection/special/${e.id}`}
              className="overflow-hidden rounded-2xl border border-gray-100 transition-shadow hover:shadow-md"
            >
              <div className="relative aspect-[3/4] bg-gray-50">
                <BearbrickThumb src={e.item.imageUrl} alt={e.item.name} />
                {e.quantity > 1 && (
                  <span className="absolute right-2 top-2 rounded-full bg-gray-900/80 px-2 py-0.5 text-xs font-semibold text-white">
                    ×{e.quantity}
                  </span>
                )}
                {e.item.isMine && e.item.visibility !== 'PUBLIC' && (
                  <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-gray-600">
                    {e.item.visibility === 'HIDDEN' ? t('hidden') : t('private')}
                  </span>
                )}
              </div>
              <div className="p-2.5">
                <p className="line-clamp-2 text-sm font-semibold leading-snug text-gray-900">{e.item.name}</p>
                <p className="mt-0.5 truncate text-xs text-gray-500">
                  {e.item.sizes.map((s) => sizeLabel(s, e.item.otherSize, t('sizeOther'))).join(' · ')}
                  {e.item.brandName ? ` · ${e.item.brandName}` : ''}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
      <AddButton label={t('add')} />
    </div>
  )
}
