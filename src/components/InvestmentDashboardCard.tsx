"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { CategoryIcon, ComparisonList, EmptyState, Money } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Section, SectionDescription, SectionHeader, SectionTitle } from "@/components/ui/section";
import { formatCurrency } from "@/lib/utils";

interface CategoryAllocation {
  id: string;
  name: string;
  value: number;
  color: string;
  percent: number;
}

interface InvestmentSummary {
  totalValue: number;
  totalInvested: number;
  totalWithdrawn: number;
  totalReturn: number;
  totalReturnPercent: number;
  byCategory: CategoryAllocation[];
  investmentCount: number;
}

export function InvestmentDashboardCard() {
  const [data, setData] = useState<InvestmentSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        const res = await fetch("/api/investments/summary");
        if (!res.ok) {
          throw new Error("Failed to fetch investment summary");
        }
        setData(await res.json());
      } catch (err) {
        console.error("Error fetching investment summary:", err);
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, []);

  if (loading) {
    return (
      <Section aria-busy="true">
        <SectionTitle>Investimentos</SectionTitle>
        <div className="mt-3 h-40 animate-pulse rounded-md bg-muted" />
      </Section>
    );
  }

  if (!data || data.byCategory.length === 0) {
    return (
      <Section>
        <SectionTitle>Investimentos</SectionTitle>
        <EmptyState
          title="Nenhum investimento cadastrado"
          description="Adicione seus investimentos e acompanhe seu patrimônio em um só lugar."
          action={
            <Button asChild variant="outline">
              <Link href="/investments?new=true">Adicionar investimento</Link>
            </Button>
          }
        />
      </Section>
    );
  }

  return (
    <Section>
      <SectionHeader>
        <div className="flex items-center justify-between">
          <SectionTitle>Investimentos</SectionTitle>
          <Link
            href="/investments"
            className="flex items-center gap-0.5 text-[13px] font-medium text-muted-foreground hover:text-foreground"
          >
            Ver todos
            <ChevronRight className="h-[15px] w-[15px]" aria-hidden="true" />
          </Link>
        </div>
        <SectionDescription>
          <Money value={data.totalValue} className="font-medium text-foreground" />, com rendimento de{" "}
          {formatCurrency(data.totalReturn)} ({data.totalReturnPercent.toFixed(2).replace(".", ",")}%)
        </SectionDescription>
      </SectionHeader>
      <ComparisonList
        nameLabel="Tipo"
        items={data.byCategory.map((category) => ({
          id: category.id,
          name: category.name,
          value: category.value,
          icon: <CategoryIcon name={category.name} />,
        }))}
      />
    </Section>
  );
}
