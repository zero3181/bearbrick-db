import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const bearbrick = await prisma.bearbrick.findUnique({
      where: { id: id },
      include: {
        images: {
          select: {
            id: true,
            url: true,
            isPrimary: true,
          },
          // Fixed order, so making a different image the primary one moves the
          // badge without shuffling the gallery under the reader.
          orderBy: { uploadedAt: 'asc' },
        },
        series: {
          select: {
            id: true,
            name: true,
            season: true,
            releaseYear: true,
          },
        },
        categories: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    })

    if (!bearbrick) {
      return NextResponse.json(
        { error: 'Bearbrick not found' },
        { status: 404 }
      )
    }

    const latestApprovedEdit = await prisma.edit_requests.findFirst({
      where: { bearbrickId: id, status: 'APPROVED' },
      orderBy: { reviewedAt: 'desc' },
      select: { users: { select: { nickname: true, showCredit: true } } },
    })
    const contributor =
      latestApprovedEdit?.users.showCredit && latestApprovedEdit.users.nickname
        ? latestApprovedEdit.users.nickname
        : null

    // Map to simpler structure
    const mapped = {
      id: bearbrick.id,
      name: bearbrick.name,
      series: bearbrick.series || null,
      category: bearbrick.categories || null,
      size: bearbrick.sizePercentage,
      description: bearbrick.description,
      isSecret: bearbrick.isSecret,
      rarityPercentage: bearbrick.rarityPercentage,
      images: bearbrick.images,
      contributor,
    }

    return NextResponse.json(mapped)
  } catch (error) {
    console.error('Failed to fetch bearbrick:', error)
    return NextResponse.json(
      { error: 'Failed to fetch bearbrick' },
      { status: 500 }
    )
  }
}
