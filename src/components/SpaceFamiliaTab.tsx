'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useToast } from '@/components/ui/use-toast'
import { Users, Mail, Trash2, Copy, Loader2, Plus, Upload, CheckCircle2 } from 'lucide-react'

type Member = {
  id: string
  role: string
  userId: string
  user: { id: string; name: string | null; email: string | null; image: string | null }
}

type Invite = {
  id: string
  email: string | null
  role: string
  code: string
  status: string
  expiresAt: string
}

type SpaceMembership = {
  role: string
  space: { id: string; name: string }
}

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Admin',
  MEMBER: 'Membro',
  LIMITED: 'Limitado',
}

const ROLE_COLORS: Record<string, string> = {
  ADMIN: 'bg-primary-soft text-primary border-primary/30',
  MEMBER: 'bg-info-soft text-info border-info/30',
  LIMITED: 'bg-muted text-foreground border-border',
}

export function SpaceFamiliaTab() {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [space, setSpace] = useState<{ id: string; name: string } | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [invites, setInvites] = useState<Invite[]>([])

  // Create form
  const [spaceName, setSpaceName] = useState('')
  const [creating, setCreating] = useState(false)

  // Invite form
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('MEMBER')
  const [inviting, setInviting] = useState(false)
  const [createdInviteLink, setCreatedInviteLink] = useState<string | null>(null)

  // Member removal
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null)

  // Migration
  const [migrating, setMigrating] = useState(false)
  const [hasMigrated, setHasMigrated] = useState(false)
  const [migrationResult, setMigrationResult] = useState<{
    copiedCount: number
    newCategories: number
    newOrigins: number
    newRules: number
  } | null>(null)

  // Space deletion
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    fetchSpaces()
  }, [])

  async function fetchSpaces() {
    setLoading(true)
    try {
      const [spacesRes, activeRes] = await Promise.all([
        fetch('/api/spaces'),
        fetch('/api/spaces/active/permissions'),
      ])
      if (!spacesRes.ok) return
      const memberships: SpaceMembership[] = await spacesRes.json()

      if (memberships.length > 0) {
        // Prefer the currently active space, then first admin space, then first space
        let activeSpaceId: string | null = null
        if (activeRes.ok) {
          const perms = await activeRes.json()
          if (perms.isSpaceContext && perms.spaceId) {
            activeSpaceId = perms.spaceId
          }
        }

        // Only use active space if user is ADMIN in it (tab shows admin controls)
        const activeMatch = activeSpaceId
          ? memberships.find((m) => m.space.id === activeSpaceId && m.role === 'ADMIN')
          : null
        const adminSpace = memberships.find((m) => m.role === 'ADMIN')
        const s = activeMatch?.space || adminSpace?.space || memberships[0].space
        setSpace(s)
        await Promise.all([fetchSpaceData(s.id), fetchMigrationStatus(s.id)])
      }
    } finally {
      setLoading(false)
    }
  }

  async function fetchSpaceData(spaceId: string) {
    const [membersRes, invitesRes] = await Promise.all([
      fetch(`/api/spaces/${spaceId}/members`),
      fetch(`/api/spaces/${spaceId}/invites`),
    ])
    if (membersRes.ok) setMembers(await membersRes.json())
    if (invitesRes.ok) setInvites(await invitesRes.json())
  }

  async function fetchMigrationStatus(spaceId: string) {
    const res = await fetch(`/api/spaces/${spaceId}/migrate`)
    if (res.ok) {
      const data = await res.json()
      setHasMigrated(data.hasMigrated)
    }
  }

  async function migrateData() {
    if (!space) return
    setMigrating(true)
    try {
      const res = await fetch(`/api/spaces/${space.id}/migrate`, { method: 'POST' })
      if (res.ok) {
        const data = await res.json()
        setHasMigrated(true)
        setMigrationResult(data)
        toast({
          title: 'Migração concluída!',
          description: `${data.copiedCount} transações, ${data.newCategories} categorias, ${data.newOrigins} origens e ${data.newRules} regras copiadas.`,
        })
      } else {
        const data = await res.json()
        toast({ title: 'Erro', description: data.error, variant: 'destructive' })
      }
    } finally {
      setMigrating(false)
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!spaceName.trim()) return
    setCreating(true)
    try {
      const res = await fetch('/api/spaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: spaceName.trim() }),
      })
      if (!res.ok) {
        const data = await res.json()
        toast({ title: 'Erro', description: data.error, variant: 'destructive' })
        return
      }
      toast({ title: 'Espaço criado! Recarregando...' })
      // Reload to activate the space context (cookie was set server-side)
      window.location.reload()
    } finally {
      setCreating(false)
    }
  }

  async function createInvite(e: React.FormEvent) {
    e.preventDefault()
    if (!space) return
    setInviting(true)
    try {
      const res = await fetch(`/api/spaces/${space.id}/invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail || null, role: inviteRole }),
      })
      if (res.ok) {
        const invite = await res.json()
        setInvites((prev) => [invite, ...prev])
        setInviteEmail('')
        setCreatedInviteLink(`${window.location.origin}/invite/${invite.code}`)
      } else {
        const data = await res.json()
        toast({ title: 'Erro', description: data.error, variant: 'destructive' })
      }
    } finally {
      setInviting(false)
    }
  }

  async function copyInviteLink(code: string) {
    const url = `${window.location.origin}/invite/${code}`
    await navigator.clipboard.writeText(url)
    toast({ title: 'Link copiado!' })
  }

  async function handleDeleteSpace() {
    if (!space) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/spaces/${space.id}`, { method: 'DELETE' })
      if (res.ok) {
        toast({ title: 'Espaço excluído' })
        setSpace(null)
        setMembers([])
        setInvites([])
        setShowDeleteConfirm(false)
        window.location.reload()
      } else {
        const data = await res.json()
        toast({ title: 'Erro', description: data.error, variant: 'destructive' })
      }
    } finally {
      setDeleting(false)
    }
  }

  async function updateMemberRole(memberId: string, role: string) {
    if (!space) return
    const res = await fetch(`/api/spaces/${space.id}/members/${memberId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    })
    if (res.ok) {
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, role } : m)))
      toast({ title: 'Role atualizado' })
    } else {
      const data = await res.json()
      toast({ title: 'Erro', description: data.error, variant: 'destructive' })
    }
  }

  async function removeMember(memberId: string) {
    if (!space) return
    const res = await fetch(`/api/spaces/${space.id}/members/${memberId}`, { method: 'DELETE' })
    if (res.ok) {
      setMembers((prev) => prev.filter((m) => m.id !== memberId))
      toast({ title: 'Membro removido' })
    } else {
      const data = await res.json()
      toast({ title: 'Erro', description: data.error, variant: 'destructive' })
    }
    setMemberToRemove(null)
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  // No space yet — show create form
  if (!space) {
    return (
      <Card>
        <CardHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft">
            <Users className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-center">Criar Espaço Compartilhado</CardTitle>
          <CardDescription className="text-center">
            Crie um espaço para gerenciar finanças com seu parceiro(a) ou família.
            Suas categorias e regras serão copiadas automaticamente.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <Label htmlFor="create-space-name">Nome do espaço</Label>
              <Input
                id="create-space-name"
                value={spaceName}
                onChange={(e) => setSpaceName(e.target.value)}
                placeholder="Ex: Família Silva, Casa, Casal"
                className="min-h-[44px]"
              />
            </div>
            <Button
              type="submit"
              disabled={creating || !spaceName.trim()}
              className="w-full bg-primary hover:bg-primary/90 min-h-[44px]"
            >
              {creating ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Criando...</>
              ) : (
                'Criar Espaço'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    )
  }

  // Has space — show management
  return (
    <div className="space-y-6">
      {/* Members */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            Membros — {space.name}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {members.map((member) => (
              <div key={member.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-md bg-muted/50 p-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft">
                    <span className="text-sm font-medium text-primary">
                      {(member.user.name || member.user.email || '?')[0].toUpperCase()}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-foreground truncate">{member.user.name || 'Sem nome'}</p>
                    <p className="text-sm text-muted-foreground truncate">{member.user.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge className={ROLE_COLORS[member.role]} variant="outline">
                    {ROLE_LABELS[member.role]}
                  </Badge>
                  <Select
                    value={member.role}
                    onValueChange={(value) => updateMemberRole(member.id, value)}
                  >
                    <SelectTrigger className="w-full sm:w-[120px] h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ADMIN">Admin</SelectItem>
                      <SelectItem value="MEMBER">Membro</SelectItem>
                      <SelectItem value="LIMITED">Limitado</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 text-muted-foreground hover:text-destructive"
                    onClick={() => setMemberToRemove(member)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Invites */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            Convidar Membros
          </CardTitle>
          <CardDescription>
            Envie um convite por email ou gere um link para compartilhar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={createInvite} className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <Input
                type="email"
                placeholder="Email (opcional — deixe vazio para link)"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <Select value={inviteRole} onValueChange={setInviteRole}>
              <SelectTrigger className="w-full sm:w-[130px] min-h-[44px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ADMIN">Admin</SelectItem>
                <SelectItem value="MEMBER">Membro</SelectItem>
                <SelectItem value="LIMITED">Limitado</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" disabled={inviting} className="bg-primary hover:bg-primary/90 min-h-[44px]">
              <Plus className="mr-2 h-4 w-4" />
              {inviting ? 'Criando...' : 'Criar Convite'}
            </Button>
          </form>

          {createdInviteLink && (
            <div className="rounded-lg border border-primary/30 bg-primary-soft p-4 space-y-2">
              <p className="text-sm font-medium text-primary">Convite criado! Compartilhe o link:</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded bg-card px-3 py-2 text-sm text-foreground border border-primary/30 truncate">
                  {createdInviteLink}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0 border-primary/30 text-primary hover:bg-primary-soft"
                  onClick={async () => {
                    await navigator.clipboard.writeText(createdInviteLink)
                    toast({ title: 'Link copiado!' })
                  }}
                >
                  <Copy className="mr-1 h-4 w-4" />
                  Copiar
                </Button>
              </div>
              <button
                onClick={() => setCreatedInviteLink(null)}
                className="text-xs text-primary hover:text-primary underline"
              >
                Fechar
              </button>
            </div>
          )}

          {invites.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium text-foreground">Convites ativos</h4>
              {invites.map((invite) => (
                <div key={invite.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-md bg-muted/50 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{invite.email || 'Link de convite'}</p>
                    <p className="text-xs text-muted-foreground">
                      {ROLE_LABELS[invite.role]} — Expira em{' '}
                      {new Date(invite.expiresAt).toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => copyInviteLink(invite.code)} className="gap-1 shrink-0">
                    <Copy className="h-3 w-3" />
                    Copiar link
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Migration */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {hasMigrated ? (
              <CheckCircle2 className="h-5 w-5 text-primary" />
            ) : (
              <Upload className="h-5 w-5 text-primary" />
            )}
            Migrar dados pessoais
          </CardTitle>
          <CardDescription>
            Copie suas categorias, origens, regras e transações pessoais para o espaço
            compartilhado. Os dados originais na sua conta pessoal não são afetados.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasMigrated ? (
            <div className="rounded-lg border border-primary/30 bg-primary-soft p-4">
              <p className="text-sm text-primary flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Seus dados pessoais já foram migrados para este espaço.
              </p>
              {migrationResult && (
                <p className="text-xs text-primary mt-1">
                  {migrationResult.copiedCount} transações, {migrationResult.newCategories} categorias,{' '}
                  {migrationResult.newOrigins} origens e {migrationResult.newRules} regras copiadas.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-warning/30 bg-warning-soft p-4">
                <p className="text-sm text-warning">
                  <strong>O que será copiado:</strong> todas as suas categorias, origens,
                  regras de categorização e transações que estão na sua conta pessoal.
                  Isso garante que todo o seu histórico fique disponível no espaço compartilhado.
                </p>
              </div>
              <Button
                onClick={migrateData}
                disabled={migrating}
                className="bg-primary hover:bg-primary/90 min-h-[44px]"
              >
                {migrating ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Migrando...</>
                ) : (
                  <><Upload className="mr-2 h-4 w-4" />Copiar dados para o espaço</>
                )}
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {/* Delete Space */}
      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" />
            Excluir Espaço
          </CardTitle>
          <CardDescription>
            Remove o espaço, todos os membros, convites, categorias e transações do espaço.
            Dados pessoais dos membros não são afetados.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="destructive"
            onClick={() => setShowDeleteConfirm(true)}
          >
            Excluir &quot;{space.name}&quot;
          </Button>
        </CardContent>
      </Card>

      {/* Remove Member Dialog */}
      <AlertDialog open={!!memberToRemove} onOpenChange={(open) => !open && setMemberToRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover membro</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja remover{' '}
              <strong>{memberToRemove?.user.name || memberToRemove?.user.email}</strong> do espaço?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => memberToRemove && removeMember(memberToRemove.id)}
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Space Dialog */}
      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir espaço &quot;{space.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação é irreversível. Todas as transações, categorias, orçamentos e
              dados do espaço serão permanentemente excluídos. Dados pessoais dos
              membros não serão afetados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleting}
              onClick={handleDeleteSpace}
            >
              {deleting ? 'Excluindo...' : 'Excluir permanentemente'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
