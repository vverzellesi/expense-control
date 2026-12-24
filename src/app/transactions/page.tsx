"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { EmptyState, Money, monthName, PeriodPicker, SegmentedControl, type MonthValue } from "@/components/common";
import { TransactionForm } from "@/components/TransactionForm";
import { CategoryPicker } from "@/components/transactions/CategoryPicker";
import { FilterBar, FilterTags } from "@/components/transactions/FilterBar";
import { HistorySummary } from "@/components/transactions/HistorySummary";
import { MoreFilters } from "@/components/transactions/MoreFilters";
import { focusRow, monthAnchor, TransactionList } from "@/components/transactions/TransactionList";
import { TransactionPanel } from "@/components/transactions/TransactionPanel";
import {
  activeRange,
  describeFilters,
  emptyFilters,
  lastMonths,
  parseFilters,
  searchesHistory,
  toApiQuery,
  toPageQuery,
  type TransactionFilters,
} from "@/components/transactions/filters";
import {
  awaitsBankName,
  createSuggester,
  dayOf,
  displayName,
  historySummary,
  needsReview,
  parseTags,
  similarTo,
  totalsOf,
} from "@/components/transactions/ledger";
import { fetchList, useTransactions } from "@/components/transactions/useTransactions";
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
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/components/ui/use-toast";
import { UNCATEGORIZED_ID } from "@/lib/constants";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { searchMatcher } from "@/lib/transaction-search";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import type { Category, Origin, Transaction } from "@/types";

const MORE_FILTERS = ["range", "type", "amount", "isFixed", "isInstallment", "tag"];

function TransactionsContent() {
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const permissions = useSpacePermissions();
  const canEdit = permissions.canEditTransactions;
  const canViewIncomes = !permissions.loading && permissions.canViewIncomes;
  const [today] = useState(() => new Date());

  const filters = useMemo(() => parseFilters(new URLSearchParams(searchParams.toString()), today), [searchParams, today]);
  const latestFilters = useRef(filters);
  latestFilters.current = filters;

  // O Next mantém useSearchParams em dia com pushState e replaceState, sem ir ao servidor.
  const changeFilters = useCallback(
    (patch: Partial<TransactionFilters>, { replace = false } = {}) => {
      const query = toPageQuery({ ...latestFilters.current, ...patch }, today);
      const url = window.location.pathname + (query ? "?" + query : "");
      if (replace) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    },
    [today]
  );

  const inHistory = searchesHistory(filters);
  const { items, loading, failed, reload, remove, saveCategory } = useTransactions(toApiQuery(filters, today));

  const [categories, setCategories] = useState<Category[]>([]);
  const [origins, setOrigins] = useState<Origin[]>([]);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const loadOptions = useCallback(async () => {
    setOptionsFailed(false);
    try {
      const [loadedCategories, loadedOrigins] = await Promise.all([
        fetchList<Category>("/api/categories"),
        fetchList<Origin>("/api/origins"),
      ]);
      setCategories(loadedCategories);
      setOrigins(loadedOrigins);
    } catch (error) {
      console.error("Error fetching filter options:", error);
      setOptionsFailed(true);
    }
  }, []);
  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  const [showMore, setShowMore] = useState(false);
  const [adding, setAdding] = useState(searchParams.get("new") === "true");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"delete" | "recurring" | null>(null);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  /** Lançamento que recebe o foco quando a lista mudar. "first" é o primeiro. */
  const nextFocus = useRef<string | null>(null);

  const isNew = searchParams.get("new") === "true";
  useEffect(() => {
    if (isNew) setAdding(true);
  }, [isNew]);

  const reviewing = filters.categoryId === UNCATEGORIZED_ID;
  const matching = useMemo(() => {
    const matches = searchMatcher(filters.search);
    return (items ?? []).filter(
      (item) =>
        // Acompanha na hora a troca de categoria feita nesta tela.
        (!filters.categoryId || (item.categoryId ?? UNCATEGORIZED_ID) === filters.categoryId) &&
        matches(item.description)
    );
  }, [items, filters.categoryId, filters.search]);
  // A revisão trata só do que dá para categorizar. Compra ainda sem nome espera o banco.
  const visible = useMemo(
    () => (reviewing ? matching.filter((item) => !awaitsBankName(item)) : matching),
    [reviewing, matching]
  );
  const awaitingName = matching.length - visible.length;
  const latestVisible = useRef(visible);
  latestVisible.current = visible;

  const totals = useMemo(() => totalsOf(visible), [visible]);
  const summary = useMemo(() => (inHistory ? historySummary(visible, today) : null), [inHistory, visible, today]);
  const [barMonth, setBarMonth] = useState<MonthValue | null>(null);
  useEffect(() => setBarMonth(null), [filters.search]);
  const reviewCount = useMemo(() => visible.filter(needsReview).length, [visible]);
  const tags = useMemo(() => Array.from(new Set((items ?? []).flatMap((item) => parseTags(item.tags)))), [items]);
  const filterTags = describeFilters(filters, categories.find(({ id }) => id === filters.categoryId)?.name);
  const moreCount = filterTags.filter(({ key }) => MORE_FILTERS.includes(key)).length;
  const range = activeRange(filters);
  const withMonth = range.startDate.slice(0, 7) !== range.endDate.slice(0, 7);
  const onlyPeriod = filters.range
    ? "Só de " + formatDate(filters.range.startDate) + " a " + formatDate(filters.range.endDate)
    : "Só " + monthName(filters.month) + (filters.month.year === today.getFullYear() ? "" : " de " + filters.month.year);

  function showMonth(month: MonthValue) {
    setBarMonth(month);
    const key = month.year + "-" + String(month.month).padStart(2, "0");
    document.getElementById(monthAnchor(key))?.scrollIntoView({ block: "start" });
  }

  // Histórico para sugerir categorias, buscado só na revisão.
  const [history, setHistory] = useState<Transaction[] | null>(null);
  useEffect(() => {
    if (!reviewing || history) return;
    const controller = new AbortController();
    fetchList<Transaction>("/api/transactions?" + new URLSearchParams({ ...lastMonths(3, today) }), controller.signal)
      .then(setHistory)
      .catch((error) => {
        // Sem histórico, os botões seguem a ordem alfabética.
        if (!controller.signal.aborted) console.error("Error fetching category history:", error);
      });
    return () => controller.abort();
  }, [reviewing, history, today]);
  const suggest = useMemo(
    () => (reviewing ? createSuggester(categories, history ?? [], items ?? []) : undefined),
    [reviewing, categories, history, items]
  );

  useEffect(() => {
    const target = nextFocus.current;
    if (!target || loading) return;
    nextFocus.current = null;
    const rows = Array.from(listRef.current?.querySelectorAll("[data-transaction]") ?? []);
    const row = target === "first" ? rows[0] : rows.find((item) => item.getAttribute("data-transaction") === target);
    if (row) focusRow(row);
    else listRef.current?.focus({ preventScroll: true });
  }, [visible, loading]);

  const chooseCategory = useCallback(
    async (transaction: Transaction, category: Category | null, tag: Transaction["categoryTag"] = null, undoing = false) => {
      const { category: previous = null, categoryTag: previousTag = null } = transaction;
      try {
        await saveCategory(transaction, category, tag);
        if (undoing) return;
        toast({
          description: displayName(transaction) + " foi para " + category?.name,
          action: (
            <ToastAction
              altText="Desfazer a troca de categoria"
              onClick={() => chooseCategory({ ...transaction, category, categoryId: category?.id ?? null }, previous, previousTag, true)}
            >
              Desfazer
            </ToastAction>
          ),
        });
      } catch (error) {
        console.error("Error saving category:", error);
        toast({
          variant: "destructive",
          title: "A categoria não foi salva",
          description: displayName(transaction),
          action: (
            <ToastAction altText="Tentar salvar de novo" onClick={() => chooseCategory(transaction, category, tag, undoing)}>
              Tentar de novo
            </ToastAction>
          ),
        });
      }
    },
    [saveCategory, toast]
  );

  const chooseInList = useCallback(
    (id: string, category: Category) => {
      const rows = latestVisible.current;
      const index = rows.findIndex((item) => item.id === id);
      if (index < 0) return;
      const leaves = latestFilters.current.categoryId === UNCATEGORIZED_ID;
      const order = Array.from(listRef.current?.querySelectorAll("[data-transaction]") ?? []).map((row) =>
        row.getAttribute("data-transaction")
      );
      const position = order.indexOf(id);
      nextFocus.current = leaves ? order[position + 1] ?? order[position - 1] ?? "first" : id;
      setPicking(null);
      chooseCategory(rows[index], category);
    },
    [chooseCategory]
  );

  const openPicker = useCallback((id: string, anchor: HTMLElement) => setPicking({ id, anchor }), []);
  const closePicker = useCallback(() => setPicking(null), []);

  const selected = items?.find(({ id }) => id === selectedId) ?? null;
  const similar = useMemo(() => (selected ? similarTo(selected, visible) : []), [selected, visible]);

  function closePanel() {
    setSelectedId(null);
    // Se a linha saiu da lista, o painel não tem a quem devolver o foco.
    setTimeout(() => {
      if (document.activeElement === document.body) listRef.current?.focus({ preventScroll: true });
    }, 50);
  }

  function closeForm() {
    setAdding(false);
    setEditing(null);
    // Tira o new=true, para recarregar a página não abrir o formulário outra vez.
    if (isNew) changeFilters({}, { replace: true });
  }

  function clearFilters() {
    changeFilters({ ...emptyFilters(today), month: filters.range ? emptyFilters(today).month : filters.month });
  }

  async function handleDelete() {
    if (!selected) return;
    setSaving(true);
    try {
      const res = await fetch("/api/transactions/" + selected.id, { method: "DELETE" });
      if (!res.ok) throw new Error("Falha ao excluir");
      remove(selected.id);
      closePanel();
      toast({ description: displayName(selected) + " foi para a Lixeira" });
    } catch (error) {
      console.error("Error deleting transaction:", error);
      toast({ variant: "destructive", title: "O lançamento não foi excluído", description: "Tente de novo." });
    } finally {
      setSaving(false);
    }
  }

  async function handleMakeRecurring() {
    if (!selected) return;
    setSaving(true);
    try {
      const res = await fetch("/api/transactions/" + selected.id + "/make-recurring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dayOfMonth: Number(dayOf(selected).slice(8)), autoGenerate: true }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "Tente de novo.");
      }
      toast({ description: displayName(selected) + " agora é recorrente" });
      reload();
    } catch (error) {
      toast({
        variant: "destructive",
        title: "O recorrente não foi criado",
        description: error instanceof Error ? error.message : "Tente de novo.",
      });
    } finally {
      setSaving(false);
    }
  }

  const period = filters.range
    ? "de " + formatDate(filters.range.startDate) + " a " + formatDate(filters.range.endDate)
    : "em " + monthName(filters.month) + (filters.month.year === today.getFullYear() ? "" : " de " + filters.month.year);

  const scopeControl = (className?: string) => (
    <SegmentedControl
      label="Onde buscar"
      options={[
        { value: "all", label: "Todo o histórico" },
        { value: "period", label: onlyPeriod },
      ]}
      value={filters.scope}
      onChange={(scope) => changeFilters({ scope })}
      className={className}
    />
  );

  function renderList() {
    if (!items && loading) return <LoadingRows />;
    if (failed) {
      return (
        <EmptyState
          title="Não foi possível carregar os lançamentos."
          description="Verifique a conexão e tente de novo."
          action={<Button variant="outline" onClick={() => { reload(); loadOptions(); }}>Tentar de novo</Button>}
        />
      );
    }
    if (visible.length > 0) {
      return (
        <TransactionList
          transactions={visible}
          today={today}
          withMonth={withMonth}
          byMonth={inHistory}
          canEdit={canEdit}
          suggest={suggest}
          onOpen={setSelectedId}
          onPick={openPicker}
          onChoose={chooseInList}
        />
      );
    }
    if (loading) return <LoadingRows />;
    if (reviewing && filterTags.every(({ key }) => key === "categoryId" || key === "type" || key === "range")) {
      return (
        <EmptyState
          title="Tudo revisado"
          description={
            "Nenhum lançamento sem categoria " + period + "." +
            (awaitingName > 0 ? " " + awaitingNameText(awaitingName) : "")
          }
          action={
            <Button variant="outline" onClick={() => changeFilters({ categoryId: "", type: "" })}>
              Ver todos os lançamentos
            </Button>
          }
        />
      );
    }
    if (inHistory) {
      return (
        <EmptyState
          title={"Nada com “" + filters.search.trim() + "” em todo o histórico"}
          description={filterTags.some(({ key }) => key !== "search") ? "Os outros filtros também valem na busca." : undefined}
          action={<Button variant="outline" onClick={() => changeFilters({ search: "", scope: "all" })}>Limpar busca</Button>}
        />
      );
    }
    if (filterTags.some(({ key }) => key !== "range")) {
      return (
        <EmptyState
          title="Nenhum lançamento com esses filtros"
          action={<Button variant="outline" onClick={clearFilters}>Limpar filtros</Button>}
        />
      );
    }
    return (
      <EmptyState
        title={"Nenhum lançamento " + period}
        description="Importe um extrato ou uma fatura para preencher este período."
        action={canEdit && (
          <Button variant="outline" asChild>
            <Link href="/import">Importar</Link>
          </Button>
        )}
      />
    );
  }

  return (
    <div>
      <header className="sticky top-0 z-30 -mx-5 -mt-4 flex h-14 items-center justify-between gap-4 bg-background px-5 md:static md:mx-0 md:mb-7 md:mt-0 md:h-8 md:px-0">
        <h1 className="page-title">Transações</h1>
        {inHistory ? null : filters.range ? (
          <button
            type="button"
            onClick={() => setShowMore(true)}
            className="h-11 truncate rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8"
          >
            {formatDate(filters.range.startDate)} a {formatDate(filters.range.endDate)}
          </button>
        ) : (
          <PeriodPicker
            value={filters.month}
            onChange={(month) => changeFilters({ month, range: null })}
            className="-mr-1.5 [&_.page-title]:text-sm [&_.page-title]:font-medium [&_.page-title]:tracking-normal max-md:[&>button]:hidden md:-mr-2"
          />
        )}
      </header>

      <div className="pt-1 md:pt-0">
        <FilterBar
          filters={filters}
          onChange={changeFilters}
          categories={categories}
          origins={origins}
          moreCount={moreCount}
          onOpenMore={() => setShowMore(true)}
          onAdd={canEdit ? () => setAdding(true) : undefined}
        />
      </div>

      {filters.search.trim() && !inHistory && scopeControl("mt-3")}

      <div
        className={cn(
          "flex flex-wrap items-center gap-x-6 gap-y-1.5 pb-1 pt-3.5 text-[13px] text-muted-foreground transition-opacity md:min-h-[60px] md:py-3 md:text-sm",
          inHistory && "pt-3 md:min-h-0 md:pt-3",
          loading && items && !inHistory && "opacity-50"
        )}
      >
        {inHistory ? (
          scopeControl()
        ) : !items ? (
          !failed && <span aria-live="polite">Carregando lançamentos</span>
        ) : (
          !failed && (
            <>
              <span aria-live="polite" className="max-md:w-full">
                <strong className="font-medium text-foreground">{visible.length}</strong>{" "}
                {visible.length === 1 ? "lançamento" : "lançamentos"}
              </span>
              {(!filters.type || filters.type === "EXPENSE") && (
                <span>Saídas <Money value={totals.expense} className="font-medium text-foreground" /></span>
              )}
              {canViewIncomes && (!filters.type || filters.type === "INCOME") && (
                <span>Entradas <Money value={totals.income} className="font-medium text-foreground" /></span>
              )}
              {canViewIncomes && !filters.type && (
                <span className="max-md:hidden">
                  Diferença <Money value={totals.difference} className="font-medium text-foreground" />
                </span>
              )}
            </>
          )
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 empty:hidden max-md:w-full md:ml-auto">
          <FilterTags tags={filterTags} onRemove={changeFilters} onClearAll={clearFilters} />
          {!reviewing && !failed && canEdit && reviewCount > 0 && (
            <button
              type="button"
              onClick={() => {
                nextFocus.current = "first";
                changeFilters({ categoryId: UNCATEGORIZED_ID, type: "EXPENSE" });
              }}
              className="h-11 rounded-md text-left text-[13px] font-medium text-warning hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8"
            >
              Revisar {reviewCount} sem categoria
            </button>
          )}
        </div>
      </div>

      {inHistory && summary && !failed && visible.length > 0 && (
        <HistorySummary
          summary={summary}
          term={filters.search.trim()}
          showIncome={filters.type === "INCOME" || (summary.expense === 0 && summary.income > 0 && canViewIncomes)}
          canViewIncomes={canViewIncomes}
          selected={barMonth ?? summary.months[summary.months.length - 1]}
          onSelectMonth={showMonth}
          className={cn("pt-3 transition-opacity md:pt-4", loading && "opacity-50")}
        />
      )}

      {reviewing && canEdit && visible.length > 0 && (
        <p className="mb-2 text-[13px] text-muted-foreground max-md:hidden">
          Escolha com um clique, ou use as teclas 1 a 5 na linha em foco. As setas mudam de lançamento.
          {awaitingName > 0 && " " + awaitingNameText(awaitingName)}
        </p>
      )}

      <div
        ref={listRef}
        tabIndex={-1}
        role="region"
        aria-label="Lançamentos"
        aria-busy={loading}
        className={cn("transition-opacity focus:outline-none", loading && items && "opacity-50")}
      >
        {renderList()}
      </div>

      <CategoryPicker
        anchor={picking?.anchor ?? null}
        description={displayNameOf(items, picking?.id)}
        categories={categories}
        failed={optionsFailed}
        onRetry={loadOptions}
        onSelect={(category) => picking && chooseInList(picking.id, category)}
        onClose={closePicker}
      />

      <MoreFilters
        open={showMore}
        onOpenChange={setShowMore}
        filters={filters}
        onApply={changeFilters}
        tags={tags}
        today={today}
      />

      <TransactionPanel
        transaction={selected}
        similar={similar}
        categories={categories}
        canEdit={canEdit}
        onClose={closePanel}
        onOpen={setSelectedId}
        onChooseCategory={chooseCategory}
        onFilterTag={(tag) => {
          closePanel();
          changeFilters({ tag });
        }}
        onEdit={() => selected && setEditing({ ...selected, tags: JSON.stringify(parseTags(selected.tags)) })}
        onMakeRecurring={() => setConfirming("recurring")}
        onDelete={() => setConfirming("delete")}
      />

      <Dialog open={adding || !!editing} onOpenChange={(open) => !open && closeForm()}>
        <DialogContent className="max-w-md text-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar lançamento" : "Adicionar lançamento"}</DialogTitle>
          </DialogHeader>
          <TransactionForm
            categories={categories}
            origins={origins}
            transaction={editing}
            onSuccess={() => {
              closeForm();
              reload();
            }}
            onCancel={closeForm}
          />
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!selected && confirming === "delete"} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {selected && displayName(selected) + ", " + formatCurrency(Math.abs(selected.amount)) + ". "}
              Ele vai para a Lixeira, em Configurações, e pode ser restaurado por 30 dias.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={saving}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!selected && confirming === "recurring"} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Tornar recorrente?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {selected &&
                displayName(selected) + ", " + formatCurrency(Math.abs(selected.amount)) +
                ", vai se repetir todo dia " + Number(dayOf(selected).slice(8)) + " em " + selected.origin + ". "}
              Este lançamento fica ligado ao recorrente e marcado como fixo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleMakeRecurring} disabled={saving}>Tornar recorrente</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Compras ainda sem nome ficam fora da revisão até o banco confirmar. */
function awaitingNameText(count: number): string {
  return count === 1
    ? "Uma compra no cartão ainda sem nome fica de fora até o banco confirmar."
    : count + " compras no cartão ainda sem nome ficam de fora até o banco confirmar.";
}

function displayNameOf(items: Transaction[] | null, id?: string): string {
  const transaction = items?.find((item) => item.id === id);
  return transaction ? displayName(transaction) : "";
}

function LoadingRows() {
  return (
    <div aria-hidden="true" className="animate-pulse">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex h-[60px] items-center justify-between border-t lg:h-[42px]">
          <span className="h-3 rounded-sm bg-muted" style={{ width: 140 + ((index * 37) % 90) }} />
          <span className="h-3 w-16 rounded-sm bg-muted" />
        </div>
      ))}
    </div>
  );
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<LoadingRows />}>
      <TransactionsContent />
    </Suspense>
  );
}
