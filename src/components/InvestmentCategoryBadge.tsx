interface InvestmentCategoryBadgeProps {
  name: string;
}

export function InvestmentCategoryBadge({ name }: InvestmentCategoryBadgeProps) {
  return <span className="text-[13px] text-muted-foreground">{name}</span>;
}
