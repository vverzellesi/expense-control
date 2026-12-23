"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CreditCard,
  Calendar,
  TrendingUp,
  TrendingDown,
  ChevronDown,
  ChevronUp,
  Settings2,
  Receipt,
  Banknote,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { BillPaymentModal } from "@/components/BillPaymentModal";

interface BillCategory {
  id: string;
  name: string;
  color: string;
  total: number;
  count: number;
  percentage: number;
}

interface BillTransaction {
  id: string;
  description: string;
  amount: number;
  date: string;
  origin: string;
  categoryId: string | null;
  categoryName: string;
  categoryColor: string;
  isInstallment: boolean;
  currentInstallment: number | null;
}

interface CarryoverInfo {
  amount: number;
  interest: number;
  fromBill: string;
  billPaymentId: string;
}

interface Bill {
  label: string;
  month: number;
  year: number;
  startDate: string;
  endDate: string;
  dueDate: string;
  total: number;
  transactionTotal: number;
  carryover: CarryoverInfo | null;
  transactionCount: number;
  categories: BillCategory[];
  transactions: BillTransaction[];
  previousTotal: number | null;
  changePercentage: number | null;
}

interface Origin {
  id: string;
  name: string;
}

export default function BillsPage() {
  const [bills, setBills] = useState<Bill[]>([]);
  const [origins, setOrigins] = useState<Origin[]>([]);
  const [loading, setLoading] = useState(true);
  const [closingDay, setClosingDay] = useState(13);
  const [closingDayLoaded, setClosingDayLoaded] = useState(false);
  const [selectedOrigin, setSelectedOrigin] = useState<string>("");
  const [expandedBill, setExpandedBill] = useState<number | null>(0);
  const [showSettings, setShowSettings] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedBillForPayment, setSelectedBillForPayment] = useState<Bill | null>(null);

  // Load saved closing day from settings
  useEffect(() => {
    async function loadClosingDay() {
      try {
        const res = await fetch("/api/settings?key=billClosingDay");
        const data = await res.json();
        if (data?.value) {
          setClosingDay(parseInt(data.value) || 13);
        }
      } catch (error) {
        console.error("Error loading closing day:", error);
      } finally {
        setClosingDayLoaded(true);
      }
    }
    loadClosingDay();
  }, []);

  // Debounced save for closing day
  const saveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const saveClosingDay = useCallback((day: number) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "billClosingDay", value: String(day) }),
      }).catch((err) => console.error("Error saving closing day:", err));
    }, 500);
  }, []);

  useEffect(() => {
    if (closingDayLoaded) {
      fetchBills();
    }
  }, [closingDay, selectedOrigin, closingDayLoaded]);

  async function fetchBills() {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        closingDay: closingDay.toString(),
      });
      if (selectedOrigin) {
        params.append("origin", selectedOrigin);
      }

      const res = await fetch(`/api/bills?${params}`);
      const data = await res.json();
      setBills(data.bills || []);
      setOrigins(data.origins || []);
    } catch (error) {
      console.error("Error fetching bills:", error);
    } finally {
      setLoading(false);
    }
  }

  function toggleBill(index: number) {
    setExpandedBill(expandedBill === index ? null : index);
  }

  function formatPeriod(startDate: string, endDate: string) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    return `${start.getDate().toString().padStart(2, "0")}/${(start.getMonth() + 1).toString().padStart(2, "0")} a ${end.getDate().toString().padStart(2, "0")}/${(end.getMonth() + 1).toString().padStart(2, "0")}`;
  }

  function openPaymentModal(bill: Bill, e: React.MouseEvent) {
    e.stopPropagation();
    setSelectedBillForPayment(bill);
    setPaymentModalOpen(true);
  }

  function handlePaymentSuccess() {
    fetchBills();
  }

  const currentBill = bills[0];
  const totalLast6Months = bills.reduce((sum, b) => sum + b.total, 0);
  const averageBill = bills.length > 0 ? totalLast6Months / bills.length : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="page-title">Faturas</h1>
          <p className="text-muted-foreground text-sm sm:text-base">
            Visualize seus gastos por ciclo de fatura do cartão
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowSettings(!showSettings)}
          className="w-full sm:w-auto min-h-[44px]"
        >
          <Settings2 className="h-4 w-4 mr-2" />
          Configurar
        </Button>
      </div>

      {showSettings && (
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-end gap-4">
              <div className="space-y-2">
                <Label htmlFor="closingDay">Dia do fechamento</Label>
                <Input
                  id="closingDay"
                  type="number"
                  min={1}
                  max={28}
                  value={closingDay}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value);
                    const newDay = isNaN(parsed) ? 13 : Math.min(28, Math.max(1, parsed));
                    setClosingDay(newDay);
                    saveClosingDay(newDay);
                  }}
                  className="w-24"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="origin">Filtrar por cartão</Label>
                <Select
                  value={selectedOrigin || "all"}
                  onValueChange={(v) => setSelectedOrigin(v === "all" ? "" : v)}
                >
                  <SelectTrigger className="w-48">
                    <SelectValue placeholder="Todos os cartões" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os cartões</SelectItem>
                    {origins.map((o) => (
                      <SelectItem key={o.id} value={o.name}>
                        {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-sm text-muted-foreground pb-2">
                Período: dia {closingDay + 1} do mês anterior até dia {closingDay} do mês atual
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Fatura Atual</CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="metric-value">
              {formatCurrency(currentBill?.total || 0)}
            </div>
            {currentBill && currentBill.changePercentage !== null && (
              <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                {currentBill.changePercentage > 0 ? (
                  <TrendingUp className="h-3 w-3 text-warning" />
                ) : (
                  <TrendingDown className="h-3 w-3 text-positive" />
                )}
                <span
                  className={
                    currentBill.changePercentage > 0
                      ? "text-warning"
                      : "text-positive"
                  }
                >
                  {currentBill.changePercentage > 0 ? "+" : ""}
                  {currentBill.changePercentage.toFixed(1)}%
                </span>
                vs fatura anterior
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Média 6 meses</CardTitle>
            <Receipt className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="metric-value">{formatCurrency(averageBill)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Total: {formatCurrency(totalLast6Months)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Transações</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="metric-value">
              {currentBill?.transactionCount || 0}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              na fatura atual
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Bills List */}
      {loading ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            Carregando faturas...
          </CardContent>
        </Card>
      ) : bills.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            Nenhuma fatura encontrada
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {bills.map((bill, index) => (
            <Card key={bill.label} className={index === 0 ? "border-primary" : ""}>
              <CardHeader
                className="cursor-pointer"
                onClick={() => toggleBill(index)}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 flex-wrap">
                      <CardTitle>{bill.label}</CardTitle>
                      {index === 0 && (
                        <Badge className="bg-primary">Atual</Badge>
                      )}
                      {bill.carryover && (
                        <Badge variant="outline" className="bg-warning-soft text-warning border-warning/30">
                          Pagamento Parcial
                        </Badge>
                      )}
                      <span className="text-sm text-muted-foreground">
                        {formatPeriod(bill.startDate, bill.endDate)}
                      </span>
                    </div>
                    <div className="flex items-center gap-4">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => openPaymentModal(bill, e)}
                        className="hidden sm:flex"
                      >
                        <Banknote className="h-4 w-4 mr-2" />
                        Pagar Fatura
                      </Button>
                      <div className="text-right">
                        <div className="text-xl font-bold text-foreground">
                          {formatCurrency(bill.total)}
                        </div>
                        {bill.changePercentage !== null && (
                          <span
                            className={`text-xs ${
                              bill.changePercentage > 0
                                ? "text-warning"
                                : "text-positive"
                            }`}
                          >
                            {bill.changePercentage > 0 ? "+" : ""}
                            {bill.changePercentage.toFixed(1)}%
                          </span>
                        )}
                      </div>
                      {expandedBill === index ? (
                        <ChevronUp className="h-5 w-5 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>
                  </div>

                  {/* Carryover badge info */}
                  {bill.carryover && (
                    <div className="text-sm text-muted-foreground border-l-2 border-warning/30 pl-3 ml-1">
                      <div>Saldo anterior ({bill.carryover.fromBill}): <span className="font-medium">{formatCurrency(bill.carryover.amount)}</span></div>
                      {bill.carryover.interest > 0 && (
                        <div>Juros: <span className="font-medium text-destructive">{formatCurrency(bill.carryover.interest)}</span></div>
                      )}
                    </div>
                  )}

                  {/* Mobile button */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={(e) => openPaymentModal(bill, e)}
                    className="sm:hidden w-full"
                  >
                    <Banknote className="h-4 w-4 mr-2" />
                    Pagar Fatura
                  </Button>
                </div>
              </CardHeader>

              {expandedBill === index && (
                <CardContent className="border-t pt-4">
                  {/* Category Breakdown */}
                  <div className="mb-6">
                    <h4 className="text-sm font-medium text-foreground mb-3">
                      Por Categoria
                    </h4>
                    <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                      {bill.categories.map((cat) => (
                        <div
                          key={cat.id}
                          className="flex items-center justify-between p-2 rounded-lg bg-muted/50"
                        >
                          <div className="flex items-center gap-2">
                            <div
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span className="text-sm">{cat.name}</span>
                            <span className="text-xs text-muted-foreground">
                              ({cat.count})
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-sm font-medium">
                              {formatCurrency(cat.total)}
                            </span>
                            <span className="text-xs text-muted-foreground ml-1">
                              ({cat.percentage.toFixed(0)}%)
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Transactions Table - Desktop */}
                  <div>
                    <h4 className="text-sm font-medium text-foreground mb-3">
                      Transações ({bill.transactionCount})
                    </h4>

                    {/* Mobile Card View */}
                    <div className="md:hidden space-y-3 max-h-[400px] overflow-auto">
                      {bill.transactions.map((t) => (
                        <div
                          key={t.id}
                          className="rounded-md bg-muted/50 p-4"
                        >
                          {/* Row 1: Category dot + Description */}
                          <div className="flex items-start gap-2 mb-2">
                            <div
                              className="h-3 w-3 rounded-full mt-1 flex-shrink-0"
                              style={{ backgroundColor: t.categoryColor }}
                            />
                            <p className="font-medium text-foreground truncate flex-1">
                              {t.description}
                            </p>
                          </div>

                          {/* Row 2: Date and Amount */}
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm text-muted-foreground">
                              {formatDate(t.date)}
                            </span>
                            <span className="font-semibold text-foreground">
                              {formatCurrency(t.amount)}
                            </span>
                          </div>

                          {/* Row 3: Badges */}
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant="outline"
                              className="text-xs"
                              style={{
                                backgroundColor: t.categoryColor
                                  ? `${t.categoryColor}15`
                                  : undefined,
                                borderColor: t.categoryColor || undefined,
                                color: t.categoryColor || undefined,
                              }}
                            >
                              {t.categoryName}
                            </Badge>
                            {t.isInstallment && t.currentInstallment && (
                              <Badge
                                variant="outline"
                                className="text-xs bg-muted text-muted-foreground border-border"
                              >
                                Parcela {t.currentInstallment}
                              </Badge>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table View */}
                    <div className="hidden md:block max-h-[400px] overflow-auto rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Data</TableHead>
                            <TableHead>Descrição</TableHead>
                            <TableHead>Categoria</TableHead>
                            <TableHead className="text-right">Valor</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {bill.transactions.map((t) => (
                            <TableRow key={t.id}>
                              <TableCell className="whitespace-nowrap">
                                {formatDate(t.date)}
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <span>{t.description}</span>
                                  {t.isInstallment && t.currentInstallment && (
                                    <Badge
                                      variant="outline"
                                      className="text-xs bg-muted text-muted-foreground"
                                    >
                                      Parcela {t.currentInstallment}
                                    </Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <div
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: t.categoryColor }}
                                  />
                                  <span className="text-sm">{t.categoryName}</span>
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-medium text-foreground">
                                {formatCurrency(t.amount)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Bill Payment Modal */}
      {selectedBillForPayment && (
        <BillPaymentModal
          isOpen={paymentModalOpen}
          onClose={() => {
            setPaymentModalOpen(false);
            setSelectedBillForPayment(null);
          }}
          onSuccess={handlePaymentSuccess}
          bill={{
            month: selectedBillForPayment.month,
            year: selectedBillForPayment.year,
            origin: selectedOrigin || selectedBillForPayment.transactions[0]?.origin || "Cartão",
            total: selectedBillForPayment.total,
          }}
        />
      )}
    </div>
  );
}
