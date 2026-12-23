"use client";

import { X, Plus, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils";
import type { Simulation } from "@/types";

interface SimulationChipsProps {
  simulations: Simulation[];
  selectedId: string | null;
  onSelect: (simulation: Simulation) => void;
  onToggle: (id: string, isActive: boolean) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
}

export function SimulationChips({
  simulations,
  selectedId,
  onSelect,
  onToggle,
  onDelete,
  onNew,
}: SimulationChipsProps) {
  if (simulations.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {simulations.map((sim) => (
        <div
          key={sim.id}
          className={cn(
            "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors",
            selectedId === sim.id
              ? "border-primary bg-primary-soft"
              : "border-border bg-card hover:border-foreground/30",
            !sim.isActive && "opacity-50",
          )}
        >
          {/* Toggle checkbox */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggle(sim.id, !sim.isActive);
            }}
            className={cn(
              "flex h-4 w-4 items-center justify-center rounded border",
              sim.isActive
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border",
            )}
          >
            {sim.isActive && <Check className="h-3 w-3" />}
          </button>

          {/* Chip label */}
          <button
            onClick={() => onSelect(sim)}
            className="truncate max-w-[150px]"
            title={`${sim.description} - ${formatCurrency(sim.totalAmount)} em ${sim.totalInstallments}x`}
          >
            {sim.description}
          </button>

          {/* Delete button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(sim.id);
            }}
            className="text-muted-foreground hover:text-destructive transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      {/* New simulation chip */}
      <button
        onClick={onNew}
        className="flex items-center gap-1 rounded-full border border-dashed border-border px-3 py-1.5 text-sm text-muted-foreground hover:border-primary/30 hover:text-primary transition-colors"
      >
        <Plus className="h-3.5 w-3.5" />
        Nova simulação
      </button>
    </div>
  );
}
