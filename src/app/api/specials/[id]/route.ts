import { NextRequest, NextResponse, after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/serverAuth'
import { safeFetch } from '@/lib/safeFetch'
import {
  deleteR2Url,
  normalizeSpecialImageInBackground,
  r2KeyFromUrl,
  storeNormalizedSpecialImage,
} from '@/lib/normalizeImage'
import { parseItemInput, parseOwnInput, specialEntryInclude, toEntry } from '@/lib/specials'

// [id] is the collection row (special_collection_items.id), not the item:
// what someone opens from their list is their own copy of an item.
async function loadOwnRow(id: string, userId: string) {
  const row = await prisma.specialCollectionItem.findUnique({ where: { id }, include: specialEntryInclude })
  return row && row.userId === userId ? row : null
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await requireUser(request)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const row = await loadOwnRow(id, session.user.id)
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ entry: toEntry(row, session.user.id) })
}

// The person who registered an item edits it directly - no review step.
// Anyone else who has it only edits their own ownership details.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await requireUser(request)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const userId = session.user.id
  const row = await loadOwnRow(id, userId)
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: 'Invalid body' }, { status: 400 })

  const own = parseOwnInput(body, true)
  if (!own.ok) return NextResponse.json({ error: own.error }, { status: 400 })

  const isMine = row.specialItem.createdById === userId
  const item = parseItemInput(body, true)
  if (!item.ok) return NextResponse.json({ error: item.error }, { status: 400 })
  // HIDDEN is an admin decision; the owner's public/private switch can't undo it.
  if (row.specialItem.visibility === 'HIDDEN') delete item.data.visibility

  let imageUpdate: { imageUrl: string | null } | null = null
  let normalizeUrl: string | null = null
  let imageFailed = false
  if (isMine && 'imageUrl' in body) {
    const raw = typeof body.imageUrl === 'string' ? body.imageUrl : null
    if (!raw) {
      imageUpdate = { imageUrl: null }
    } else if (raw === row.specialItem.imageUrl) {
      // unchanged
    } else if (r2KeyFromUrl(raw)) {
      imageUpdate = { imageUrl: raw }
      normalizeUrl = raw
    } else if (/^https?:\/\//i.test(raw)) {
      try {
        const img = await safeFetch(raw, { maxBytes: 8 * 1024 * 1024, accept: 'image/*' })
        if (!img.contentType.startsWith('image/') || img.contentType === 'image/svg+xml') throw new Error('not an image')
        imageUpdate = { imageUrl: await storeNormalizedSpecialImage(img.body, row.specialItemId) }
      } catch (error) {
        console.error('Failed to copy linked image:', error)
        imageFailed = true
      }
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (isMine && (Object.keys(item.data).length > 0 || imageUpdate)) {
      await tx.specialItem.update({
        where: { id: row.specialItemId },
        data: { ...item.data, ...(imageUpdate ?? {}) },
      })
    }
    return tx.specialCollectionItem.update({ where: { id }, data: own.data, include: specialEntryInclude })
  })

  if (imageUpdate) {
    const oldUrl = row.specialItem.imageUrl
    after(async () => {
      await deleteR2Url(oldUrl)
      if (normalizeUrl) await normalizeSpecialImageInBackground(row.specialItemId, normalizeUrl)
    })
  }

  return NextResponse.json({ entry: toEntry(updated, userId), imageFailed })
}

// Takes it out of my collection. An item I registered that nobody else has
// added goes away entirely, photo included; one that others also have stays
// for them.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await requireUser(request)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const userId = session.user.id
  const row = await loadOwnRow(id, userId)
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const removedItem = await prisma.$transaction(async (tx) => {
    await tx.specialCollectionItem.delete({ where: { id } })
    if (row.specialItem.createdById !== userId) return false
    const others = await tx.specialCollectionItem.count({ where: { specialItemId: row.specialItemId } })
    if (others > 0) return false
    await tx.specialItem.delete({ where: { id: row.specialItemId } })
    return true
  })

  if (removedItem) {
    const url = row.specialItem.imageUrl
    after(() => deleteR2Url(url))
  }
  return NextResponse.json({ ok: true })
}
