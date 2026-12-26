import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { List, ListRow, Money } from "@/components/common";
import { fullDate, itemKind, type SpendingItem } from "@/components/spending/explore-data";
import type { DailyDay, DayAmount } from "@/lib/spending-views/daily";
import { merchantLabel } from "@/lib/merchant-display";
import { stripInstallmentMarker } from "@/lib/merchant-normalizer";
import { formatCurrency } from "@/lib/utils";

const iconButton =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35 md:h-8 md:w-8";

interface DayDetailProps {
  day: DailyDay;
  items: SpendingItem[];
  /** Média do mesmo dia da semana no período. */
  typical: number | null;
  onOpen: (id: string) => void;
  onMove: (step: 1 | -1) => void;
  canMove: (step: 1 | -1) => boolean;
  onClose: () => void;
}

function categoriesOf(items: SpendingItem[]) {
  const totals = new Map<string, { name: string; cents: number }>();
  for (const { amount, purchase } of items) {
    const current = totals.get(purchase.categoryId) ?? { name: purchase.categoryName, cents: 0 };
    current.cents += Math.round(amount * 100);
    totals.set(purchase.categoryId, current);
  }
  return Array.from(totals.values()).sort((a, b) => b.cents - a.cents);
}

export function DayDetail({ day, items, typical, onOpen, onMove, canMove, onClose }: DayDetailProps) {
  const categories = categoriesOf(items);
  const isFuture = day.status === "future";
  return (
    <section aria-label={fullDate(day.date)}>
      <div className="flex min-h-11 items-center justify-between gap-2 md:min-h-8">
        <h2 className="section-title min-w-0">{fullDate(day.date)}</h2>
        <div className="-mr-3 flex md:-mr-2">
          <button type="button" aria-label="Dia anterior" disabled={!canMove(-1)} onClick={() => onMove(-1)} className={iconButton}>
            <ChevronLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          <button type="button" aria-label="Próximo dia" disabled={!canMove(1)} onClick={() => onMove(1)} className={iconButton}>
            <ChevronRight className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          <button type="button" aria-label="Fechar o dia" onClick={onClose} className={iconButton}>
            <X className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="py-3 text-muted-foreground">Nenhum gasto neste dia.</p>
      ) : (
        <>
          <p className="mt-1">
            <Money value={day.total} size="detail" />
          </p>
          <p className="mb-3 text-[13px] leading-[18px] text-muted-foreground">
            {isFuture
              ? "Já lançado, ainda fora do total do mês."
              : typical !== null && `A média desse dia da semana no período é ${formatCurrency(typical)}.`}
          </p>
          {categories.length > 1 && (
            <ul aria-label="Categorias do dia" className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              {categories.map(({ name, cents }) => (
                <li key={name}>
                  <span className="text-muted-foreground">{name}</span> <Money value={cents / 100} currency={false} className="font-medium" />
                </li>
              ))}
            </ul>
          )}
          <List>
            {[...items]
              .sort((a, b) => b.amount - a.amount)
              .map((item) => (
                <ListRow
                  key={item.id}
                  title={merchantLabel(stripInstallmentMarker(item.description))}
                  description={[item.pending && "Provisório", itemKind(item), item.purchase.categoryName, item.purchase.origin]
                    .filter(Boolean)
                    .join(" · ")}
                  value={<Money value={item.amount} currency={false} />}
                  onClick={() => onOpen(item.id)}
                />
              ))}
          </List>
        </>
      )}
    </section>
  );
}

interface TopDaysProps {
  days: DayAmount[];
  total: number;
  /** O que mais pesou em cada dia. */
  reason: (date: string) => string | null;
  onSelect: (date: string) => void;
}

export function TopDays({ days, total, reason, onSelect }: TopDaysProps) {
  if (days.length === 0) return null;
  const share = total > 0 ? Math.round((days.reduce((sum, day) => sum + day.total, 0) / total) * 100) : null;
  return (
    <section>
      <h2 className="section-title flex min-h-7 items-center md:min-h-8">Maiores dias</h2>
      {days.length > 1 && share !== null && share <= 100 && (
        <p className="mb-2 text-[13px] leading-[18px] text-muted-foreground">
          Estes {days.length} dias somam {share}% do gasto.
        </p>
      )}
      <List>
        {days.map(({ date, total: value }) => (
          <ListRow
            key={date}
            title={fullDate(date)}
            description={reason(date)}
            value={<Money value={value} currency={false} />}
            onClick={() => onSelect(date)}
          />
        ))}
      </List>
    </section>
  );
}
