'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import type { SpecialSize } from '@prisma/client'
import BearbrickThumb from '@/components/BearbrickThumb'
import Skeleton from '@/components/Skeleton'
import { SPECIAL_SIZES, displayName, sizeLabel, type SpecialEntry } from '@/lib/specials'
import { CameraIcon, LockIcon, SearchIcon, SortIcon } from './icons'

type SortKey = 'recent' | 'name' | 'purchased'

const GRID = 'grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4 lg:grid-cols-6'

function ListSkeleton() {
  return (
    <div className={GRID}>
      {Array.from({ length: 9 }).map((_, i) => (
        <div key={i}>
          <Skeleton className="aspect-[3/4] w-full rounded-2xl" />
          <Skeleton className="mt-1.5 h-3 w-4/5 rounded" />
        </div>
      ))}
    </div>
  )
}

export default function SpecialList({ onAdd, onCount }: { onAdd: () => void; onCount?: (count: number) => void }) {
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

  useEffect(() => {
    if (entries) onCount?.(entries.reduce((n, e) => n + e.quantity, 0))
  }, [entries, onCount])

  const visible = useMemo(() => {
    if (!entries) return []
    const q = query.trim().toLowerCase()
    const list = entries.filter(
      (e) =>
        (size === 'ALL' || e.item.sizes.includes(size)) &&
        (!q || e.item.name.toLowerCase().includes(q) || (e.item.brandName ?? '').toLowerCase().includes(q))
    )
    if (sort === 'name') list.sort((a, b) => displayName(a.item.name).localeCompare(displayName(b.item.name), locale))
    if (sort === 'purchased') list.sort((a, b) => (b.purchasedAt ?? '').localeCompare(a.purchasedAt ?? ''))
    return list
  }, [entries, query, size, sort, locale])

  if (failed) return <p className="py-16 text-center text-sm text-[#6e6e73]">{t('loadFailed')}</p>
  if (!entries) return <ListSkeleton />

  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 px-10 py-16 text-center">
        <div className="flex h-40 w-[120px] items-end justify-center overflow-hidden rounded-[20px] bg-[#f2f2f4]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bearbrick-placeholder.svg" alt="" className="h-32 w-[92px] object-contain opacity-55" />
        </div>
        <p className="text-xl font-bold text-gray-900">{t('emptyTitle')}</p>
        <button
          type="button"
          onClick={onAdd}
          className="flex h-[50px] items-center gap-2 rounded-full bg-gray-900 px-7 text-[17px] font-semibold text-white active:bg-gray-700"
        >
          <CameraIcon size={20} />
          {t('addFirst')}
        </button>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <label className="flex h-9 flex-1 items-center gap-1.5 rounded-[10px] bg-[#f2f2f7] px-2.5 text-[#6e6e73]">
          <SearchIcon />
          <span className="sr-only">{t('search')}</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search')}
            className="min-w-0 flex-1 bg-transparent text-base text-gray-900 placeholder:text-[#8e8e93] focus:outline-none"
          />
        </label>
        {/* The icon is the face; the native select on top opens the OS picker. */}
        <label className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#f2f2f7] text-gray-900">
          <SortIcon />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            aria-label={t('sortLabel')}
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            <option value="recent">{t('sortRecent')}</option>
            <option value="name">{t('sortName')}</option>
            <option value="purchased">{t('sortPurchased')}</option>
          </select>
        </label>
      </div>

      <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(['ALL', ...SPECIAL_SIZES] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={size === s}
            onClick={() => setSize(s)}
            className={`h-8 shrink-0 rounded-full px-3.5 text-sm ${
              size === s ? 'bg-gray-900 font-semibold text-white' : 'bg-[#f2f2f7] font-medium text-gray-900'
            }`}
          >
            {s === 'ALL' ? t('sizeAll') : sizeLabel(s, null, t('sizeOther'))}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="py-12 text-center text-sm text-[#6e6e73]">{t('noResults')}</p>
      ) : (
        <div className={GRID}>
          {visible.map((e) => (
            <Link key={e.id} href={`/my-collection/special/${e.id}`} className="group block">
              <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-[#f2f2f4]">
                <BearbrickThumb src={e.item.imageUrl} alt={e.item.name} />
                {e.quantity > 1 && (
                  <span className="absolute bottom-1.5 right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-gray-900 px-1.5 text-xs font-semibold text-white">
                    {e.quantity}
                  </span>
                )}
                {e.item.isMine && e.item.visibility !== 'PUBLIC' && (
                  <span
                    role="img"
                    aria-label={e.item.visibility === 'HIDDEN' ? t('hidden') : t('private')}
                    className="absolute left-1.5 top-1.5 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-white/90 text-gray-900"
                  >
                    <LockIcon />
                  </span>
                )}
              </div>
              <p className="mx-0.5 mt-1.5 line-clamp-2 text-[13px] leading-[1.3] text-gray-900 group-hover:underline">
                {displayName(e.item.name)}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
