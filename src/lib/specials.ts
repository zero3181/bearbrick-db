import type { SpecialCondition, SpecialSize, SpecialVisibility, Prisma } from '@prisma/client'

// Shared between the API routes and the pages, so keep it free of
// server-only imports.

export const SPECIAL_SIZES = ['S100', 'S400', 'S1000', 'S200', 'OTHER'] as const satisfies readonly SpecialSize[]
export const SPECIAL_CONDITIONS = ['SEALED', 'OPENED', 'NO_BOX'] as const satisfies readonly SpecialCondition[]

export const SIZE_PERCENT: Record<Exclude<SpecialSize, 'OTHER'>, number> = {
  S100: 100,
  S200: 200,
  S400: 400,
  S1000: 1000,
}

export const NAME_MAX = 100
export const DAILY_CREATE_LIMIT = 50
export const DAILY_ANALYZE_LIMIT = 30

export function sizeLabel(size: SpecialSize, otherSize: number | null, otherLabel: string) {
  if (size === 'OTHER') return otherSize ? `${otherSize}%` : otherLabel
  return `${SIZE_PERCENT[size]}%`
}

export type SpecialEntry = {
  id: string // collection row id
  quantity: number
  condition: SpecialCondition | null
  purchasePrice: number | null
  purchasedAt: string | null
  memo: string | null
  createdAt: string
  item: {
    id: string
    name: string
    sizes: SpecialSize[]
    otherSize: number | null
    imageUrl: string | null
    brandName: string | null
    releaseYear: number | null
    sourceUrl: string | null
    visibility: SpecialVisibility
    isMine: boolean
  }
}

type ItemInput = {
  name: string
  sizes: SpecialSize[]
  otherSize: number | null
  brandName: string | null
  releaseYear: number | null
  sourceUrl: string | null
  visibility: SpecialVisibility
}

type OwnInput = {
  quantity: number
  condition: SpecialCondition | null
  purchasePrice: number | null
  purchasedAt: Date | null
  memo: string | null
}

const str = (v: unknown, max: number) => {
  if (typeof v !== 'string') return null
  const s = v.trim()
  return s ? s.slice(0, max) : null
}

const int = (v: unknown, min: number, max: number) => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isInteger(n) || n < min || n > max) return undefined // invalid
  return n
}

/**
 * Validates the item part of a create/update body. With `partial`, missing
 * keys are left out of the result instead of being required/defaulted.
 */
export function parseItemInput(body: Record<string, unknown>, partial = false):
  | { ok: true; data: Partial<ItemInput> }
  | { ok: false; error: string } {
  const data: Partial<ItemInput> = {}

  if (!partial || 'name' in body) {
    const name = str(body.name, NAME_MAX)
    if (!name) return { ok: false, error: 'name is required' }
    data.name = name
  }
  if (!partial || 'sizes' in body) {
    const sizes = Array.isArray(body.sizes)
      ? [...new Set(body.sizes.filter((s): s is SpecialSize => (SPECIAL_SIZES as readonly string[]).includes(s as string)))]
      : []
    if (sizes.length === 0) return { ok: false, error: 'pick at least one size' }
    data.sizes = sizes
  }
  if (!partial || 'otherSize' in body) {
    const otherSize = int(body.otherSize, 1, 100000)
    if (otherSize === undefined) return { ok: false, error: 'invalid otherSize' }
    data.otherSize = otherSize
  }
  if (data.sizes && !data.sizes.includes('OTHER')) data.otherSize = null
  if (!partial || 'brandName' in body) data.brandName = str(body.brandName, 100)
  if (!partial || 'releaseYear' in body) {
    const year = int(body.releaseYear, 2000, 2100)
    if (year === undefined) return { ok: false, error: 'invalid releaseYear' }
    data.releaseYear = year
  }
  if (!partial || 'sourceUrl' in body) {
    const url = str(body.sourceUrl, 1000)
    data.sourceUrl = url && /^https?:\/\//i.test(url) ? url : null
  }
  if (!partial || 'isPublic' in body) {
    // Publishing to the catalog is on unless explicitly turned off.
    data.visibility = body.isPublic === false ? 'PRIVATE' : 'PUBLIC'
  }
  return { ok: true, data }
}

export function parseOwnInput(body: Record<string, unknown>, partial = false):
  | { ok: true; data: Partial<OwnInput> }
  | { ok: false; error: string } {
  const data: Partial<OwnInput> = {}
  if (!partial || 'quantity' in body) {
    const q = int(body.quantity ?? 1, 1, 9999)
    if (q === undefined || q === null) return { ok: false, error: 'invalid quantity' }
    data.quantity = q
  }
  if (!partial || 'condition' in body) {
    const c = body.condition
    data.condition = (SPECIAL_CONDITIONS as readonly unknown[]).includes(c) ? (c as SpecialCondition) : null
  }
  if (!partial || 'purchasePrice' in body) {
    const p = int(body.purchasePrice, 0, 1_000_000_000)
    if (p === undefined) return { ok: false, error: 'invalid purchasePrice' }
    data.purchasePrice = p
  }
  if (!partial || 'purchasedAt' in body) {
    const raw = str(body.purchasedAt, 40)
    const d = raw ? new Date(raw) : null
    if (d && Number.isNaN(d.getTime())) return { ok: false, error: 'invalid purchasedAt' }
    data.purchasedAt = d
  }
  if (!partial || 'memo' in body) data.memo = str(body.memo, 1000)
  return { ok: true, data }
}

export const specialEntryInclude = { specialItem: true } satisfies Prisma.SpecialCollectionItemInclude

export function toEntry(
  row: Prisma.SpecialCollectionItemGetPayload<{ include: typeof specialEntryInclude }>,
  userId: string
): SpecialEntry {
  const item = row.specialItem
  return {
    id: row.id,
    quantity: row.quantity,
    condition: row.condition,
    purchasePrice: row.purchasePrice,
    purchasedAt: row.purchasedAt?.toISOString() ?? null,
    memo: row.memo,
    createdAt: row.createdAt.toISOString(),
    item: {
      id: item.id,
      name: item.name,
      sizes: item.sizes,
      otherSize: item.otherSize,
      imageUrl: item.imageUrl,
      brandName: item.brandName,
      releaseYear: item.releaseYear,
      sourceUrl: item.sourceUrl,
      visibility: item.visibility,
      isMine: item.createdById === userId,
    },
  }
}

export function since24h() {
  return new Date(Date.now() - 24 * 60 * 60 * 1000)
}

export type RegularMatch = {
  id: string
  name: string
  seriesName: string | null
  imageUrl: string | null
  owned: boolean
}

// Short name for tight spots (grid tiles): drops the "BE@RBRICK x" prefix and
// trailing size marks ("100% & 400%", "400% Set"), which the size filter and
// the photo already say. Falls back to the full name if nothing is left.
export function displayName(name: string) {
  const short = name
    .replace(/^\s*(be@rbrick|bearbrick|베어브릭)\s*([x×]\s+)?/i, '')
    .replace(/(\s*\d+\s*%\s*(&|\+|,|·|and)?)+\s*(set|세트)?\s*$/i, '')
    .trim()
  return short || name
}
