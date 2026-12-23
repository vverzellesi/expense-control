'use client'

import { useState, useEffect, useRef } from 'react'
import { Check, ChevronDown, Plus, Users, User } from 'lucide-react'
import { cn } from '@/lib/utils'
import Link from 'next/link'

type SpaceMembership = {
  role: string
  space: { id: string; name: string }
}

export function SpaceSwitcher() {
  const [spaces, setSpaces] = useState<SpaceMembership[]>([])
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [switching, setSwitching] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchSpaces()
  }, [])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  async function fetchSpaces() {
    try {
      const [spacesRes, activeRes] = await Promise.all([
        fetch('/api/spaces'),
        fetch('/api/spaces/active/permissions'),
      ])
      if (spacesRes.ok) {
        const data = await spacesRes.json()
        setSpaces(data)
      }
      if (activeRes.ok) {
        const perms = await activeRes.json()
        if (perms.isSpaceContext && perms.spaceId) {
          setActiveSpaceId(perms.spaceId)
        }
      }
    } finally {
      setLoading(false)
    }
  }

  async function switchSpace(spaceId: string | null) {
    if (spaceId === activeSpaceId) {
      setOpen(false)
      return
    }

    setSwitching(true)
    try {
      await fetch('/api/spaces/active', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spaceId }),
      })
      setActiveSpaceId(spaceId)
      window.location.reload()
    } catch {
      setSwitching(false)
    }
  }

  const activeSpace = spaces.find((s) => s.space.id === activeSpaceId)
  const label = activeSpace ? activeSpace.space.name : 'Minha Conta'

  if (loading || spaces.length === 0) return null

  return (
    <div className="mb-3" ref={dropdownRef}>
      <button
        onClick={() => setOpen(!open)}
        disabled={switching}
        aria-label={label}
        className={cn(
          'w-full flex items-center justify-between min-h-11 px-2.5 text-sm rounded-md border transition-colors md:min-h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          'hover:bg-foreground/[0.04]',
          switching && 'opacity-50 cursor-wait'
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          {activeSpaceId ? (
            <Users className="h-4 w-4 text-muted-foreground shrink-0" />
          ) : (
            <User className="h-4 w-4 text-muted-foreground shrink-0" />
          )}
          <span className="font-medium truncate">{label}</span>
        </div>
        <ChevronDown
          className={cn(
            'h-4 w-4 text-muted-foreground shrink-0 transition-transform',
            open && 'rotate-180'
          )}
        />
      </button>

      {open && (
        <div className="mt-1 overflow-hidden rounded-lg border bg-popover p-1 shadow-float">
          {/* Personal account option */}
          <button
            onClick={() => switchSpace(null)}
            className="w-full flex items-center gap-2 min-h-11 rounded-md px-2 text-sm hover:bg-muted md:min-h-9 transition-colors"
          >
            <User className="h-4 w-4 text-muted-foreground" />
            <span className="flex-1 text-left">Minha Conta</span>
            {!activeSpaceId && <Check className="h-4 w-4 text-muted-foreground" />}
          </button>

          <div className="my-1 h-px bg-border" />

          {/* Spaces */}
          {spaces.map((membership) => (
            <button
              key={membership.space.id}
              onClick={() => switchSpace(membership.space.id)}
              className="w-full flex items-center gap-2 min-h-11 rounded-md px-2 text-sm hover:bg-muted md:min-h-9 transition-colors"
            >
              <Users className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1 text-left truncate">{membership.space.name}</span>
              {activeSpaceId === membership.space.id && (
                <Check className="h-4 w-4 text-muted-foreground" />
              )}
            </button>
          ))}

          <div className="my-1 h-px bg-border" />

          {/* Link to manage space */}
          {spaces.some((s) => s.role === 'ADMIN') && (
            <Link
              href={`/spaces/${spaces.find((s) => s.role === 'ADMIN')!.space.id}/settings`}
              onClick={() => setOpen(false)}
              className="w-full flex items-center gap-2 min-h-11 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted md:min-h-9 hover:text-foreground transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Gerenciar espaço</span>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
