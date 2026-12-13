import { prisma } from '@/lib/prisma'
import type { RegularMatch } from '@/lib/specials'

// Words of 2+ characters, so "BE@RBRICK KAWS 100%" still finds "KAWS".
function terms(q: string) {
  return q
    .replace(/be@rbrick|bearbrick|베어브릭|ベアブリック/gi, ' ')
    .split(/[\s,·/()]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && !/^\d+%?$/.test(s))
    .slice(0, 4)
}

/** Regular-series figures whose name contains every meaningful word of q. */
export async function findRegularMatches(q: string, userId: string, take = 5): Promise<RegularMatch[]> {
  const words = terms(q)
  if (words.length === 0) return []
  const rows = await prisma.bearbrick.findMany({
    where: { AND: words.map((w) => ({ name: { contains: w, mode: 'insensitive' as const } })) },
    select: {
      id: true,
      name: true,
      series: { select: { name: true } },
      images: { where: { isPrimary: true }, select: { url: true }, take: 1 },
      collectionItems: { where: { userId }, select: { id: true }, take: 1 },
    },
    take,
  })
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    seriesName: r.series?.name ?? null,
    imageUrl: r.images[0]?.url ?? null,
    owned: r.collectionItems.length > 0,
  }))
}
