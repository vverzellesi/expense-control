"use client";

import { useState } from "react";
import {
  CategoryIcon,
  ComparisonList,
  EmptyState,
  List,
  ListRow,
  Money,
  type MonthValue,
} from "@/components/common";
import { MONTH_LABELS, UNCATEGORIZED_ID } from "@/lib/constants";
import type { SpendingAlert } from "@/lib/spending-views/alerts";
import type { ExploreGroupRow } from "@/lib/spending-views/explore";
import type { MonthOverview } from "@/lib/spending-views/month";
import { Block } from "./parts";
import {
  alertViews,
  categoryRows,
  dueNotice,
  previousLabel,
  reviewHref,
  shortDay,
  STATUS_LABELS,
  spendingHref,
  type DueItem,
  type Today,
} from "./view";

const VISIBLE_ALERTS = 3;
const VISIBLE_DUE = 4;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function CategoryList({ rows, overview }: { rows: ExploreGroupRow[]; overview: MonthOverview }) {
  const { period, comparison } = overview;
  const visible = categoryRows(rows);
  if (visible.length === 0) {
    return <EmptyState className="border-t" title="Nenhum gasto neste período" />;
  }

  return (
    <ComparisonList
      previousLabel={previousLabel(overview)}
      differenceLabel={`Contra ${MONTH_LABELS[comparison.previousMonth.month - 1].toLowerCase()}.`}
      total={comparison.expense.current}
      items={visible.map(({ key, name, count, comparison: { current, previous } }) => {
        const toReview = key === UNCATEGORIZED_ID && count > 0;
        return {
          id: key,
          name,
          value: current,
          previous: previous === 0 ? null : previous,
          icon: <CategoryIcon name={name} />,
          href: toReview ? reviewHref(period) : spendingHref(period, { categoryId: key }),
          note: toReview ? `Revisar ${plural(count, "lançamento", "lançamentos")}` : undefined,
        };
      })}
    />
  );
}

export function MerchantList({
  rows,
  period,
  limit,
}: {
  rows: ExploreGroupRow[];
  period: MonthValue;
  limit: number;
}) {
  const visible = rows.filter(({ total }) => total > 0).slice(0, limit);
  if (visible.length === 0) {
    return <EmptyState className="border-t" title="Nenhum estabelecimento neste período" />;
  }
  return (
    <List>
      {visible.map(({ key, name, count, total }) => (
        <ListRow
          key={key}
          href={spendingHref(period, { merchant: key })}
          title={<span title={name}>{name}</span>}
          description={plural(count, "lançamento", "lançamentos")}
          value={<Money value={total} currency={false} />}
        />
      ))}
    </List>
  );
}

export function DueList({ items, today }: { items: DueItem[]; today: Today }) {
  if (items.length === 0) {
    return <EmptyState className="border-t" title="Nenhum outro compromisso previsto" />;
  }
  const hidden = items.length - VISIBLE_DUE;
  return (
    <>
      <List>
        {items.slice(0, VISIBLE_DUE).map(({ id, title, kind, date, amount, status }) => {
          const notice = status === "missing" ? null : dueNotice(date, today);
          const label = status ? `${kind} · ${STATUS_LABELS[status]}` : kind;
          return (
            <ListRow
              key={id}
              href="/compromissos"
              leading={shortDay(date)}
              title={<span title={title}>{title}</span>}
              description={
                notice ? (
                  <>
                    {label}, <span className="font-medium text-warning">{notice}</span>
                  </>
                ) : (
                  label
                )
              }
              value={<Money value={amount} currency={false} />}
            />
          );
        })}
      </List>
      {hidden > 0 && (
        <p className="border-t pt-2.5 text-xs text-muted-foreground">
          Mais {plural(hidden, "compromisso", "compromissos")} até o fim do mês
        </p>
      )}
    </>
  );
}

/** Some quando não há o que conferir. */
export function AlertList({ alerts, period }: { alerts: SpendingAlert[]; period: MonthValue }) {
  const [showAll, setShowAll] = useState(false);
  const views = alertViews(alerts, period);
  if (views.length === 0) return null;

  return (
    <Block
      title="Vale conferir"
      action={
        views.length > VISIBLE_ALERTS && (
          <button
            type="button"
            aria-expanded={showAll}
            onClick={() => setShowAll(!showAll)}
            className="-my-2 min-h-11 shrink-0 rounded-md text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:my-0 md:min-h-7"
          >
            {showAll ? "Ver menos" : `Ver todos (${views.length})`}
          </button>
        )
      }
    >
      <List>
        {(showAll ? views : views.slice(0, VISIBLE_ALERTS)).map((alert) => (
          <ListRow
            key={alert.id}
            href={alert.href}
            leading={<CategoryIcon name={alert.categoryName} />}
            title={<span title={alert.title}>{alert.title}</span>}
            description={<span title={alert.description}>{alert.description}</span>}
            value={<Money value={alert.impact} currency={false} />}
            valueDescription={<span className="text-warning">{alert.impactLabel}</span>}
          />
        ))}
      </List>
    </Block>
  );
}
