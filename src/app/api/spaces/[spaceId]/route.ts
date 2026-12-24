// src/app/api/spaces/[spaceId]/route.ts
import { NextResponse } from 'next/server'
import { cycleScope } from '@/lib/card-cycle-data'
import prisma from '@/lib/db'
import { getAuthenticatedUserId, handleApiError } from '@/lib/auth-utils'
import { validateSpaceAccess, SpacePermissions, setActiveSpaceId } from '@/lib/space-context'

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ spaceId: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId()
    const { spaceId } = await params
    const membership = await validateSpaceAccess(userId, spaceId)
    const perms = new SpacePermissions(membership.role)

    if (!perms.canManageSpace()) {
      return NextResponse.json({ error: 'Apenas administradores podem excluir o espaço' }, { status: 403 })
    }

    await prisma.$transaction(async (tx) => {
      await tx.transaction.deleteMany({ where: { spaceId } })
      const space = await tx.space.delete({ where: { id: spaceId } })
      await tx.settings.deleteMany({
        where: { userId: space.createdBy, key: { startsWith: cycleScope(spaceId) } },
      })
    })

    // Clear active space cookie
    await setActiveSpaceId(null)

    return NextResponse.json({ message: 'Espaço excluído' })
  } catch (error) {
    return handleApiError(error, 'excluir espaço')
  }
}
