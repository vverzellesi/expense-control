import { EmptyState } from "@/components/common";
import type { CardLine } from "@/lib/card-statements/types";

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const rate = (value: number | null) => (value !== null ? number.format(value) + "%" : "—");

/** Comparativo de taxas, trazido da antiga tela de Cartões. */
export function CardRates({ lines }: { lines: CardLine[] }) {
  const withRates = lines.filter(({ rates }) =>
    rates.rotativoRateMonth !== null || rates.parcelamentoRate !== null || rates.cetAnual !== null
  );
  if (!withRates.length) {
    return (
      <EmptyState
        title="Nenhuma taxa informada"
        description="Em Configurações, abra Origens e informe os juros de cada cartão para comparar os custos."
      />
    );
  }
  // Menor taxa de parcelamento entre os cartões com taxa informada.
  const best = withRates
    .filter(({ rates }) => rates.parcelamentoRate !== null)
    .reduce<CardLine | null>((min, line) =>
      !min || line.rates.parcelamentoRate! < min.rates.parcelamentoRate! ? line : min, null);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Taxas dos cartões</caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-2 pr-4 text-left text-xs font-normal text-muted-foreground">Cartão</th>
            <th scope="col" className="px-3 py-2 text-right text-xs font-normal text-muted-foreground">Rotativo ao mês</th>
            <th scope="col" className="px-3 py-2 text-right text-xs font-normal text-muted-foreground">Parcelamento</th>
            <th scope="col" className="py-2 pl-3 text-right text-xs font-normal text-muted-foreground">CET anual</th>
          </tr>
        </thead>
        <tbody>
          {withRates.map((line) => (
            <tr key={line.name} className="border-b last:border-0">
              <th scope="row" className="py-2.5 pr-4 text-left font-medium">
                {line.name}
                {best?.name === line.name && (
                  <span className="block text-xs font-normal text-muted-foreground">Menor taxa para parcelar</span>
                )}
              </th>
              <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{rate(line.rates.rotativoRateMonth)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{rate(line.rates.parcelamentoRate)}</td>
              <td className="py-2.5 pl-3 text-right tabular-nums text-muted-foreground">{rate(line.rates.cetAnual)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
