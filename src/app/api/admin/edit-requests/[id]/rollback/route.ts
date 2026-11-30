import { DeleteObjectCommand } from '@aws-sdk/client-s3'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/serverAuth'
import { r2, R2_BUCKET } from '@/lib/r2'

interface RequestData {
  name?: string
  seriesId?: string | null
  categoryId?: string | null
  description?: string | null
  isSecret?: boolean
  rarityPercentage?: number | null
  imageUrl?: string | null
}

type Field = 'name' | 'seriesId' | 'categoryId' | 'description' | 'isSecret' | 'rarityPercentage' | 'image'

// Approvals made before appliedImageId was recorded: the image row is created
// in the same transaction that stamps reviewedAt, so it sits within moments
// of it.
const LEGACY_IMAGE_WINDOW_MS = 10_000

/**
 * Undo an approved INFO_UPDATE: put back the fields the approval wrote (as
 * captured in oldData) and remove the photo it added, restoring the previous
 * primary. If the bearbrick changed again after the approval, responds 409
 * with the conflicting fields unless `force: true` is sent.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await requireAdmin(request)
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json().catch(() => ({}))
  const force = body?.force === true

  const req = await prisma.edit_requests.findUnique({ where: { id } })
  if (!req) {
    return NextResponse.json({ error: 'Request not found' }, { status: 404 })
  }
  if (req.status !== 'APPROVED') {
    return NextResponse.json({ error: 'Only approved requests can be rolled back' }, { status: 400 })
  }
  if (req.type === 'NEW_ITEM') {
    return NextResponse.json(
      { error: 'New-item suggestions are undone by deleting the bearbrick' },
      { status: 400 }
    )
  }
  if (!req.bearbrickId) {
    return NextResponse.json({ error: 'The bearbrick has been deleted' }, { status: 409 })
  }
  const oldData = req.oldData as RequestData | null
  if (!oldData) {
    return NextResponse.json({ error: 'No previous values were recorded for this request' }, { status: 400 })
  }
  const newData = req.newData as RequestData

  const bearbrick = await prisma.bearbrick.findUnique({
    where: { id: req.bearbrickId },
    include: { images: { select: { id: true, url: true, isPrimary: true, uploadedAt: true, uploadedById: true } } },
  })
  if (!bearbrick) {
    return NextResponse.json({ error: 'The bearbrick has been deleted' }, { status: 409 })
  }

  // Mirror exactly which fields the approve handler writes, and to what.
  const applied: Partial<Record<Exclude<Field, 'image'>, { set: unknown; restore: unknown }>> = {}
  if (newData.name) applied.name = { set: newData.name, restore: oldData.name }
  if (newData.seriesId) applied.seriesId = { set: newData.seriesId, restore: oldData.seriesId }
  applied.categoryId = { set: newData.categoryId || null, restore: oldData.categoryId ?? null }
  applied.description = { set: newData.description || null, restore: oldData.description ?? null }
  applied.isSecret = { set: Boolean(newData.isSecret), restore: Boolean(oldData.isSecret) }
  if ('rarityPercentage' in newData) {
    applied.rarityPercentage = { set: newData.rarityPercentage ?? null, restore: oldData.rarityPercentage ?? null }
  }

  const conflicts: Field[] = []
  const restore: Record<string, unknown> = {}
  for (const [field, { set, restore: value }] of Object.entries(applied) as [Exclude<Field, 'image'>, { set: unknown; restore: unknown }][]) {
    if (bearbrick[field] !== set) conflicts.push(field)
    restore[field] = value
  }
  if (restore.name == null) delete restore.name // name/series are required columns
  if (restore.seriesId == null) delete restore.seriesId

  // Which image did the approval add, and which one did it demote?
  let appliedImage: (typeof bearbrick.images)[number] | undefined
  let previousPrimaryId: string | null = req.previousPrimaryImageId
  let imageUnknown = false
  if (newData.imageUrl) {
    if (req.appliedImageId) {
      appliedImage = bearbrick.images.find((img) => img.id === req.appliedImageId)
    } else if (req.reviewedAt) {
      // The photo that was primary when the request was made can't be the one
      // the approval added, even if the same person uploaded it moments before.
      const at = req.reviewedAt.getTime()
      const candidates = bearbrick.images
        .filter(
          (img) =>
            img.uploadedById === req.requestedById &&
            img.url !== oldData.imageUrl &&
            Math.abs(img.uploadedAt.getTime() - at) <= LEGACY_IMAGE_WINDOW_MS
        )
        .sort((a, b) => Math.abs(a.uploadedAt.getTime() - at) - Math.abs(b.uploadedAt.getTime() - at))
      if (candidates.length > 0) appliedImage = candidates[0]
      else imageUnknown = true
      previousPrimaryId =
        bearbrick.images.find((img) => img.url === oldData.imageUrl && img.id !== appliedImage?.id)?.id ?? null
    }
    if (appliedImage && !appliedImage.isPrimary) conflicts.push('image')
  }

  if (!force && (conflicts.length > 0 || imageUnknown)) {
    return NextResponse.json({ error: 'conflict', conflicts, imageUnknown }, { status: 409 })
  }

  const rolledBackAt = new Date()
  try {
    await prisma.$transaction(async (tx) => {
      await tx.bearbrick.update({ where: { id: bearbrick.id }, data: restore })

      if (appliedImage) {
        await tx.bearbrickImage.delete({ where: { id: appliedImage.id } })
        // Only hand the primary flag back if the rolled-back photo still held it.
        if (appliedImage.isPrimary) {
          const fallback =
            bearbrick.images.find((img) => img.id === previousPrimaryId) ??
            bearbrick.images
              .filter((img) => img.id !== appliedImage!.id)
              .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())[0]
          if (fallback) {
            await tx.bearbrickImage.update({ where: { id: fallback.id }, data: { isPrimary: true } })
          }
        }
      }

      await tx.edit_requests.update({
        where: { id },
        data: { status: 'ROLLED_BACK', rolledBackAt, rolledBackById: session.user.id },
      })
    })
  } catch (error) {
    console.error('Failed to roll back edit request:', error)
    return NextResponse.json({ error: 'Failed to roll back' }, { status: 500 })
  }

  if (appliedImage && process.env.R2_PUBLIC_URL && appliedImage.url.startsWith(process.env.R2_PUBLIC_URL)) {
    const key = new URL(appliedImage.url).pathname.replace(/^\//, '')
    await r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: key })).catch((error) => {
      console.error(`Failed to delete R2 object for ${appliedImage!.url}:`, error)
    })
  }

  return NextResponse.json({
    success: true,
    rolledBackAt,
    rolledBackBy: { name: session.user.name ?? null, email: session.user.email ?? '' },
  })
}
