interface InvestmentCategoryBadgeProps {
  name: string;
  color: string;
}

export function InvestmentCategoryBadge({ name, color }: InvestmentCategoryBadgeProps) {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground"
    >
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      {name}
    </span>
  );
}
