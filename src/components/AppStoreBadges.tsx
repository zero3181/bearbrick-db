'use client'

import { useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { isNative } from '@/lib/native'

const APP_STORE_URL = 'https://apps.apple.com/app/id6812282693'
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=kr.favorite.gom'

// Official store badges (Apple marketing toolbox / Google Play badge page),
// one per site locale. Google's PNGs are trimmed of their built-in padding so
// both badges line up at the same height.
const BADGE_LOCALES = ['ko', 'en', 'ja', 'zh'] as const

/**
 * App Store / Google Play badges for the site footer. Never shown inside the
 * app itself (a WebView of this same site) - decided after mount, so the app
 * can't flash them during the server-rendered first paint.
 */
export default function AppStoreBadges() {
  const locale = useLocale()
  const [show, setShow] = useState(false)

  useEffect(() => {
    setShow(!isNative())
  }, [])

  if (!show) return null

  const badgeLocale = (BADGE_LOCALES as readonly string[]).includes(locale) ? locale : 'en'

  return (
    <div className="flex flex-wrap items-center justify-center gap-3 mb-4">
      <StoreBadge href={APP_STORE_URL} src={`/badges/app-store-${badgeLocale}.svg`} label="App Store" />
      <StoreBadge href={PLAY_STORE_URL} src={`/badges/google-play-${badgeLocale}.png`} label="Google Play" />
    </div>
  )
}

function StoreBadge({ href, src, label }: { href: string; src: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity">
      {/* Apple asks for its badge to be at least 40px tall on screen. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={label} className="h-10 w-auto" />
    </a>
  )
}
