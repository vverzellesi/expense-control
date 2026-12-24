import { ChevronRight } from "lucide-react";
import { monthName, type MonthValue } from "@/components/common";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { hasBillMark, type BillFlags } from "./BillMarker";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Uma linha abaixo das barras no lugar de um ícone por mês. Os detalhes de cada mês
 * abrem sob pedido, com o caminho para a Visão do mês.
 */
export function BillNotes({ months }: { months: (MonthValue & BillFlags)[] }) {
  const marked = months.filter(hasBillMark);
  if (marked.length === 0) return null;
  const estimated = marked.filter(({ hasUndetailedBills }) => hasUndetailedBills).length;
  const summary =
    marked.length === 1
      ? `${capitalize(monthName(marked[0]))} tem ajuste de fatura`
      : `${marked.length} meses têm ajuste de fatura`;

  return (
    <Popover>
      <p className="mt-3 text-[13px] leading-[18px] text-muted-foreground md:mt-2.5">
        {summary}
        {estimated > 0 && (marked.length === 1 ? ", com parte estimada" : `, ${estimated} com parte estimada`)}{" "}
        {/* O ponto e o "ver" quebram juntos. A área de toque passa de 44 px sem afastar a linha. */}
        <span className="whitespace-nowrap">
          <span aria-hidden="true">· </span>
          <PopoverTrigger
            aria-label="ver os ajustes de fatura"
            className="relative rounded-sm font-medium text-foreground underline-offset-4 after:absolute after:-inset-x-3 after:-inset-y-3.5 after:content-[''] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:after:-inset-y-1.5"
          >
            ver
          </PopoverTrigger>
        </span>
      </p>
      <PopoverContent
        aria-label="Ajustes de fatura"
        align="start"
        collisionPadding={12}
        className="w-80 max-w-[calc(100vw-24px)] p-0 text-sm"
      >
        <p className="border-b p-3 text-[13px] leading-[18px] text-muted-foreground">
          O pagamento da fatura não entra de novo no gasto, porque as compras já contam nas suas datas. Quando a
          fatura tem valor sem compra correspondente, essa parte é estimada. Cada mês abre na Visão do mês.
        </p>
        <ul className="max-h-72 overflow-y-auto py-1">
          {marked.map(({ month, year, hasUndetailedBills }) => (
            <li key={`${year}-${month}`}>
              <a
                href={`/dashboard?month=${month}&year=${year}#ajustes-fatura`}
                className="flex min-h-11 items-center justify-between gap-4 px-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:min-h-9"
              >
                <span className="font-medium">
                  {capitalize(monthName({ month }))} de {year}
                </span>
                <span className="flex items-center gap-1 text-right text-[13px] text-muted-foreground">
                  {hasUndetailedBills && "Com parte estimada"}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </a>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
