import { List, ListRow, Money } from "@/components/common";
import { merchantLabel } from "@/lib/merchant-display";
import { stripInstallmentMarker } from "@/lib/merchant-normalizer";
import { itemKind, shortDate, weekday, type SpendingItem } from "./explore-data";

interface SpendingItemsProps {
  items: SpendingItem[];
  /** No detalhe do estabelecimento, o dia da semana entra no lugar do nome repetido. */
  showWeekday?: boolean;
  /** Último dia que já conta no total. Os seguintes recebem um aviso. */
  until: string;
  onOpen: (id: string) => void;
}

export function SpendingItems({ items, showWeekday, until, onOpen }: SpendingItemsProps) {
  return (
    <List>
      {items.map((item) => (
        <ListRow
          key={item.id}
          leading={shortDate(item.date)}
          title={showWeekday ? weekday(item.date) : merchantLabel(stripInstallmentMarker(item.description))}
          description={[item.date > until && "Depois de hoje", item.pending && "Provisório", itemKind(item), item.purchase.origin]
            .filter(Boolean)
            .join(" · ")}
          value={<Money value={item.amount} currency={false} />}
          onClick={() => onOpen(item.id)}
        />
      ))}
    </List>
  );
}
