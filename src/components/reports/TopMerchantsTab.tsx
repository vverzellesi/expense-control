"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Stat, StatGroup } from "@/components/ui/stat";
import { formatCurrency } from "@/lib/utils";
import { TrendingUp, TrendingDown } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { useMediaQuery } from "@/lib/hooks";

interface MerchantData {
  merchant: string;
  total: number;
  count: number;
  average: number;
  previousTotal: number;
  changePercent: number | null;
}

interface TopMerchantsData {
  topMerchants: MerchantData[];
  totalMerchants: number;
  totalExpenses: number;
}

interface Props {
  filterMonth: string;
  filterYear: string;
}

export function TopMerchantsTab({ filterMonth, filterYear }: Props) {
  const [data, setData] = useState<TopMerchantsData | null>(null);
  const [loading, setLoading] = useState(true);
  const isMobile = useMediaQuery("(max-width: 768px)");

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/reports/top-merchants?month=${filterMonth}&year=${filterYear}`
        );
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching top merchants data:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [filterMonth, filterYear]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  if (!data || data.topMerchants.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        Nenhum gasto encontrado para este período
      </div>
    );
  }

  const topMerchant = data.topMerchants[0];

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Estabelecimentos">
          {data.totalMerchants}
        </Stat>

        <Stat label="Total gasto">
          {formatCurrency(data.totalExpenses)}
        </Stat>

        <Stat label="Maior gasto" hint={<>{formatCurrency(topMerchant.total)}</>}>
          {topMerchant.merchant}
        </Stat>
      </StatGroup>

      {/* Horizontal Bar Chart */}
      <Section>
        <SectionHeader>
          <SectionTitle>Top 10 estabelecimentos</SectionTitle>
        </SectionHeader>
        <SectionContent>
          <ResponsiveContainer width="100%" height={isMobile ? 320 : 400}>
            <BarChart
              data={data.topMerchants}
              layout="vertical"
              margin={isMobile ? { left: 0, right: 10 } : { left: 20, right: 20 }}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                type="number"
                tick={{ fontSize: isMobile ? 10 : 12 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value) =>
                  new Intl.NumberFormat("pt-BR", {
                    notation: "compact",
                    compactDisplay: "short",
                  }).format(value)
                }
              />
              <YAxis
                type="category"
                dataKey="merchant"
                tick={{ fontSize: isMobile ? 9 : 12 }}
                tickLine={false}
                axisLine={false}
                width={isMobile ? 80 : 140}
              />
              <Tooltip
                formatter={(value: number) => [formatCurrency(value), "Total"]}
              />
              <Bar dataKey="total" fill="hsl(var(--chart-current))" radius={[0, 2, 2, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </SectionContent>
      </Section>

      {/* Detail Table */}
      <Section>
        <SectionHeader>
          <SectionTitle>Detalhamento por estabelecimento</SectionTitle>
        </SectionHeader>
        <SectionContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="pb-2 text-xs font-normal text-muted-foreground">Estabelecimento</th>
                  <th className="pb-2 text-xs font-normal text-muted-foreground text-right">Total</th>
                  <th className="pb-2 text-xs font-normal text-muted-foreground text-right hidden sm:table-cell">Visitas</th>
                  <th className="pb-2 text-xs font-normal text-muted-foreground text-right hidden sm:table-cell">Ticket Médio</th>
                  <th className="pb-2 text-xs font-normal text-muted-foreground text-right">vs Anterior</th>
                </tr>
              </thead>
              <tbody>
                {data.topMerchants.map((merchant, idx) => (
                  <tr key={idx} className="border-b last:border-0">
                    <td className="py-2 font-medium">{merchant.merchant}</td>
                    <td className="py-2 text-right">{formatCurrency(merchant.total)}</td>
                    <td className="py-2 text-right hidden sm:table-cell">{merchant.count}</td>
                    <td className="py-2 text-right hidden sm:table-cell">
                      {formatCurrency(merchant.average)}
                    </td>
                    <td className="py-2 text-right">
                      {merchant.changePercent !== null ? (
                        <span
                          className={`inline-flex items-center gap-1 ${
                            "text-muted-foreground"
                          }`}
                        >
                          {merchant.changePercent > 0 ? (
                            <TrendingUp className="h-3 w-3" />
                          ) : (
                            <TrendingDown className="h-3 w-3" />
                          )}
                          {Math.abs(merchant.changePercent)}%
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Novo</span>
                      )}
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
