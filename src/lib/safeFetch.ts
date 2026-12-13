import { lookup } from 'dns/promises'
import { isIP } from 'net'

// Fetching a URL a user pasted means our server makes a request on their
// behalf, so it must never be pointed at our own network (cloud metadata
// endpoints, localhost, private ranges). Every hop of a redirect chain is
// checked, not just the first URL.

const MAX_REDIRECTS = 3

function isPrivateIPv4(ip: string) {
  const [a, b] = ip.split('.').map(Number)
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  )
}

function isPrivateIP(ip: string) {
  if (isIP(ip) === 4) return isPrivateIPv4(ip)
  const lower = ip.toLowerCase()
  if (lower.startsWith('::ffff:')) return isPrivateIPv4(lower.slice(7))
  return (
    lower === '::' ||
    lower === '::1' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80')
  )
}

async function assertPublicUrl(url: URL) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http and https links are supported')
  }
  if (url.username || url.password) throw new Error('Links with credentials are not supported')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  if (addresses.length === 0 || addresses.some((a) => isPrivateIP(a.address))) {
    throw new Error('This address is not allowed')
  }
}

/**
 * GETs a user-supplied URL with SSRF guards, a timeout and a size cap, and
 * returns the body bytes plus the final URL and content type.
 */
export async function safeFetch(
  rawUrl: string,
  { maxBytes, timeoutMs = 5000, accept }: { maxBytes: number; timeoutMs?: number; accept?: string }
) {
  let url = new URL(rawUrl)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    for (let hop = 0; ; hop++) {
      await assertPublicUrl(url)
      const res = await fetch(url, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          // Many shops serve an empty shell (or a block page) to unknown bots.
          'User-Agent': 'Mozilla/5.0 (compatible; GomBrickBot/1.0; +https://gom.favorite.kr)',
          Accept: accept ?? '*/*',
          'Accept-Language': 'ko,en;q=0.8,ja;q=0.6',
        },
      })
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        if (hop >= MAX_REDIRECTS) throw new Error('Too many redirects')
        url = new URL(res.headers.get('location')!, url)
        continue
      }
      if (!res.ok || !res.body) throw new Error(`Request failed (${res.status})`)

      const declared = Number(res.headers.get('content-length') || 0)
      if (declared > maxBytes) throw new Error('Response too large')

      const reader = res.body.getReader()
      const chunks: Uint8Array[] = []
      let total = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        total += value.byteLength
        if (total > maxBytes) {
          await reader.cancel()
          throw new Error('Response too large')
        }
        chunks.push(value)
      }
      return {
        body: Buffer.concat(chunks),
        finalUrl: url.toString(),
        contentType: (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(),
      }
    }
  } finally {
    clearTimeout(timer)
  }
}
