"use client";

import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown } from "lucide-react";

const PAGES = [
  { href: "/recurring", name: "Fixas e assinaturas", description: "Criar, editar, desativar e gerar" },
  { href: "/installments", name: "Parcelas", description: "Corrigir, cancelar e excluir" },
];

export function ManageMenu() {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex h-11 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:border md:px-2.5 md:text-foreground">
        Gerenciar
        <ChevronDown className="h-[15px] w-[15px] text-muted-foreground" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-60 rounded-lg border bg-popover p-1 text-popover-foreground shadow-float"
        >
          {PAGES.map(({ href, name, description }) => (
            <DropdownMenu.Item key={href} asChild>
              <Link
                href={href}
                className="block rounded-md px-2.5 py-2 text-sm font-medium outline-none data-[highlighted]:bg-muted"
              >
                {name}
                <span className="block text-xs font-normal text-muted-foreground">{description}</span>
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
