import { NextRequest, NextResponse, after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/serverAuth'
import { getOrCreateDeletedUserId } from '@/lib/deletedUser'
import { deleteR2Url } from '@/lib/normalizeImage'

export async function GET(request: NextRequest) {
  const session = await requireUser(request)
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { nickname: true, showCredit: true },
  })

  // The mobile app has no session cookie to read the signed-in user from, so
  // this doubles as its "who am I" call - the role is what gates its admin UI.
  return NextResponse.json({
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    image: session.user.image,
    role: session.user.role,
    ...user,
  })
}

export async function PATCH(request: NextRequest) {
  const session = await requireUser(request)
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json()
  const nickname = typeof body.nickname === 'string' ? body.nickname.trim().slice(0, 30) || null : null
  const showCredit = Boolean(body.showCredit) && nickname !== null

  const user = await prisma.user.update({
    where: { id: session.user.id },
    data: { nickname, showCredit },
    select: { nickname: true, showCredit: true },
  })

  return NextResponse.json(user)
}

export async function DELETE(request: NextRequest) {
  const session = await requireUser(request)
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Hidden in the UI for these roles, and refused here too: the button is
  // not the only way to reach this endpoint.
  if (session.user.role === 'ADMIN' || session.user.role === 'OWNER') {
    return NextResponse.json({ error: 'Admin accounts cannot be deleted here' }, { status: 403 })
  }

  const userId = session.user.id
  const deletedUserId = await getOrCreateDeletedUserId()

  // Reassign the content this user contributed to the shared database
  // before deleting them - Account, Session, and CollectionItem cascade
  // automatically via the schema, but Bearbrick/BearbrickImage/edit_requests/
  // image_requests/user_submitted_images don't, and are meant to survive.
  // Non-regular items: only public ones someone else also has are part of
  // the shared catalog and stay (credited to the deleted-user account); the
  // rest were this person's own records and go, photos included.
  const ownSpecials = await prisma.specialItem.findMany({
    where: { createdById: userId },
    select: {
      id: true,
      imageUrl: true,
      visibility: true,
      _count: { select: { collected: { where: { userId: { not: userId } } } } },
    },
  })
  const specialsToDelete = ownSpecials.filter((s) => s.visibility !== 'PUBLIC' || s._count.collected === 0)

  await prisma.$transaction([
    prisma.specialItem.deleteMany({ where: { id: { in: specialsToDelete.map((s) => s.id) } } }),
    prisma.specialItem.updateMany({ where: { createdById: userId }, data: { createdById: deletedUserId } }),
    prisma.bearbrick.updateMany({ where: { createdById: userId }, data: { createdById: deletedUserId } }),
    prisma.bearbrickImage.updateMany({ where: { uploadedById: userId }, data: { uploadedById: deletedUserId } }),
    prisma.edit_requests.updateMany({ where: { requestedById: userId }, data: { requestedById: deletedUserId } }),
    prisma.edit_requests.updateMany({ where: { reviewedById: userId }, data: { reviewedById: deletedUserId } }),
    prisma.edit_requests.updateMany({ where: { rolledBackById: userId }, data: { rolledBackById: deletedUserId } }),
    prisma.image_requests.updateMany({ where: { requestedById: userId }, data: { requestedById: deletedUserId } }),
    prisma.image_requests.updateMany({ where: { reviewedById: userId }, data: { reviewedById: deletedUserId } }),
    prisma.user_submitted_images.updateMany({ where: { submittedById: userId }, data: { submittedById: deletedUserId } }),
    prisma.user_submitted_images.updateMany({ where: { reviewedById: userId }, data: { reviewedById: deletedUserId } }),
    prisma.user.delete({ where: { id: userId } }),
  ])

  after(() => Promise.all(specialsToDelete.map((s) => deleteR2Url(s.imageUrl))))

  return new NextResponse(null, { status: 204 })
}
