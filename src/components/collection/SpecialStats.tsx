'use client'

import { useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import Skeleton from '@/components/Skeleton'
import { SPECIAL_SIZES, sizeLabel, type SpecialEntry } from '@/lib/specials'

// The collab & limited part of the Progress tab. There is no "total" to
// collect against here, so it shows what you have: pieces, kinds, sizes and
// what you paid.
export default function SpecialStats({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations('myCollectionStats')
  const ts = useTranslations('specials')
  const locale = useLocale()
  const [entries, setEntries] = useState<SpecialEntry[] | null>(null)

  useEffect(() => {
    fetch('/api/specials')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { entries: SpecialEntry[] }) => setEntries(d.entries))
      .catch(() => setEntries([]))
  }, [])

  if (!entries) return <Skeleton className="h-48 rounded-2xl" />

  const pieces = entries.reduce((n, e) => n + e.quantity, 0)
  const priced = entries.filter((e) => e.purchasePrice != null)
  const spent = priced.reduce((n, e) => n + (e.purchasePrice ?? 0), 0)
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'KRW', maximumFractionDigits: 0 })
  const bySize = SPECIAL_SIZES.map((s) => ({
    size: s,
    count: entries.filter((e) => e.item.sizes.includes(s)).reduce((n, e) => n + e.quantity, 0),
  })).filter((r) => r.count > 0)
  const max = Math.max(1, ...bySize.map((r) => r.count))

  return (
    <section className="rounded-2xl bg-gray-50 p-6">
      <button type="button" onClick={onOpen} className="mb-3 flex w-full items-center justify-between text-left">
        <h2 className="text-sm font-semibold text-gray-500">{t('specialTitle')}</h2>
        <span className="text-sm text-[#0a66d6]">{t('seeAll')}</span>
      </button>
      {entries.length === 0 ? (
        <p className="text-sm text-gray-400">{ts('emptyTitle')}</p>
      ) : (
        <>
          <div className="mb-4 flex items-end gap-3">
            <span className="text-5xl font-bold tabular-nums text-gray-900">{pieces}</span>
            <span className="mb-1.5 text-sm text-gray-500">{t('specialKinds', { count: entries.length })}</span>
          </div>
          <ul className="space-y-2">
            {bySize.map((r) => (
              <li key={r.size} className="flex items-center gap-3 text-sm">
                <span className="w-12 shrink-0 text-gray-700">{sizeLabel(r.size, null, ts('sizeOther'))}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200">
                  <div className="h-full rounded-full bg-gray-900" style={{ width: `${(r.count / max) * 100}%` }} />
                </div>
                <span className="w-8 shrink-0 text-right tabular-nums text-gray-500">{r.count}</span>
              </li>
            ))}
          </ul>
          {priced.length > 0 && (
            <p className="mt-4 flex justify-between border-t border-gray-200 pt-3 text-sm">
              <span className="text-gray-500">{t('specialSpent')}</span>
              <span className="font-semibold tabular-nums text-gray-900">{money.format(spent)}</span>
            </p>
          )}
        </>
      )}
    </section>
  )
}
