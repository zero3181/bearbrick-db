'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { isNative } from '@/lib/native'

const APP_STORE_URL = 'https://apps.apple.com/app/id6812282693'
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=kr.favorite.gom'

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
            <p className="text-xs leading-snug text-gray-500 line-clamp-2 break-keep">{t('subtitle')}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {platform !== 'android' && (
              <StoreButton href={APP_STORE_URL} label="App Store">
                <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
              </StoreButton>
            )}
            {platform !== 'ios' && (
              <StoreButton href={PLAY_STORE_URL} label="Google Play">
                <path d="M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594zM1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087L1.337.924zm12.207 10.065l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179l11.04 10.973zm0 2.067l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54-3.23-3.21z" />
              </StoreButton>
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

function StoreButton({ href, label, children }: { href: string; label: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-gray-900 text-white text-xs font-semibold whitespace-nowrap hover:bg-gray-700 transition-colors"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        {children}
      </svg>
      {label}
    </a>
  )
}
