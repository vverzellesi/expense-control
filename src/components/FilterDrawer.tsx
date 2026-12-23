"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { X, Tag } from "lucide-react";
import { useScrollLock } from "@/lib/hooks";
import { toLocalDateString } from "@/lib/utils";
import type { Category, Origin } from "@/types";

/** Identificador que a API de transações usa para lançamentos sem categoria. */
export const UNCATEGORIZED_FILTER = "uncategorized";

interface FilterValues {
  startDate: string;
  endDate: string;
  category: string;
  type: string;
  origin: string;
  isFixed: boolean;
  isInstallment: boolean;
  tag: string;
  minAmount: string;
  maxAmount: string;
}

interface FilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  filters: FilterValues;
  onApply: (filters: FilterValues) => void;
  categories: Category[];
  origins: Origin[];
  allTags: string[];
}

export function FilterDrawer({
  isOpen,
  onClose,
  filters,
  onApply,
  categories,
  origins,
  allTags,
}: FilterDrawerProps) {
  const [localFilters, setLocalFilters] = useState<FilterValues>(filters);

  // Sync local filters when drawer opens
  useEffect(() => {
    if (isOpen) {
      setLocalFilters(filters);
    }
  }, [isOpen, filters]);

  function handleClear() {
    const currentDate = new Date();
    const currentMonthStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    const currentMonthEnd = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);

    setLocalFilters({
      startDate: toLocalDateString(currentMonthStart),
      endDate: toLocalDateString(currentMonthEnd),
      category: "all",
      type: "all",
      origin: "all",
      isFixed: false,
      isInstallment: false,
      tag: "",
      minAmount: "",
      maxAmount: "",
    });
  }

  function handleApply() {
    onApply(localFilters);
    onClose();
  }

  // Prevent body scroll when drawer is open
  useScrollLock(isOpen);

  if (!isOpen) return null;

  return (
    <>
      {/* Overlay */}
      <div
        className="fixed inset-0 z-40 !mt-0 bg-black/50 md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <div
        className="fixed bottom-0 left-0 right-0 z-50 bg-card rounded-t-2xl shadow-lg md:hidden"
        style={{ height: "70vh" }}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-3 pb-2">
          <div className="h-1 w-10 rounded-full bg-border" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-4 border-b">
          <h2 className="text-lg font-semibold text-foreground">Filtros</h2>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={handleClear}>
              Limpar
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Content */}
        <div className="overflow-y-auto px-4 py-4 space-y-6" style={{ height: "calc(70vh - 140px)" }}>
          {/* Date Range */}
          <div className="space-y-3">
            <Label className="text-sm font-medium">Período</Label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground">De</Label>
                <Input
                  type="date"
                  value={localFilters.startDate}
                  onChange={(e) =>
                    setLocalFilters({ ...localFilters, startDate: e.target.value })
                  }
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Até</Label>
                <Input
                  type="date"
                  value={localFilters.endDate}
                  onChange={(e) =>
                    setLocalFilters({ ...localFilters, endDate: e.target.value })
                  }
                />
              </div>
            </div>
          </div>

          {/* Category */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">Categoria</Label>
            <Select
              value={localFilters.category}
              onValueChange={(value) =>
                setLocalFilters({ ...localFilters, category: value })
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                <SelectItem value={UNCATEGORIZED_FILTER}>
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-3 flex-shrink-0 rounded-full border border-dashed border-muted-foreground" />
                    Sem categoria
                  </div>
                </SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <div className="flex items-center gap-2">
                      <div
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      {c.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Type */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">Tipo</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={`rounded-lg border-2 p-3 text-center text-sm transition-colors ${
                  localFilters.type === "all"
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border hover:border-foreground/30"
                }`}
                onClick={() => setLocalFilters({ ...localFilters, type: "all" })}
              >
                Todos
              </button>
              <button
                type="button"
                className={`rounded-lg border-2 p-3 text-center text-sm transition-colors ${
                  localFilters.type === "EXPENSE"
                    ? "border-foreground bg-muted text-foreground"
                    : "border-border hover:border-foreground/30"
                }`}
                onClick={() => setLocalFilters({ ...localFilters, type: "EXPENSE" })}
              >
                Despesa
              </button>
              <button
                type="button"
                className={`rounded-lg border-2 p-3 text-center text-sm transition-colors ${
                  localFilters.type === "INCOME"
                    ? "border-positive bg-positive-soft text-positive"
                    : "border-border hover:border-foreground/30"
                }`}
                onClick={() => setLocalFilters({ ...localFilters, type: "INCOME" })}
              >
                Receita
              </button>
              <button
                type="button"
                className={`rounded-lg border-2 p-3 text-center text-sm transition-colors ${
                  localFilters.type === "TRANSFER"
                    ? "border-info bg-info-soft text-info"
                    : "border-border hover:border-foreground/30"
                }`}
                onClick={() => setLocalFilters({ ...localFilters, type: "TRANSFER" })}
              >
                Transferência
              </button>
            </div>
          </div>

          {/* Origin */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">Origem</Label>
            <Select
              value={localFilters.origin}
              onValueChange={(value) =>
                setLocalFilters({ ...localFilters, origin: value })
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {origins.map((o) => (
                  <SelectItem key={o.id} value={o.name}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Switches */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <Label htmlFor="fixed-mobile">Despesas fixas</Label>
              <Switch
                id="fixed-mobile"
                checked={localFilters.isFixed}
                onCheckedChange={(checked) =>
                  setLocalFilters({ ...localFilters, isFixed: checked })
                }
              />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="installment-mobile">Parceladas</Label>
              <Switch
                id="installment-mobile"
                checked={localFilters.isInstallment}
                onCheckedChange={(checked) =>
                  setLocalFilters({ ...localFilters, isInstallment: checked })
                }
              />
            </div>
          </div>

          {/* Amount Range */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">Valor</Label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground">Mínimo</Label>
                <Input
                  type="number"
                  placeholder="R$ 0"
                  value={localFilters.minAmount}
                  onChange={(e) =>
                    setLocalFilters({ ...localFilters, minAmount: e.target.value })
                  }
                  min="0"
                  step="0.01"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Máximo</Label>
                <Input
                  type="number"
                  placeholder="Sem limite"
                  value={localFilters.maxAmount}
                  onChange={(e) =>
                    setLocalFilters({ ...localFilters, maxAmount: e.target.value })
                  }
                  min="0"
                  step="0.01"
                />
              </div>
            </div>
          </div>

          {/* Tags */}
          {allTags.length > 0 && (
            <div className="space-y-2">
              <Label className="text-sm font-medium">Tag</Label>
              <Select
                value={localFilters.tag || "__all__"}
                onValueChange={(value) =>
                  setLocalFilters({ ...localFilters, tag: value === "__all__" ? "" : value })
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Todas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todas</SelectItem>
                  {allTags.map((tag) => (
                    <SelectItem key={tag} value={tag}>
                      <div className="flex items-center gap-1">
                        <Tag className="h-3 w-3" />
                        {tag}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="absolute bottom-0 left-0 right-0 p-4 border-t bg-card">
          <Button
            className="w-full bg-primary hover:bg-primary/90"
            onClick={handleApply}
          >
            Aplicar Filtros
          </Button>
        </div>
      </div>
    </>
  );
}
