"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import { Plus, Pencil, Trash2 } from "lucide-react";
import type { Category } from "@/types";

const flexibilityOptions = [
  { value: "none", label: "Não classificada" },
  { value: "ESSENTIAL", label: "Essencial" },
  { value: "NEGOTIABLE", label: "Negociável" },
  { value: "VARIABLE", label: "Variável" },
];

const defaultColors = [
  // Blues
  "#3B82F6",
  "#1D4ED8",
  "#0EA5E9",
  "#06B6D4",
  // Greens
  "#22C55E",
  "#10B981",
  "#14B8A6",
  "#84CC16",
  // Reds/Pinks
  "#EF4444",
  "#DC2626",
  "#EC4899",
  "#F43F5E",
  // Purples
  "#8B5CF6",
  "#6366F1",
  "#A855F7",
  "#7C3AED",
  // Oranges/Yellows
  "#F97316",
  "#F59E0B",
  "#EAB308",
  "#EA580C",
  // Neutrals
  "#6B7280",
  "#78716C",
  "#64748B",
  "#71717A",
];

export default function CategoriesPage() {
  const { toast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [color, setColor] = useState(defaultColors[0]);
  const [flexibilityType, setFlexibilityType] = useState<string>("none");
  const [formLoading, setFormLoading] = useState(false);

  useEffect(() => {
    fetchCategories();
  }, []);

  useEffect(() => {
    if (editingCategory) {
      setName(editingCategory.name);
      setColor(editingCategory.color);
      setFlexibilityType(editingCategory.flexibilityType || "none");
    } else {
      setName("");
      setColor(defaultColors[0]);
      setFlexibilityType("none");
    }
  }, [editingCategory]);

  async function fetchCategories() {
    try {
      const res = await fetch("/api/categories");
      const data = await res.json();
      setCategories(data);
    } catch (error) {
      console.error("Error fetching categories:", error);
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!name) {
      toast({
        title: "Erro",
        description: "Informe o nome da categoria",
        variant: "destructive",
      });
      return;
    }

    setFormLoading(true);

    try {
      const url = editingCategory
        ? `/api/categories/${editingCategory.id}`
        : "/api/categories";

      const res = await fetch(url, {
        method: editingCategory ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          color,
          flexibilityType: flexibilityType === "none" ? null : flexibilityType,
        }),
      });

      if (!res.ok) {
        throw new Error("Erro ao salvar categoria");
      }

      toast({
        title: "Sucesso",
        description: editingCategory
          ? "Categoria atualizada com sucesso"
          : "Categoria criada com sucesso",
      });

      setIsFormOpen(false);
      setEditingCategory(null);
      fetchCategories();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Ocorreu um erro ao salvar a categoria",
        variant: "destructive",
      });
    } finally {
      setFormLoading(false);
    }
  }

  async function handleDelete() {
    if (!deletingId) return;

    try {
      const res = await fetch(`/api/categories/${deletingId}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erro ao excluir categoria");
      }

      toast({
        title: "Sucesso",
        description: "Categoria excluída com sucesso",
      });

      setDeletingId(null);
      fetchCategories();
    } catch (error) {
      toast({
        title: "Erro",
        description:
          error instanceof Error ? error.message : "Erro ao excluir categoria",
        variant: "destructive",
      });
      setDeletingId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Categorias</h1>
          <p className="text-[13px] leading-[18px] text-muted-foreground">Gerencie suas categorias de gastos</p>
        </div>
        <Dialog
          open={isFormOpen}
          onOpenChange={(open) => {
            setIsFormOpen(open);
            if (!open) setEditingCategory(null);
          }}
        >
          <DialogTrigger asChild>
            <Button variant="outline" size="sm" className="min-h-11 md:min-h-8">
              <Plus className="mr-2 h-4 w-4" />
              Nova categoria
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editingCategory ? "Editar categoria" : "Nova categoria"}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="name">Nome</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Alimentação"
                />
              </div>

              <div>
                <Label>Cor</Label>
                <div className="mt-2 grid grid-cols-8 gap-2">
                  {defaultColors.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`h-7 w-7 rounded-full transition-transform hover:scale-110 ${
                        color === c ? "ring-2 ring-offset-2 ring-ring scale-110" : ""
                      }`}
                      style={{ backgroundColor: c }}
                      onClick={() => setColor(c)}
                    />
                  ))}
                </div>
              </div>

              <div>
                <Label>Tipo de Flexibilidade</Label>
                <Select
                  value={flexibilityType}
                  onValueChange={setFlexibilityType}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Não classificada" />
                  </SelectTrigger>
                  <SelectContent>
                    {flexibilityOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex gap-2 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingCategory(null);
                  }}
                  className="flex-1"
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={formLoading} className="flex-1">
                  {formLoading ? "Salvando..." : editingCategory ? "Atualizar" : "Criar"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Section>
        <SectionHeader>
          <SectionTitle>{categories.length} categorias</SectionTitle>
        </SectionHeader>
        <SectionContent>
          <div className="grid gap-x-10 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((category) => (
              <div
                key={category.id}
                className="flex items-center justify-between border-t py-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="h-6 w-6 rounded-full flex-shrink-0"
                    style={{ backgroundColor: category.color }}
                  />
                  <span className="font-medium truncate">{category.name}</span>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="min-h-[44px] min-w-[44px]"
                    onClick={() => {
                      setEditingCategory(category);
                      setIsFormOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="min-h-[44px] min-w-[44px]"
                    onClick={() => setDeletingId(category.id)}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </SectionContent>
      </Section>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deletingId} onOpenChange={() => setDeletingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir esta categoria? Categorias com
              transações vinculadas não podem ser excluídas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
