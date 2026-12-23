"use client";

import { Button } from "@/components/ui/button";
import { ShoppingCart, Save, Trash2 } from "lucide-react";

interface SimulatorActionsProps {
  hasSimulation: boolean;
  isSaved: boolean;
  onSave: () => void;
  onRegister: () => void;
  onDiscard: () => void;
}

export function SimulatorActions({
  hasSimulation,
  isSaved,
  onSave,
  onRegister,
  onDiscard,
}: SimulatorActionsProps) {
  if (!hasSimulation) return null;

  return (
    <div className="sticky bottom-0 border-t bg-card p-4 flex gap-3 justify-end">
      <Button variant="ghost" onClick={onDiscard} className="text-muted-foreground">
        <Trash2 className="h-4 w-4 mr-2" />
        Descartar
      </Button>
      {!isSaved && (
        <Button variant="outline" onClick={onSave}>
          <Save className="h-4 w-4 mr-2" />
          Salvar simulação
        </Button>
      )}
      <Button onClick={onRegister} className="bg-primary hover:bg-primary/90">
        <ShoppingCart className="h-4 w-4 mr-2" />
        Registrar compra
      </Button>
    </div>
  );
}
