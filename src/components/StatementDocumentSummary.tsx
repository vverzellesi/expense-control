"use client";

import { useState } from "react";
import { ChevronRight, FileText } from "lucide-react";
import { Money, type MonthValue } from "@/components/common";
import { readStatementDocument, type StatementDocument } from "@/lib/statement-document";

export function StatementDocumentSummary({ period }: { period: MonthValue }) {
  const [summary, setSummary] = useState<StatementDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function read(file: File) {
    setBusy(true);
    setError("");
    setSummary(null);
    try {
      const result = await readStatementDocument(new Uint8Array(await file.arrayBuffer()));
      if (!result) {
        setError("Não foi possível conferir os totais deste modelo de PDF.");
        return;
      }
      const [year, month] = result.dueDate.split("-").map(Number);
      if (year !== period.year || month !== period.month) {
        setError("O vencimento deste PDF está em outro mês. Selecione o mês correto e abra o arquivo de novo.");
        return;
      }
      setSummary(result);
    } catch {
      setError("Não foi possível ler o arquivo. Use um PDF de texto sem senha.");
    } finally {
      setBusy(false);
    }
  }
  return (
    // Conferência fica recolhida: a tela de faturas responde antes sem ela.
    <details aria-label="Conferência local" className="group border-t">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium hover:text-primary [&::-webkit-details-marker]:hidden">
        Conferir o resumo de um PDF <ChevronRight aria-hidden className="size-4 text-muted-foreground group-open:rotate-90" />
      </summary>
      <div className="pb-5">
        <p className="max-w-prose text-muted-foreground">
          Para faturas do Itaú com resumo na primeira página. A leitura é local e temporária, sem envio ou importação.
        </p>
        <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-sm font-medium text-primary hover:underline focus-within:ring-2 focus-within:ring-ring">
          <FileText className="h-4 w-4" aria-hidden />
          {busy ? "Conferindo…" : "Abrir PDF neste dispositivo"}
          <input type="file" accept=".pdf,application/pdf" disabled={busy} className="sr-only"
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void read(file);
            }}
          />
        </label>
        {error && <p role="alert" className="text-warning">{error}</p>}
        {summary && (
          <div className="max-w-lg" role="status">
            <p className="pb-3 text-muted-foreground">
              PDF com vencimento em {summary.dueDate.split("-").reverse().join("/")}. Confira se é do cartão selecionado.
            </p>
            <dl className="divide-y">
              {([
                ["Fatura anterior", summary.previous],
                ["Pagamentos e antecipações", summary.payments],
                ["Saldo financiado", summary.carried],
                ["Lançamentos deste ciclo", summary.activity],
                ["Total da fatura no PDF", summary.total],
              ] as const).map(([label, cents]) => (
                <div key={label} className="flex justify-between gap-3 py-2 last:font-semibold">
                  <dt>{label}</dt><dd><Money value={cents / 100} /></dd>
                </div>
              ))}
            </dl>
            <button className="min-h-11 text-primary hover:underline" onClick={() => setSummary(null)}>Fechar resumo</button>
          </div>
        )}
      </div>
    </details>
  );
}
