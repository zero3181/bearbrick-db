import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/serverAuth'
import { safeFetch } from '@/lib/safeFetch'

function decodeEntities(s: string) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

// <meta property="og:title" content="..."> in either attribute order.
function metaContent(html: string, names: string[]) {
  for (const name of names) {
    const esc = name.replace(/[.:]/g, '\\$&')
    const a = new RegExp(`<meta[^>]+(?:property|name)=["']${esc}["'][^>]*content=["']([^"']*)["']`, 'i').exec(html)
    const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${esc}["']`, 'i').exec(html)
    const v = (a ?? b)?.[1]
    if (v && v.trim()) return decodeEntities(v.trim())
  }
  return null
}

// Reads a pasted product/article page's title and main image. Sites that
// need a login or block bots (Instagram, X) just fail, and the client falls
// back to typing the name.
export async function POST(request: NextRequest) {
  const session = await requireUser(request)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { url } = (await request.json().catch(() => ({}))) as { url?: string }
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) {
    return NextResponse.json({ error: 'invalid_url' }, { status: 400 })
  }

  try {
    const page = await safeFetch(url.trim(), { maxBytes: 2 * 1024 * 1024, accept: 'text/html,application/xhtml+xml' })
    if (!page.contentType.includes('html')) throw new Error('not html')
    const html = page.body.toString('utf8')
    const titleTag = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]
    const title =
      metaContent(html, ['og:title', 'twitter:title']) ?? (titleTag ? decodeEntities(titleTag.trim()) : null)
    const rawImage = metaContent(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src'])
    let image: string | null = null
    if (rawImage) {
      try {
        const abs = new URL(rawImage, page.finalUrl)
        if (abs.protocol === 'https:' || abs.protocol === 'http:') image = abs.toString()
      } catch {}
    }
    if (!title && !image) throw new Error('nothing found')
    return NextResponse.json({ title: title?.slice(0, 200) ?? null, image, url: page.finalUrl })
  } catch (error) {
    console.warn('link-preview failed:', url, error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'fetch_failed' }, { status: 422 })
  }
}
