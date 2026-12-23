"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { CategoryIcon } from "@/components/common";
import { Stat, StatGroup } from "@/components/ui/stat";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CategoryTrendLineChart } from "@/components/Charts/CategoryTrendLineChart";
import { formatCurrency } from "@/lib/utils";

interface CategoryData {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  monthlyTotals: number[];
  total: number;
  trend: number;
}

interface TrendsData {
  months: string[];
  categories: CategoryData[];
  highlights: {
    mostGrown: { categoryName: string; trend: number } | null;
    mostShrunk: { categoryName: string; trend: number } | null;
  };
}

interface Props {
  filterYear: string;
}

export function CategoryTrendsTab({ filterYear }: Props) {
  const [data, setData] = useState<TrendsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>();

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/reports/category-trends?year=${filterYear}`
        );
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching category trends:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [filterYear]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  if (!data || data.categories.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        Sem dados para exibir
      </div>
    );
  }

  const { mostGrown, mostShrunk } = data.highlights;
  const selected =
    data.categories.find((category) => category.categoryId === selectedId) ?? data.categories[0];
  const totals = data.months.map((_, month) =>
    data.categories.reduce((sum, category) => sum + (category.monthlyTotals[month] || 0), 0)
  );

  return (
    <div className="space-y-8">
      <StatGroup>
        <Stat label="Maior crescimento" hint={mostGrown && `+${mostGrown.trend.toFixed(1)}%`}>
          {mostGrown?.categoryName ?? "\u2014"}
        </Stat>
        <Stat label="Maior redução" hint={mostShrunk && `${mostShrunk.trend.toFixed(1)}%`}>
          {mostShrunk?.categoryName ?? "\u2014"}
        </Stat>
      </StatGroup>

      <Section>
        <SectionHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <SectionTitle>{selected.categoryName} e total do mês</SectionTitle>
          <Select value={selected.categoryId} onValueChange={setSelectedId}>
            <SelectTrigger className="w-full sm:w-52" aria-label="Categoria do gráfico">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.categories.map((category) => (
                <SelectItem key={category.categoryId} value={category.categoryId}>
                  {category.categoryName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SectionHeader>
        <CategoryTrendLineChart category={selected} totals={totals} months={data.months} />
      </Section>

      {/* Table */}
      <Section>
        <SectionHeader>
          <SectionTitle>Todas as categorias</SectionTitle>
        </SectionHeader>
        <SectionContent>
          {/* Mobile Card View */}
          <div className="md:hidden">
            {data.categories.map((cat) => (
              <div key={cat.categoryId} className="border-t py-3 space-y-2">
                <div className="flex items-center gap-2">
                  <CategoryIcon name={cat.categoryName} />
                  <span className="font-medium text-sm">{cat.categoryName}</span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">Total:</span>
                  <span className="text-right font-semibold">
                    {formatCurrency(cat.total)}
                  </span>
                  <span className="text-muted-foreground">Tendência:</span>
                  <span
                    className={`text-right font-medium ${
                      cat.trend > 0 ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {cat.trend > 0 ? "+" : ""}
                    {cat.trend.toFixed(1)}%
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="pb-2 text-xs font-normal text-muted-foreground">Categoria</th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Total
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Tendência
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.categories.map((cat) => (
                  <tr key={cat.categoryId} className="border-b last:border-0">
                    <td className="py-2">
                      <div className="flex items-center gap-2">
                        <CategoryIcon name={cat.categoryName} />
                        <span className="font-medium">{cat.categoryName}</span>
                      </div>
                    </td>
                    <td className="py-2 text-right font-semibold">
                      {formatCurrency(cat.total)}
                    </td>
                    <td className="py-2 text-right">
                      <span
                        className={`font-medium ${
                          cat.trend > 0 ? "text-foreground" : "text-muted-foreground"
                        }`}
                      >
                        {cat.trend > 0 ? "+" : ""}
                        {cat.trend.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionContent>
      </Section>
    </div>
  );
}
