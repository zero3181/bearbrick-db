'use client'

// Shared building blocks for the two lists on My Collection (regular series
// and collab & limited) so both look and behave the same: search + sort +
// grid/list toggle, a chip row, and either a 3-column tile grid or a list.

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import BearbrickThumb from '@/components/BearbrickThumb'
import Skeleton from '@/components/Skeleton'
import { ChevronRightIcon, GridIcon, ListIcon, SearchIcon, SortIcon } from '@/components/specials/icons'

export type ViewMode = 'grid' | 'list'
export const VIEW_STORAGE_KEY = 'myCollectionView'

export const GRID = 'grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4 lg:grid-cols-6'

export function Toolbar<S extends string>({
  query,
  onQuery,
  sort,
  sortOptions,
  onSort,
  view,
  onView,
}: {
  query: string
  onQuery: (q: string) => void
  sort: S
  sortOptions: { value: S; label: string }[]
  onSort: (s: S) => void
  view: ViewMode
  onView: (v: ViewMode) => void
}) {
  const t = useTranslations('myCollectionStats')
  const iconBtn = 'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#f2f2f7] text-gray-900'
  return (
    <div className="mb-3 flex items-center gap-2">
      <label className="flex h-9 flex-1 items-center gap-1.5 rounded-[10px] bg-[#f2f2f7] px-2.5 text-[#6e6e73]">
        <SearchIcon />
        <span className="sr-only">{t('search')}</span>
        <input
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={t('search')}
          className="min-w-0 flex-1 bg-transparent text-base text-gray-900 placeholder:text-[#8e8e93] focus:outline-none"
        />
      </label>
      {/* The icon is the face; the native select on top opens the OS picker. */}
      <label className={iconBtn}>
        <SortIcon />
        <select
          value={sort}
          onChange={(e) => onSort(e.target.value as S)}
          aria-label={t('sortLabel')}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {sortOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => onView(view === 'grid' ? 'list' : 'grid')}
        aria-label={view === 'grid' ? t('viewList') : t('viewGrid')}
        className={iconBtn}
      >
        {view === 'grid' ? <ListIcon /> : <GridIcon />}
      </button>
    </div>
  )
}

export function Chips<K extends string>({
  options,
  value,
  onChange,
  leading,
}: {
  options: { key: K; label: string }[]
  value: K
  onChange: (k: K) => void
  leading?: ReactNode
}) {
  return (
    <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {leading}
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
          className={`h-8 shrink-0 rounded-full px-3.5 text-sm ${
            value === o.key ? 'bg-gray-900 font-semibold text-white' : 'bg-[#f2f2f7] font-medium text-gray-900'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export type ViewItem = {
  key: string
  href: string
  image: string | null
  title: string
  subtitle?: string
  /** Small mark over the photo's top-left corner (secret badge, lock). */
  mark?: ReactNode
  quantity?: number
}

function Quantity({ n }: { n: number }) {
  return (
    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-gray-900 px-1.5 text-xs font-semibold text-white">
      {n}
    </span>
  )
}

export function ItemsView({ items, view }: { items: ViewItem[]; view: ViewMode }) {
  if (view === 'list') {
    return (
      <ul className="divide-y divide-[#e5e5ea] border-y border-[#e5e5ea] -mx-4 sm:mx-0 sm:rounded-2xl sm:border">
        {items.map((it) => (
          <li key={it.key}>
            <Link href={it.href} className="flex items-center gap-3 px-4 py-2 active:bg-gray-50 hover:bg-gray-50">
              <div className="relative h-14 w-[42px] shrink-0 overflow-hidden rounded-lg bg-[#f2f2f4]">
                <BearbrickThumb src={it.image} alt="" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[15px] text-gray-900">
                  <span className="truncate">{it.title}</span>
                  {it.mark}
                </p>
                {it.subtitle && <p className="truncate text-[13px] text-[#6e6e73]">{it.subtitle}</p>}
              </div>
              {it.quantity != null && it.quantity > 1 && <Quantity n={it.quantity} />}
              <ChevronRightIcon className="shrink-0 text-[#c7c7cc]" />
            </Link>
          </li>
        ))}
      </ul>
    )
  }
  return (
    <div className={GRID}>
      {items.map((it) => (
        <Link key={it.key} href={it.href} className="group block">
          <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-[#f2f2f4]">
            <BearbrickThumb src={it.image} alt={it.title} />
            {it.mark && <span className="absolute left-1.5 top-1.5 flex">{it.mark}</span>}
            {it.quantity != null && it.quantity > 1 && (
              <span className="absolute bottom-1.5 right-1.5">
                <Quantity n={it.quantity} />
              </span>
            )}
          </div>
          <p className="mx-0.5 mt-1.5 line-clamp-2 text-[13px] leading-[1.3] text-gray-900 group-hover:underline">
            {it.title}
          </p>
          {it.subtitle && <p className="mx-0.5 truncate text-xs text-[#6e6e73]">{it.subtitle}</p>}
        </Link>
      ))}
    </div>
  )
}

export function ItemsSkeleton({ view }: { view: ViewMode }) {
  if (view === 'list') {
    return (
      <div className="space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-14 w-[42px] rounded-lg" />
            <Skeleton className="h-3.5 w-40 rounded" />
          </div>
        ))}
      </div>
    )
  }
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
