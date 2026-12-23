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
    <div className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] z-10 flex flex-wrap justify-end gap-3 border-t bg-background py-3 md:bottom-0">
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
      <Button onClick={onRegister}>
        <ShoppingCart className="h-4 w-4 mr-2" />
        Registrar compra
      </Button>
    </div>
  );
}
