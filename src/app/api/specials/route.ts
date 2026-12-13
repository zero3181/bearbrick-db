import { NextRequest, NextResponse, after } from 'next/server'
import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/serverAuth'
import { safeFetch } from '@/lib/safeFetch'
import { normalizeSpecialImageInBackground, r2KeyFromUrl, storeNormalizedSpecialImage } from '@/lib/normalizeImage'
import {
  DAILY_CREATE_LIMIT,
  parseItemInput,
  parseOwnInput,
  since24h,
  specialEntryInclude,
  toEntry,
} from '@/lib/specials'

// My non-regular collection, newest first. Lists stay small (dozens to a few
// hundred), so filtering and sorting happen on the client.
export async function GET(request: NextRequest) {
  const session = await requireUser(request)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rows = await prisma.specialCollectionItem.findMany({
    where: { userId: session.user.id },
    include: specialEntryInclude,
    orderBy: { createdAt: 'desc' },
  })
  return NextResponse.json({ entries: rows.map((r) => toEntry(r, session.user.id)) })
}

// Creates an item and puts it in my collection in one go. `imageUrl` is
// either a photo already uploaded to our R2 bucket, or an image address
// found through a pasted link, which is copied into R2 here so it survives
// the original page going away.
export async function POST(request: NextRequest) {
  const session = await requireUser(request)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const userId = session.user.id

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: 'Invalid body' }, { status: 400 })

  const item = parseItemInput(body)
  if (!item.ok) return NextResponse.json({ error: item.error }, { status: 400 })
  const own = parseOwnInput(body)
  if (!own.ok) return NextResponse.json({ error: own.error }, { status: 400 })

  const recent = await prisma.specialItem.count({ where: { createdById: userId, createdAt: { gte: since24h() } } })
  if (recent >= DAILY_CREATE_LIMIT) {
    return NextResponse.json({ error: 'daily_limit' }, { status: 429 })
  }

  const itemId = randomUUID()
  const rawImage = typeof body.imageUrl === 'string' ? body.imageUrl : null
  let imageUrl: string | null = null
  let imageFailed = false
  let normalizeLater = false
  if (rawImage && r2KeyFromUrl(rawImage)) {
    imageUrl = rawImage
    normalizeLater = true
  } else if (rawImage && /^https?:\/\//i.test(rawImage)) {
    try {
      const img = await safeFetch(rawImage, { maxBytes: 8 * 1024 * 1024, accept: 'image/*' })
      if (!img.contentType.startsWith('image/') || img.contentType === 'image/svg+xml') throw new Error('not an image')
      imageUrl = await storeNormalizedSpecialImage(img.body, itemId)
    } catch (error) {
      console.error('Failed to copy linked image:', error)
      imageFailed = true
    }
  }

  const aiName = typeof body.aiName === 'string' ? body.aiName.slice(0, 200) : null

  const row = await prisma.specialCollectionItem.create({
    data: {
      ...own.data,
      user: { connect: { id: userId } },
      specialItem: {
        create: {
          id: itemId,
          name: item.data.name!,
          sizes: item.data.sizes!,
          otherSize: item.data.otherSize ?? null,
          brandName: item.data.brandName ?? null,
          releaseYear: item.data.releaseYear ?? null,
          sourceUrl: item.data.sourceUrl ?? null,
          visibility: item.data.visibility ?? 'PUBLIC',
          imageUrl,
          aiName,
          createdBy: { connect: { id: userId } },
        },
      },
    },
    include: specialEntryInclude,
  })

  if (normalizeLater && imageUrl) {
    const url = imageUrl
    after(() => normalizeSpecialImageInBackground(itemId, url))
  }

  return NextResponse.json({ entry: toEntry(row, userId), imageFailed }, { status: 201 })
}
