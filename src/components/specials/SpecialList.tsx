'use client'

import { useEffect, useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { SpecialSize } from '@prisma/client'
import { Chips, ItemsSkeleton, ItemsView, Toolbar, type ViewItem, type ViewMode } from '@/components/collection/CollectionView'
import { SPECIAL_SIZES, displayName, sizeLabel, type SpecialEntry } from '@/lib/specials'
import { CameraIcon, LockIcon } from './icons'

type SortKey = 'recent' | 'name' | 'purchased'

export default function SpecialList({
  onAdd,
  onCount,
  view,
  onView,
}: {
  onAdd: () => void
  onCount?: (count: number) => void
  view: ViewMode
  onView: (v: ViewMode) => void
}) {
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
  if (!entries) return <ItemsSkeleton view={view} />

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

  const viewItems: ViewItem[] = visible.map((e) => ({
    key: e.id,
    href: `/my-collection/special/${e.id}`,
    image: e.item.imageUrl,
    title: displayName(e.item.name),
    subtitle:
      view === 'list'
        ? [e.item.sizes.map((s) => sizeLabel(s, e.item.otherSize, t('sizeOther'))).join(' · '), e.item.brandName]
            .filter(Boolean)
            .join(' · ') || undefined
        : undefined,
    quantity: e.quantity,
    mark:
      e.item.isMine && e.item.visibility !== 'PUBLIC' ? (
        <span
          role="img"
          aria-label={e.item.visibility === 'HIDDEN' ? t('hidden') : t('private')}
          className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-white/90 text-gray-900"
        >
          <LockIcon />
        </span>
      ) : undefined,
  }))

  return (
    <div>
      <Toolbar
        query={query}
        onQuery={setQuery}
        sort={sort}
        sortOptions={[
          { value: 'recent', label: t('sortRecent') },
          { value: 'name', label: t('sortName') },
          { value: 'purchased', label: t('sortPurchased') },
        ]}
        onSort={setSort}
        view={view}
        onView={onView}
      />
      <Chips
        value={size}
        onChange={setSize}
        options={(['ALL', ...SPECIAL_SIZES] as const).map((s) => ({
          key: s,
          label: s === 'ALL' ? t('sizeAll') : sizeLabel(s, null, t('sizeOther')),
        }))}
      />
      {visible.length === 0 ? (
        <p className="py-12 text-center text-sm text-[#6e6e73]">{t('noResults')}</p>
      ) : (
        <ItemsView items={viewItems} view={view} />
      )}
    </div>
  )
}
