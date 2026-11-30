import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/serverAuth'

const HISTORY_PAGE_SIZE = 30

const include = {
  bearbricks: { select: { id: true, name: true } },
  users: { select: { name: true, email: true } },
} as const

// GET                      -> pending requests, oldest first (review queue;
//                             TopMenu also counts these for the badge)
// GET ?view=history[&cursor=<id>] -> approved/rejected/rolled-back requests, most recently
//                             reviewed first, paged, with reviewer (and whoever
//                             rolled it back) attached
export async function GET(request: NextRequest) {
  const session = await requireAdmin(request)
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)

  if (searchParams.get('view') !== 'history') {
    const requests = await prisma.edit_requests.findMany({
      where: { status: 'PENDING' },
      include,
      orderBy: { createdAt: 'asc' },
    })
    return NextResponse.json(requests)
  }

  const cursor = searchParams.get('cursor')
  const rows = await prisma.edit_requests.findMany({
    where: { status: { in: ['APPROVED', 'REJECTED', 'ROLLED_BACK'] } },
    include,
    // Postgres puts NULLs first on DESC; any row reviewed before reviewedAt
    // was recorded belongs at the end, not the top.
    orderBy: [{ reviewedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    take: HISTORY_PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  })

  const hasMore = rows.length > HISTORY_PAGE_SIZE
  const page = hasMore ? rows.slice(0, HISTORY_PAGE_SIZE) : rows

  // reviewedById/rolledBackById have no Prisma relation, so resolve names in one query.
  const reviewerIds = [
    ...new Set(page.flatMap((r) => [r.reviewedById, r.rolledBackById]).filter((id): id is string => !!id)),
  ]
  const reviewers = reviewerIds.length
    ? await prisma.user.findMany({
        where: { id: { in: reviewerIds } },
        select: { id: true, name: true, nickname: true, email: true },
      })
    : []
  const reviewerById = new Map(reviewers.map((u) => [u.id, u]))
  const person = (userId: string | null) => {
    const u = userId ? reviewerById.get(userId) : undefined
    return u ? { name: u.nickname || u.name, email: u.email } : null
  }

  return NextResponse.json({
    requests: page.map((r) => ({
      ...r,
      reviewer: person(r.reviewedById),
      rolledBackBy: person(r.rolledBackById),
    })),
    nextCursor: hasMore ? page[page.length - 1].id : null,
  })
}
