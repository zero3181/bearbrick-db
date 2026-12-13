import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/serverAuth'
import { findRegularMatches } from '@/lib/specialsServer'

// "Is this already somewhere?" before creating a new item: in my own
// non-regular list, or in the regular-series DB.
export async function GET(request: NextRequest) {
  const session = await requireUser(request)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const q = (request.nextUrl.searchParams.get('q') || '').trim().slice(0, 100)
  if (q.length < 2) return NextResponse.json({ mine: [], regular: [] })

  const [mine, regular] = await Promise.all([
    prisma.specialCollectionItem.findMany({
      where: { userId: session.user.id, specialItem: { name: { contains: q, mode: 'insensitive' } } },
      select: { id: true, specialItem: { select: { name: true, imageUrl: true } } },
      take: 5,
    }),
    findRegularMatches(q, session.user.id),
  ])

  return NextResponse.json({
    mine: mine.map((m) => ({ id: m.id, name: m.specialItem.name, imageUrl: m.specialItem.imageUrl })),
    regular,
  })
}
