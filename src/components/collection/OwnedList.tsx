'use client'

import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { isSuperSecretRarity } from '@/lib/rarity'
import { CloseIcon } from '@/components/specials/icons'
import { Chips, ItemsView, Toolbar, type ViewItem, type ViewMode } from './CollectionView'

export interface OwnedItem {
  id: string
  name: string
  isSecret: boolean
  rarityPercentage: number | null
  seriesName: string | null
  seriesNumber: number | null
  categoryName: string | null
  image: string | null
  addedAt: string | null
}

export type Pinned = { kind: 'series' | 'category'; name: string }

type SortKey = 'series' | 'recent' | 'name'
const SECRET = '__secret'

export default function OwnedList({
  items,
  view,
  onView,
  pinned,
  onClearPinned,
}: {
  items: OwnedItem[]
  view: ViewMode
  onView: (v: ViewMode) => void
  /** Narrowed to one series or category, from the Progress tab. */
  pinned: Pinned | null
  onClearPinned: () => void
}) {
  const t = useTranslations('myCollectionStats')
  const tc = useTranslations('common')
  const locale = useLocale()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('series')
  const [chip, setChip] = useState<string>('ALL')

  // Categories the user actually owns something in, in the API's order.
  const categories = useMemo(() => {
    const seen = new Set<string>()
    for (const it of items) if (it.categoryName) seen.add(it.categoryName)
    return [...seen]
  }, [items])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = items.filter(
      (it) =>
        (!pinned || (pinned.kind === 'series' ? it.seriesName : it.categoryName) === pinned.name) &&
        (chip === 'ALL' || (chip === SECRET ? it.isSecret : it.categoryName === chip)) &&
        (!q || [it.name, it.seriesName, it.categoryName].some((v) => v?.toLowerCase().includes(q)))
    )
    // The API already returns series order (newest series first).
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, locale))
    if (sort === 'recent') list.sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''))
    return list
  }, [items, query, chip, pinned, sort, locale])

  if (items.length === 0) {
    return <p className="py-16 text-center text-sm text-[#6e6e73]">{t('ownedListEmpty')}</p>
  }

  const viewItems: ViewItem[] = visible.map((it) => ({
    key: it.id,
    href: `/bearbricks/${it.id}`,
    image: it.image,
    title: it.name,
    subtitle: [it.seriesName, view === 'list' ? it.categoryName : null].filter(Boolean).join(' · ') || undefined,
    mark: it.isSecret ? (
      <span
        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
          isSuperSecretRarity(it.rarityPercentage) ? 'bg-yellow-400 text-gray-900' : 'bg-blue-600 text-white'
        }`}
      >
        {tc('secret')}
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
          { value: 'series', label: t('sortSeries') },
          { value: 'recent', label: t('sortRecent') },
          { value: 'name', label: t('sortName') },
        ]}
        onSort={setSort}
        view={view}
        onView={onView}
      />
      <Chips
        value={chip}
        onChange={setChip}
        options={[
          { key: 'ALL', label: t('chipAll') },
          ...(items.some((it) => it.isSecret) ? [{ key: SECRET, label: tc('secret') }] : []),
          ...categories.filter((c) => c !== 'Secret').map((c) => ({ key: c, label: c })),
        ]}
        leading={
          pinned && (
            <button
              type="button"
              onClick={onClearPinned}
              aria-label={t('clearFilter', { name: pinned.name })}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#0a66d6] pl-3.5 pr-3 text-sm font-semibold text-white"
            >
              {pinned.name}
              <CloseIcon size={12} />
            </button>
          )
        }
      />
      {visible.length === 0 ? (
        <p className="py-12 text-center text-sm text-[#6e6e73]">{t('noResults')}</p>
      ) : (
        <ItemsView items={viewItems} view={view} />
      )}
    </div>
  )
}
