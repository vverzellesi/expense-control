"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import type { Category } from "@/types";
import { applyCorrection, fetchRules, planRule, type CorrectionEntry, type RulePlan } from "./category-correction";

export interface CorrectionTarget {
  entries: CorrectionEntry[];
  /** Como aparece para a pessoa. */
  name: string;
  /** Período dos lançamentos, como "dezembro". Só com mais de um. */
  monthLabel: string;
  currentCategoryId: string | null;
  /** null quando não dá para criar uma regra segura a partir da descrição. */
  keyword: string | null;
}

interface CorrectCategoryDialogProps {
  target: CorrectionTarget | null;
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}

export function CorrectCategoryDialog({ target, onClose, ...props }: CorrectCategoryDialogProps) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>{target && <CorrectionForm target={target} onClose={onClose} {...props} />}</DialogContent>
    </Dialog>
  );
}

function CorrectionForm({
  target,
  categories,
  onClose,
  onSaved,
}: CorrectCategoryDialogProps & { target: CorrectionTarget }) {
  const { toast } = useToast();
  const checkboxId = useId();
  const selectId = useId();
  const [categoryId, setCategoryId] = useState("");
  const [applyToNext, setApplyToNext] = useState(false);
  const [confirmation, setConfirmation] = useState<{ plan: RulePlan | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { entries, name, monthLabel, currentCategoryId, keyword } = target;
  const several = entries.length > 1;
  const categoryName = categories.find((category) => category.id === categoryId)?.name ?? "";
  const unchanged = !several && categoryId === currentCategoryId;

  async function save(plan: RulePlan | null) {
    setBusy(true);
    const result = await applyCorrection(entries, categoryId, plan);
    setBusy(false);
    if (result.updated > 0 || result.ruleSaved) onSaved();
    const problems = [
      result.failed > 0 &&
        (several
          ? `${result.failed} de ${entries.length} lançamentos não foram alterados.`
          : "O lançamento não foi alterado."),
      result.ruleSaved === false && "A regra para os próximos não foi salva.",
    ].filter(Boolean);
    if (problems.length > 0) {
      setError(`${problems.join(" ")} Tente de novo.`);
      return;
    }
    toast({ title: "Categoria corrigida", description: `${name} agora está em ${categoryName}.` });
    onClose();
  }

  async function handleContinue() {
    setError(null);
    if (!applyToNext && !several) return save(null);
    if (!applyToNext || !keyword) return setConfirmation({ plan: null });
    setBusy(true);
    try {
      setConfirmation({ plan: planRule(keyword, categoryId, await fetchRules()) });
    } catch {
      setError("Não foi possível consultar as regras de categoria. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  const errorMessage = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );

  if (confirmation) {
    const { plan } = confirmation;
    return (
      <>
        <DialogHeader>
          <DialogTitle>Confirmar mudança</DialogTitle>
          <DialogDescription className="break-words">
            {several
              ? `${entries.length} lançamentos de ${name} em ${monthLabel} passam para ${categoryName}.`
              : `Este lançamento de ${name} passa para ${categoryName}.`}
          </DialogDescription>
        </DialogHeader>
        {plan && (
          <div className="space-y-2 break-words text-sm">
            {!plan.overriddenBy && <p>Os próximos lançamentos com “{plan.keyword}” na descrição entram em {categoryName}.</p>}
            {plan.replaces.length > 0 && (
              <p>
                A regra atual desse texto, que leva a {plan.replaces[0].category?.name ?? "outra categoria"}, será
                substituída.
              </p>
            )}
            {plan.overriddenBy && (
              <p className="text-warning">
                A regra para “{plan.keyword}” fica salva, mas “{plan.overriddenBy.keyword}”, de{" "}
                {plan.overriddenBy.category?.name ?? "outra categoria"}, é mais antiga e vale antes. Os próximos só
                entram em {categoryName} depois que ela for excluída em{" "}
                <Link href="/settings" className="font-medium underline underline-offset-4">
                  Configurações
                </Link>
                .
              </p>
            )}
            <p className="text-muted-foreground">Os lançamentos de outros meses não mudam.</p>
          </div>
        )}
        {errorMessage}
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button
            variant="outline"
            disabled={busy}
            className="min-h-11 md:min-h-10"
            onClick={() => {
              setError(null);
              setConfirmation(null);
            }}
          >
            Voltar
          </Button>
          <Button autoFocus disabled={busy} className="min-h-11 md:min-h-10" onClick={() => save(plan)}>
            {busy ? "Salvando..." : "Confirmar"}
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Corrigir categoria</DialogTitle>
        <DialogDescription className="break-words">
          {several ? `${entries.length} lançamentos de ${name} em ${monthLabel}` : name}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor={selectId}>Nova categoria</Label>
        <Select value={categoryId} onValueChange={setCategoryId}>
          <SelectTrigger id={selectId} className="h-11 md:h-10">
            <SelectValue placeholder="Escolher categoria" />
          </SelectTrigger>
          <SelectContent>
            {categories.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {keyword && (
        <div className="flex min-h-11 items-center gap-3">
          <Checkbox
            id={checkboxId}
            checked={applyToNext}
            onCheckedChange={(checked) => setApplyToNext(checked === true)}
          />
          <Label htmlFor={checkboxId} className="min-w-0 flex-1 cursor-pointer break-words py-2 font-normal leading-5">
            Aplicar aos próximos lançamentos de {name}
          </Label>
        </div>
      )}
      {errorMessage}
      <DialogFooter className="gap-2 sm:space-x-0">
        <Button variant="outline" disabled={busy} className="min-h-11 md:min-h-10" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          disabled={busy || !categoryId || (unchanged && !applyToNext)}
          className="min-h-11 md:min-h-10"
          onClick={handleContinue}
        >
          {busy ? "Aguarde..." : applyToNext || several ? "Continuar" : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  );
}
