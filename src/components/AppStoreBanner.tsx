'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { isNative } from '@/lib/native'

const APP_STORE_URL = 'https://apps.apple.com/app/id6812282693'
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=kr.favorite.gom'

// Official store badges (Apple marketing toolbox / Google Play badge page),
// one per site locale. Google's PNGs are trimmed of their built-in padding so
// both badges line up at the same height.
const BADGE_LOCALES = ['ko', 'en', 'ja', 'zh'] as const

const DISMISS_KEY = 'appBannerDismissedAt'
const DISMISS_DAYS = 30

type Platform = 'ios' | 'android' | 'other'

function detectPlatform(): Platform {
  const ua = navigator.userAgent
  if (/android/i.test(ua)) return 'android'
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  return 'other'
}

function recentlyDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY))
    return at > 0 && Date.now() - at < DISMISS_DAYS * 86400_000
  } catch {
    return false
  }
}

/**
 * Bottom bar pointing website visitors at the store apps. Never shown inside
 * the app itself (a WebView of this same site), nor on admin pages, which
 * have their own bottom bar. Decided after mount only, so the app never
 * flashes it during the server-rendered first paint.
 *
 * While visible it publishes its height as --app-banner-h on <html>, so other
 * fixed-bottom UI can sit above it, and reserves that much space at the end
 * of the page so it never covers the footer.
 */
export default function AppStoreBanner() {
  const t = useTranslations('appBanner')
  const locale = useLocale()
  const badgeLocale = (BADGE_LOCALES as readonly string[]).includes(locale) ? locale : 'en'
  const pathname = usePathname()
  const [platform, setPlatform] = useState<Platform | null>(null)
  const [hidden, setHidden] = useState(true)
  const barRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isNative() || recentlyDismissed()) return
    setPlatform(detectPlatform())
    setHidden(false)
  }, [])

  const visible = !hidden && platform !== null && !pathname.startsWith('/admin')

  useEffect(() => {
    const root = document.documentElement
    const bar = barRef.current
    if (!visible || !bar) {
      root.style.removeProperty('--app-banner-h')
      return
    }
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--app-banner-h', `${bar.offsetHeight}px`)
    })
    observer.observe(bar)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--app-banner-h')
    }
  }, [visible])

  if (!visible) return null

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      // Private mode etc. - it just comes back next visit.
    }
    setHidden(true)
  }

  return (
    <>
      <div aria-hidden style={{ height: 'var(--app-banner-h, 0px)' }} />
      <div
        ref={barRef}
        role="region"
        aria-label={t('title')}
        className="fixed bottom-0 inset-x-0 z-40 border-t border-gray-200 bg-white/95 backdrop-blur shadow-[0_-4px_12px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-5xl mx-auto px-4 py-2.5 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/app-icon-120.png" alt="" className="w-10 h-10 rounded-xl ring-1 ring-black/5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-gray-900 truncate">{t('title')}</p>
            <p className={`text-xs leading-snug text-gray-500 line-clamp-2 ${locale === 'ko' ? 'break-keep' : ''}`}>{t('subtitle')}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {platform !== 'android' && (
              <StoreBadge href={APP_STORE_URL} src={`/badges/app-store-${badgeLocale}.svg`} label="App Store" />
            )}
            {platform !== 'ios' && (
              <StoreBadge href={PLAY_STORE_URL} src={`/badges/google-play-${badgeLocale}.png`} label="Google Play" />
            )}
            <button
              onClick={dismiss}
              aria-label={t('close')}
              className="w-8 h-8 -mr-1 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

function StoreBadge({ href, src, label }: { href: string; src: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="shrink-0 hover:opacity-80 transition-opacity">
      {/* Apple asks for its badge to be at least 40px tall on screen. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={label} className="h-10 w-auto" />
    </a>
  )
}
