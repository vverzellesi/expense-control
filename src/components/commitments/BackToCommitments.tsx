import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** Volta das telas abertas por "Gerenciar". */
export function BackToCommitments() {
  return (
    <Link
      href="/compromissos"
      className="-ml-1 mb-1 inline-flex min-h-11 items-center gap-0.5 rounded-sm text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-7"
    >
      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      Compromissos
    </Link>
  );
}
