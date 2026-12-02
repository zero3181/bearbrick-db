'use client'

import { useState, useEffect, useRef, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { signInWithGoogle } from '@/lib/nativeAuth'
import { saveBrowseList } from '@/lib/browseList'
import { tapFeedback } from '@/lib/native'
import { useTranslations } from 'next-intl'
import TopMenu from '@/components/TopMenu'
import BearbrickThumb from '@/components/BearbrickThumb'
import Skeleton from '@/components/Skeleton'
import { sortBearbricks, collapseBasicGroup, sortCategoriesOfficial, SECRET_BASIC_ORDERS, SECRET_BASIC_REPRESENTATIVE_NAMES } from '@/lib/sortBearbricks'
import { isSuperSecretRarity } from '@/lib/rarity'

interface Bearbrick {
  id: string
  name: string
  series: {
    id: string
    name: string
    number: number
  } | null
  category: {
    id: string
    name: string
  } | null
  size: number
  isSecret: boolean
  rarityPercentage: number | null
  images: {
    url: string
    isPrimary: boolean
  }[]
}

interface Series {
  id: string
  name: string
  _count?: {
    bearbricks: number
  }
}

interface Category {
  id: string
  name: string
}

const SERIES_STORAGE_KEY = 'gombrick:selectedSeries'
const CATEGORY_FILTER_STORAGE_KEY = 'gombrick:categoryFilter'
const COLLECTION_CACHE_KEY = 'gombrick:collectionIds'

type InitialData = {
  series: Series[]
  categories: Category[]
  bearbricks: Bearbrick[]
  /** The series `bearbricks` belongs to - what a cold launch lands on. */
  seriesName: string
}

export default function HomeClient({ initial }: { initial: InitialData }) {
  return (
    <Suspense fallback={null}>
      <HomePageInner initial={initial} />
    </Suspense>
  )
}

function HomePageInner({ initial }: { initial: InitialData }) {
  const t = useTranslations('home')
  const tc = useTranslations('common')
  const searchParams = useSearchParams()
  const { data: session, status: sessionStatus } = useSession()
  const isAdmin = session?.user?.role === 'ADMIN' || session?.user?.role === 'OWNER'
  const [bearbricks, setBearbricks] = useState<Bearbrick[]>(initial.bearbricks)
  const [allSeries, setAllSeries] = useState<Series[]>(initial.series)
  const [categoryList, setCategoryList] = useState<Category[]>(sortCategoriesOfficial(initial.categories))
  const [selectedSeries, setSelectedSeries] = useState<string>(initial.seriesName)
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [collectionIds, setCollectionIds] = useState<Set<string>>(new Set())
  const pendingToggleIdsRef = useRef<Set<string>>(new Set())
  const [collectionLoaded, setCollectionLoaded] = useState(false)
  const [myCollectionOnly, setMyCollectionOnly] = useState(false)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [seriesMenuOpen, setSeriesMenuOpen] = useState(false)
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false)
  const [showScrollTop, setShowScrollTop] = useState(false)
  const seriesMenuRef = useRef<HTMLDivElement>(null)
  const categoryMenuRef = useRef<HTMLDivElement>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchPool, setSearchPool] = useState<Bearbrick[]>([])
  const [searchPoolLoaded, setSearchPoolLoaded] = useState(false)
  const searchMenuRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Links from other pages (e.g. My Collection's per-series/per-category
    // badges) can drive the initial series/category/filter state via the
    // URL - they take priority over whatever was last saved locally.
    const seriesParam = searchParams.get('series')
    const categoryParam = searchParams.get('category')
    const myParam = searchParams.get('my')

    // The server already rendered the default series along with the series
    // and category lists, so this only has to decide whether to move off it.
    const isKnown = (name: string) => name === 'all' || initial.series.some((s: Series) => s.name === name)
    if (seriesParam && isKnown(seriesParam)) {
      setSelectedSeries(seriesParam)
    } else {
      const saved = sessionStorage.getItem(SERIES_STORAGE_KEY)
      if (saved && isKnown(saved)) setSelectedSeries(saved)
    }

    if (categoryParam) {
      setSelectedCategory(categoryParam)
    } else {
      const savedCategory = sessionStorage.getItem(CATEGORY_FILTER_STORAGE_KEY)
      if (savedCategory) setSelectedCategory(savedCategory)
    }

    if (myParam === '1') setMyCollectionOnly(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cleared the first time it matches, so switching away and back still
  // refetches - it only suppresses the duplicate load of the first paint.
  const serverRendered = useRef<string | null>(initial.seriesName)
  useEffect(() => {
    if (!selectedSeries) return
    sessionStorage.setItem(SERIES_STORAGE_KEY, selectedSeries)
    if (serverRendered.current === selectedSeries) {
      serverRendered.current = null
      return
    }
    if (selectedSeries === 'all') {
      fetchBearbricks()
    } else {
      fetchBearbricks(selectedSeries)
    }
  }, [selectedSeries])

  useEffect(() => {
    sessionStorage.setItem(CATEGORY_FILTER_STORAGE_KEY, selectedCategory)
  }, [selectedCategory])

  useEffect(() => {
    if (sessionStatus === 'authenticated') {
      fetchCollection()
    } else if (sessionStatus === 'unauthenticated') {
      setCollectionIds(new Set())
      setMyCollectionOnly(false)
      setCollectionLoaded(true)
    }
  }, [sessionStatus])

  useEffect(() => {
    let ticking = false
    const handleScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        setShowScrollTop(window.scrollY > 800)
        ticking = false
      })
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node
      const inBigSeriesMenu = seriesMenuRef.current?.contains(target)
      if (!inBigSeriesMenu) {
        setSeriesMenuOpen(false)
      }
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(e.target as Node)) {
        setCategoryMenuOpen(false)
      }
      if (searchMenuRef.current && !searchMenuRef.current.contains(e.target as Node)) {
        setSearchOpen(false)
      }
    }
    if (seriesMenuOpen || categoryMenuOpen || searchOpen) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [seriesMenuOpen, categoryMenuOpen, searchOpen])

  const fetchSeries = async () => {
    try {
      const res = await fetch('/api/series')
      const data = await res.json()
      const seriesArray = Array.isArray(data) ? data : []
      setAllSeries(seriesArray)
      return seriesArray
    } catch (error) {
      console.error('Failed to fetch series:', error)
      setAllSeries([])
      return []
    }
  }

  const fetchCategories = async () => {
    try {
      const res = await fetch('/api/categories')
      const data = await res.json()
      setCategoryList(sortCategoriesOfficial(Array.isArray(data) ? data : []))
    } catch (error) {
      console.error('Failed to fetch categories:', error)
      setCategoryList([])
    }
  }

  const fetchBearbricks = async (series?: string) => {
    // Show cached data from this session instantly (if any) instead of a
    // loading spinner, then quietly refetch in the background to refresh it.
    const cacheKey = `gombrick:bearbricks:${series || 'all'}`
    const cached = sessionStorage.getItem(cacheKey)
    if (cached) {
      try {
        setBearbricks(JSON.parse(cached))
        setLoading(false)
      } catch {
        // ignore malformed cache entry
      }
    } else {
      setLoading(true)
    }

    try {
      const url = series && series !== 'all' ? `/api/bearbricks?series=${encodeURIComponent(series)}` : '/api/bearbricks'
      const res = await fetch(url)
      const data = await res.json()
      const bearbricksArray = Array.isArray(data) ? data : []
      setBearbricks(bearbricksArray)
      sessionStorage.setItem(cacheKey, JSON.stringify(bearbricksArray))
    } catch (error) {
      console.error('Failed to fetch bearbricks:', error)
      if (!cached) setBearbricks([])
    } finally {
      setLoading(false)
    }
  }

  const ensureSearchPool = async () => {
    if (searchPoolLoaded) return
    // Reuses the same cache key the "All series" view warms, so search is
    // instant for anyone who's already browsed with that filter active.
    const cached = sessionStorage.getItem('gombrick:bearbricks:all')
    if (cached) {
      try {
        setSearchPool(JSON.parse(cached))
        setSearchPoolLoaded(true)
      } catch {
        // ignore malformed cache entry
      }
    }
    try {
      const res = await fetch('/api/bearbricks')
      const data = await res.json()
      const bearbricksArray = Array.isArray(data) ? data : []
      setSearchPool(bearbricksArray)
      sessionStorage.setItem('gombrick:bearbricks:all', JSON.stringify(bearbricksArray))
    } catch (error) {
      console.error('Failed to fetch bearbricks for search:', error)
    } finally {
      setSearchPoolLoaded(true)
    }
  }

  const openSearch = () => {
    setSearchOpen(true)
    ensureSearchPool()
    setTimeout(() => searchInputRef.current?.focus(), 0)
  }

  const searchResults = (() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return searchPool
      .filter((b) => b.name.toLowerCase().includes(q) || b.series?.name.toLowerCase().includes(q))
      .slice(0, 8)
  })()

  const fetchCollection = async () => {
    // Show cached membership instantly (if any) so the bookmark doesn't
    // flash "not saved" while the real fetch is in flight; still fetch
    // fresh data underneath and reconcile once it lands.
    const cached = sessionStorage.getItem(COLLECTION_CACHE_KEY)
    if (cached) {
      try {
        setCollectionIds(new Set(JSON.parse(cached)))
        setCollectionLoaded(true)
      } catch {
        // ignore malformed cache entry
      }
    }

    try {
      const res = await fetch('/api/collection')
      if (!res.ok) return
      const ids = await res.json()
      const idsArray = Array.isArray(ids) ? ids : []
      setCollectionIds(new Set(idsArray))
      sessionStorage.setItem(COLLECTION_CACHE_KEY, JSON.stringify(idsArray))
    } catch (error) {
      console.error('Failed to fetch collection:', error)
    } finally {
      setCollectionLoaded(true)
    }
  }

  const showToast = (message: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast(message)
    toastTimerRef.current = setTimeout(() => setToast(null), 2000)
  }

  const handleToggleCollection = async (e: React.MouseEvent, bearbrickId: string) => {
    e.preventDefault()
    e.stopPropagation()

    if (!session) {
      signInWithGoogle()
      return
    }

    // A request for this item is already in flight - ignore rapid re-clicks
    // on the same item instead of firing an overlapping toggle.
    if (pendingToggleIdsRef.current.has(bearbrickId)) return
    pendingToggleIdsRef.current.add(bearbrickId)

    // Optimistic update, reverted if the request fails
    const wasInCollection = collectionIds.has(bearbrickId)
    setCollectionIds((prev) => {
      const next = new Set(prev)
      wasInCollection ? next.delete(bearbrickId) : next.add(bearbrickId)
      return next
    })
    showToast(wasInCollection ? t('toastRemoved') : t('toastAdded'))
    // Fires with the optimistic update, not the response - the tap should
    // feel answered straight away.
    tapFeedback()

    try {
      const res = await fetch('/api/collection/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bearbrickId }),
      })
      if (!res.ok) throw new Error('Toggle failed')
    } catch (error) {
      console.error('Failed to toggle collection item:', error)
      setCollectionIds((prev) => {
        const next = new Set(prev)
        wasInCollection ? next.add(bearbrickId) : next.delete(bearbrickId)
        return next
      })
      showToast(t('toastUpdateFailed'))
    } finally {
      pendingToggleIdsRef.current.delete(bearbrickId)
    }
  }

  const handleSeriesChange = (series: string) => {
    setSelectedSeries(series)
    setSeriesMenuOpen(false)
  }

  const handleCategoryChange = (category: string) => {
    setSelectedCategory(category)
    setCategoryMenuOpen(false)
  }

  const getPrimaryImage = (bearbrick: Bearbrick) => {
    const primary = bearbrick.images.find(img => img.isPrimary)
    return primary?.url || bearbrick.images[0]?.url || null
  }

  const baseSortedBearbricks = collapseBasicGroup(sortBearbricks(bearbricks))
  // allSeries is already ordered newest-first (API returns number: 'desc'),
  // so grouping "All" by that index keeps series clustered together with
  // the latest series at the top, while a stable sort preserves each
  // series's own category/secret ordering within its group.
  const seriesRank = new Map(allSeries.map((s, i) => [s.id, i]))
  const sortedBearbricks =
    selectedSeries === 'all'
      ? [...baseSortedBearbricks].sort(
          (a, b) =>
            (a.series ? seriesRank.get(a.series.id) ?? allSeries.length : allSeries.length) -
            (b.series ? seriesRank.get(b.series.id) ?? allSeries.length : allSeries.length)
        )
      : baseSortedBearbricks

  // Basic is collapsed to one representative card per series+secret-status
  // (see collapseBasicGroup - a series' secret Basic sub-set, like Series 5's
  // GOODENOUGH, is its own group), so its collection state can't be a simple
  // saved/unsaved toggle - instead show how many pieces in that group are
  // saved. Built from the raw (pre-collapse) bearbricks list.
  const basicIdsByGroupKey = new Map<string, string[]>()
  // Toggling collection membership from the home grid can't know which piece
  // the user actually owns, so it always targets a stand-in (the group's
  // first letter) - the detail page lets them correct it to the real piece.
  const basicStandInIdByGroupKey = new Map<string, string>()
  for (const b of bearbricks) {
    if (b.category?.name === 'Basic' && !SECRET_BASIC_REPRESENTATIVE_NAMES.includes(b.name)) {
      const key = `${b.series?.id ?? 'none'}:${b.isSecret}`
      if (!basicIdsByGroupKey.has(key)) basicIdsByGroupKey.set(key, [])
      basicIdsByGroupKey.get(key)!.push(b.id)
      const standInName = b.isSecret ? SECRET_BASIC_ORDERS[b.series?.name ?? '']?.[0] : 'B'
      if (b.name === standInName) basicStandInIdByGroupKey.set(key, b.id)
    }
  }

  // A Basic-group card on screen is one collapsed representative (always the
  // "B" letter, or the secret set's representative record) - checking
  // collectionIds against just that one id misses ownership of every other
  // letter in the set. Check the whole group instead, the same way the
  // on-card owned-count badge already does.
  const isBearbrickOwned = (b: Bearbrick) => {
    if (b.category?.name === 'Basic') {
      const groupKey = `${b.series?.id ?? 'none'}:${b.isSecret}`
      const ids = basicIdsByGroupKey.get(groupKey) ?? []
      return ids.some((id) => collectionIds.has(id))
    }
    return collectionIds.has(b.id)
  }

  const filteredBearbricks = sortedBearbricks
    .filter((b) => {
      if (selectedCategory === 'all') return true
      // "Secret" filters by the isSecret flag across every category, not
      // just the category-less "Secret" bucket, so Hero/Artist/etc secrets
      // show up here too.
      if (selectedCategory === 'Secret') return b.isSecret
      return b.category?.name === selectedCategory
    })
    .filter((b) => !myCollectionOnly || isBearbrickOwned(b))

  // Hand the on-screen order to the detail pages so they can page through
  // it. Keyed off the joined ids because filteredBearbricks is rebuilt on
  // every render and would otherwise write on every one of them.
  const browseIds = filteredBearbricks.map((b) => b.id).join(',')
  useEffect(() => {
    saveBrowseList(browseIds ? browseIds.split(',') : [])
  }, [browseIds])

  return (
    <div className="min-h-screen bg-white">
      {/* Header - sticky; content is fixed, it never changes or resizes on scroll */}
      <header className="sticky top-0 z-30 bg-white border-b border-gray-100 pt-[env(safe-area-inset-top)]">
        <div className="max-w-7xl mx-auto px-4 pt-4 pb-4">
          {/* Row 1: logo + icons - always a single line, never wraps */}
          <div className="flex items-center flex-nowrap gap-3">
            <img
              src="/logo-gombrick.png"
              alt="GomBrick"
              className="w-auto shrink-0 h-9 md:h-[42px]"
            />

            <div className="ml-auto flex items-center gap-0 shrink-0">
              <button
                onClick={() => {
                  if (!session) {
                    signInWithGoogle()
                    return
                  }
                  setMyCollectionOnly((v) => !v)
                }}
                aria-label={t('myCollection')}
                className={`p-2.5 rounded-full transition-colors ${
                  myCollectionOnly ? 'bg-blue-50 text-blue-600' : 'text-gray-500 hover:bg-gray-100'
                }`}
              >
                <svg width="20" height="20" viewBox="0 0 20 20" fill={myCollectionOnly ? 'currentColor' : 'none'}>
                  <path d="M5 3h10a1 1 0 0 1 1 1v13l-6-3.5L4 17V4a1 1 0 0 1 1-1z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                </svg>
              </button>
              <div className="relative" ref={searchMenuRef}>
                <button
                  onClick={() => (searchOpen ? setSearchOpen(false) : openSearch())}
                  aria-label={t('search')}
                  className="p-2.5 rounded-full hover:bg-gray-100 active:bg-gray-200 transition-colors text-gray-500"
                >
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                    <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M13.5 13.5L17.5 17.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>
                {searchOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white border border-gray-100 rounded-xl shadow-lg z-20 p-2">
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('searchPlaceholder')}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-400"
                    />
                    {searchQuery.trim() && (
                      <div className="mt-2 max-h-96 overflow-y-auto divide-y divide-gray-50">
                        {!searchPoolLoaded ? (
                          <p className="text-sm text-gray-400 text-center py-4">{tc('loading')}</p>
                        ) : searchResults.length === 0 ? (
                          <p className="text-sm text-gray-400 text-center py-4">{t('noMatches')}</p>
                        ) : (
                          searchResults.map((item) => {
                            const img = item.images.find((i) => i.isPrimary)?.url || item.images[0]?.url || null
                            const displayName = item.category?.name === 'Basic' && !item.isSecret ? 'BE@RBRICK' : item.name
                            return (
                              <Link
                                key={item.id}
                                href={`/bearbricks/${item.id}`}
                                onClick={() => { setSearchOpen(false); setSearchQuery('') }}
                                className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-lg"
                              >
                                <div className="w-10 h-10 rounded overflow-hidden bg-gray-50 shrink-0">
                                  <BearbrickThumb src={img} alt="" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm text-gray-900 truncate">{displayName}</p>
                                  {item.series && <p className="text-xs text-gray-400 truncate">{item.series.name}</p>}
                                </div>
                              </Link>
                            )
                          })
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <TopMenu />
            </div>
          </div>
        </div>
      </header>

      {/* Series + category selectors - scroll away with the content, not part of the fixed header */}
      <div className="max-w-7xl mx-auto px-4">
          <div className="mt-3 mb-3 relative inline-block" ref={seriesMenuRef}>
              <button
                onClick={() => setSeriesMenuOpen((v) => !v)}
                className="flex items-center gap-2 text-xl sm:text-3xl md:text-4xl text-gray-900 hover:text-gray-500 transition-colors"
              >
                <span className="font-agency-wide inline-block">
                  {selectedSeries === 'all' ? tc('all') : selectedSeries}
                </span>
                <svg viewBox="0 0 20 20" fill="none" className="mt-1 text-gray-400 w-4 h-4 sm:w-[22px] sm:h-[22px]">
                  <path d="M5 8l5 5 5-5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>

              {seriesMenuOpen && (
                <div className="absolute left-0 mt-2 w-72 max-h-96 overflow-y-auto bg-white rounded-xl shadow-lg border border-gray-100 py-1 z-40">
                  <button
                    onClick={() => handleSeriesChange('all')}
                    className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${selectedSeries === 'all' ? 'font-semibold text-gray-900' : 'text-gray-700'}`}
                  >
                    All
                  </button>
                  {allSeries.map((series) => (
                    <button
                      key={series.id}
                      onClick={() => handleSeriesChange(series.name)}
                      className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${selectedSeries === series.name ? 'font-semibold text-gray-900' : 'text-gray-700'}`}
                    >
                      {series.name}
                      {series._count && <span className="text-gray-400"> ({series._count.bearbricks})</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mb-8 relative inline-block" ref={categoryMenuRef}>
              <button
                onClick={() => setCategoryMenuOpen((v) => !v)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm text-gray-700 hover:bg-gray-50 transition-colors"
              >
                {selectedCategory === 'all' ? tc('allCategories') : selectedCategory}
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" className="text-gray-400">
                  <path d="M5 8l5 5 5-5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>

              {categoryMenuOpen && (
                <div className="absolute left-0 mt-2 w-56 max-h-96 overflow-y-auto bg-white rounded-xl shadow-lg border border-gray-100 py-1 z-40">
                  <button
                    onClick={() => handleCategoryChange('all')}
                    className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${selectedCategory === 'all' ? 'font-semibold text-gray-900' : 'text-gray-700'}`}
                  >
                    {tc('all')}
                  </button>
                  {categoryList.map((category) => (
                    <button
                      key={category.id}
                      onClick={() => handleCategoryChange(category.name)}
                      className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${selectedCategory === category.name ? 'font-semibold text-gray-900' : 'text-gray-700'}`}
                    >
                      {category.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 pt-1 pb-8">
        {loading ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-4 md:gap-6">
            {Array.from({ length: 15 }).map((_, i) => (
              <div key={i}>
                <Skeleton className="aspect-[3/4] rounded-2xl" />
                <div className="pt-2 px-1 space-y-1.5">
                  <Skeleton className="h-3 rounded w-4/5" />
                  <Skeleton className="h-3 rounded w-2/5" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredBearbricks.length === 0 ? (
          <div className="text-center py-24">
            <p className="text-gray-400">{t('noBearbricksYet')}</p>
            {isAdmin && (
              <Link
                href="/admin/manage"
                className="mt-4 inline-block px-4 py-2 bg-gray-900 text-white rounded-full hover:bg-gray-700"
              >
                {t('addABearbrick')}
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-4 md:gap-6">
            {filteredBearbricks.map((bearbrick) => (
              <Link
                key={bearbrick.id}
                href={`/bearbricks/${bearbrick.id}`}
                className="group"
              >
                <div className="relative aspect-[3/4] bg-gray-50 rounded-2xl overflow-hidden">
                  {bearbrick.isSecret && (
                    <span
                      className={`absolute top-2 left-2 px-2 py-1 text-[10px] md:text-xs font-semibold rounded-full z-10 ${
                        isSuperSecretRarity(bearbrick.rarityPercentage) ? 'bg-yellow-400 text-gray-900' : 'bg-blue-600 text-white'
                      }`}
                    >
                      {tc('secret')}
                    </span>
                  )}
                  <BearbrickThumb
                    src={getPrimaryImage(bearbrick)}
                    alt={bearbrick.name}
                    className="transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gray-900/[0.04] pointer-events-none" />
                  {collectionLoaded && (
                    bearbrick.category?.name === 'Basic' ? (
                      (() => {
                        const groupKey = `${bearbrick.series?.id ?? 'none'}:${bearbrick.isSecret}`
                        const ids = basicIdsByGroupKey.get(groupKey) ?? []
                        const owned = ids.filter((id) => collectionIds.has(id)).length
                        const bId = basicStandInIdByGroupKey.get(groupKey) ?? ids[0]
                        return (
                          <button
                            onClick={(e) => bId && handleToggleCollection(e, bId)}
                            aria-label={owned > 0 ? t('removeFromCollection') : t('addToCollection')}
                            className="absolute top-0 right-0 z-10 pt-0 pr-2 pb-3 pl-3 transition-transform hover:scale-105"
                          >
                            <svg width="22" height="32" viewBox="0 0 20 30" fill={owned > 0 ? '#2563eb' : 'white'} className="drop-shadow-md">
                              <path
                                d="M0 0h20v22l-10 8-10-8z"
                                stroke={owned > 0 ? '#2563eb' : '#9ca3af'}
                                strokeWidth="1.5"
                                strokeLinejoin="round"
                              />
                            </svg>
                            {owned > 0 && (
                              <span className="absolute top-0 right-2 w-[22px] h-6 flex items-center justify-center text-white text-xs font-bold">
                                {owned}
                              </span>
                            )}
                          </button>
                        )
                      })()
                    ) : (
                      <button
                        onClick={(e) => handleToggleCollection(e, bearbrick.id)}
                        aria-label={collectionIds.has(bearbrick.id) ? t('removeFromCollection') : t('addToCollection')}
                        className="absolute top-0 right-0 z-10 pt-0 pr-2 pb-3 pl-3 transition-transform hover:scale-105"
                      >
                        <svg width="22" height="32" viewBox="0 0 20 30" fill={collectionIds.has(bearbrick.id) ? '#2563eb' : 'white'} className="drop-shadow-md">
                          <path
                            d="M0 0h20v22l-10 8-10-8z"
                            stroke={collectionIds.has(bearbrick.id) ? '#2563eb' : '#9ca3af'}
                            strokeWidth="1.5"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    )
                  )}
                </div>
                <div className="pt-2 px-1">
                  <h3 className="font-medium text-xs md:text-sm line-clamp-2 text-gray-900">
                    {bearbrick.category && <span className="text-gray-400">[{bearbrick.category.name}] </span>}
                    {bearbrick.category?.name === 'Basic' && !bearbrick.isSecret ? 'BE@RBRICK' : bearbrick.name}
                  </h3>
                  {selectedSeries === 'all' && bearbrick.series && (
                    <p className="text-xs text-gray-400 mt-0.5">{bearbrick.series.name}</p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      {toast && (
        <div className="fixed bottom-[calc(1.5rem+var(--app-banner-h,0px))] left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-gray-900 text-white text-sm rounded-full shadow-lg">
          {toast}
        </div>
      )}

      {showScrollTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label={t('scrollToTop')}
          className="fixed bottom-[calc(1.5rem+var(--app-banner-h,0px))] right-6 z-50 w-11 h-11 flex items-center justify-center bg-gray-900 text-white rounded-full shadow-lg hover:bg-gray-700 transition-colors"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 15l-6-6-6 6" />
          </svg>
        </button>
      )}
    </div>
  )
}
