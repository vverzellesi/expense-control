import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Seção de página, sem moldura: uma linha no topo e espaço. Para algo que
 * flutua ou se move por inteiro, como um cartão de crédito, use Card.
 */
const Section = React.forwardRef<HTMLElement, React.HTMLAttributes<HTMLElement>>(
  ({ className, ...props }, ref) => (
    <section ref={ref} className={cn("min-w-0 border-t pt-6", className)} {...props} />
  )
);
Section.displayName = "Section";

const SectionHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("mb-3 flex flex-col gap-1", className)} {...props} />
  )
);
SectionHeader.displayName = "SectionHeader";

const SectionTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h2 ref={ref} className={cn("section-title", className)} {...props} />
  )
);
SectionTitle.displayName = "SectionTitle";

const SectionDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p ref={ref} className={cn("text-[13px] leading-[18px] text-muted-foreground", className)} {...props} />
));
SectionDescription.displayName = "SectionDescription";

const SectionContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => <div ref={ref} className={className} {...props} />
);
SectionContent.displayName = "SectionContent";

export { Section, SectionHeader, SectionTitle, SectionDescription, SectionContent };
