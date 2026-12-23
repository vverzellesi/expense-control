import type { ReactNode } from "react";
import { List, ListRow, Money, shiftMonth } from "@/components/common";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import {
  formatAmount,
  isRelevantIncrease,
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
  const recurring = [...data.fixed, ...data.subscriptions];
  const find = (id: string) => recurring.find((item) => item.id === id);
  const increases = data.priceIncreases.filter(isRelevantIncrease);
  const ending = data.installments.filter(({ remainingInstallments }) => remainingInstallments > 0).slice(0, 3);
  const inText = (key: string) => monthInText(key, data.currentMonth);

  const byKind: [string, CommitmentKind, number][] = [
    ["Fixas", "fixed", totals.fixed],
    ["Assinaturas", "subscription", totals.subscriptions],
    ["Parcelas", "installment", totals.installments],
  ];

  return (
    <div className="min-w-0 space-y-7">
      {increases.length + data.possibleDuplicates.length > 0 && (
        <Block title="Para conferir">
          {data.possibleDuplicates.map((duplicate) => {
            const item = find(duplicate.recurringIds[0]);
            return (
              <ListRow
                key={duplicate.recurringIds.join()}
                title={duplicate.service}
                description={
                  <span className="whitespace-normal">
                    <span className="font-medium text-warning">Possível duplicada.</span>{" "}
                    {duplicate.recurringIds.length} cobranças em {inText(duplicate.month)}. Com uma só, são{" "}
                    {formatAmount(duplicate.possibleMonthlySaving)} a menos por mês.
                  </span>
                }
                onClick={item && (() => onSelect({ type: "recurring", item }))}
              />
            );
          })}
          {increases.map((increase) => {
            const item = find(increase.recurringId);
            return (
              <ListRow
                key={increase.recurringId}
                title={increase.description}
                description={
                  <span className="whitespace-normal">
                    <span className="font-medium text-warning">Subiu {formatAmount(increase.monthlyDifference)}</span> em{" "}
                    {inText(increase.changedAt.slice(0, 7))}, de {formatAmount(increase.previousAmount)} para{" "}
                    {formatAmount(increase.currentAmount)}.
                  </span>
                }
                onClick={item && (() => onSelect({ type: "recurring", item }))}
              />
            );
          })}
        </Block>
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
              title={item.description}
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
