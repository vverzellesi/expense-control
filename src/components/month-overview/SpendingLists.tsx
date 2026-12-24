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
import { merchantLabel } from "@/lib/merchant-display";
import type { ExploreGroupRow } from "@/lib/spending-views/explore";
import type { MonthOverview } from "@/lib/spending-views/month";
import { Block } from "./parts";
import {
  categoryRows,
  distinctLabels,
  previousLabel,
  reviewHref,
  spendingHref,
  type AlertView,
} from "./view";

const VISIBLE_ALERTS = 3;
const VISIBLE_CATEGORIES = 6;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const toggleStyle =
  "-my-2 min-h-11 shrink-0 rounded-md text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:my-0 md:min-h-7";

/** "Para onde foi": as maiores categorias e, ao pedir, todas. */
export function CategoryList({ rows, overview }: { rows: ExploreGroupRow[]; overview: MonthOverview }) {
  const [showAll, setShowAll] = useState(false);
  const { period, comparison } = overview;
  const all = categoryRows(rows);
  const visible = showAll ? all : categoryRows(rows, VISIBLE_CATEGORIES);

  return (
    <Block
      title="Para onde foi"
      action={
        all.length > visible.length || showAll ? (
          <button type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} className={toggleStyle}>
            {showAll ? "Ver menos" : `Ver todas (${all.length})`}
          </button>
        ) : null
      }
    >
      {visible.length === 0 ? (
        <EmptyState className="border-t" title="Nenhum gasto neste período" />
      ) : (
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
      )}
    </Block>
  );
}

export function MerchantList({
  rows,
  period,
  limit,
}: {
  rows: Array<ExploreGroupRow & { label?: string }>;
  period: MonthValue;
  limit: number;
}) {
  const visible = rows.filter(({ total }) => total > 0).slice(0, limit);
  if (visible.length === 0) {
    return <EmptyState className="border-t" title="Nenhum estabelecimento neste período" />;
  }
  const labels = distinctLabels(visible.map(({ name, label }) => ({ label: label ?? merchantLabel(name), original: name })));
  return (
    <List>
      {visible.map(({ key, name, count, total }, index) => (
        <ListRow
          key={key}
          href={spendingHref(period, { merchant: key })}
          title={<span title={name}>{labels[index].label}</span>}
          description={[plural(count, "lançamento", "lançamentos"), labels[index].original].filter(Boolean).join(" · ")}
          value={<Money value={total} currency={false} />}
        />
      ))}
    </List>
  );
}

/** Some quando não há o que conferir. Mostra os três de maior impacto em reais. */
export function AlertList({ views }: { views: AlertView[] }) {
  const [showAll, setShowAll] = useState(false);
  if (views.length === 0) return null;

  return (
    <Block
      title="Vale conferir"
      action={
        views.length > VISIBLE_ALERTS && (
          <button type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} className={toggleStyle}>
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
