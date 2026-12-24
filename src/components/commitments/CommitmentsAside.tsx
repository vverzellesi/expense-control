import { useState, type ReactNode } from "react";
import { List, ListRow, Money, shiftMonth } from "@/components/common";
import { Button } from "@/components/ui/button";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { merchantLabel } from "@/lib/merchant-display";
import {
  CHECK_ITEMS_SHOWN,
  itemsToCheck,
  monthInText,
  monthTotals,
  parseMonth,
  toMonthKey,
  type CommitmentKind,
  type CommitmentSource,
  type MonthItem,
} from "./month-view";

interface CommitmentsAsideProps {
  data: CommitmentsResponse;
  month: string;
  items: MonthItem[];
  onSelect: (source: CommitmentSource) => void;
}

export function CommitmentsAside({ data, month, items, onSelect }: CommitmentsAsideProps) {
  const totals = monthTotals(data, month);
  const toCheck = itemsToCheck(data, month);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? toCheck : toCheck.slice(0, CHECK_ITEMS_SHOWN);
  const ending = data.installments.filter(({ remainingInstallments }) => remainingInstallments > 0).slice(0, 3);
  const inText = (key: string) => monthInText(key, data.currentMonth);

  const byKind: [string, CommitmentKind, number][] = [
    ["Fixas", "fixed", totals.fixed],
    ["Assinaturas", "subscription", totals.subscriptions],
    ["Parcelas", "installment", totals.installments],
  ];

  return (
    <div className="min-w-0 space-y-7">
      {toCheck.length > 0 && (
        <Block title="Para conferir">
          {shown.map(({ key, title, lead, detail, source }) => (
            <ListRow
              key={key}
              title={title}
              description={
                <span className="whitespace-normal">
                  <span className="font-medium text-warning">{lead}</span> {detail}
                </span>
              }
              onClick={source && (() => onSelect(source))}
            />
          ))}
        </Block>
      )}
      {toCheck.length > CHECK_ITEMS_SHOWN && (
        <Button
          variant="link"
          className="-mt-5 h-11 p-0 md:h-8"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? "Mostrar menos" : `Ver todos (${toCheck.length})`}
        </Button>
      )}

      <Block title="Por tipo">
        {byKind.map(([title, kind, value]) => {
          const count = items.filter((item) => item.kind === kind).length;
          return (
            <ListRow
              key={kind}
              title={title}
              description={count === 1 ? "1 compromisso" : `${count} compromissos`}
              value={<Money value={value} currency={false} />}
            />
          );
        })}
      </Block>

      {ending.length > 0 && (
        <Block title="Terminam primeiro">
          {ending.map((item) => (
            <ListRow
              key={item.id}
              title={merchantLabel(item.description)}
              description={`Termina em ${inText(item.endMonth)}, libera em ${inText(
                toMonthKey(shiftMonth(parseMonth(item.endMonth), 1))
              )}`}
              value={<Money value={item.monthlyAmount} currency={false} />}
              onClick={() => onSelect({ type: "installment", item })}
            />
          ))}
        </Block>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="section-title mb-1.5 flex h-7 items-center">{title}</h2>
      <List>{children}</List>
    </section>
  );
}
