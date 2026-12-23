import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  CategoryIcon,
  categoryIconFor,
  ComparePicker,
  ComparisonBar,
  ComparisonList,
  compareMonths,
  DetailPanel,
  EmptyState,
  List,
  ListRow,
  Money,
  MonthlyBars,
  PeriodPicker,
  SegmentedControl,
  shiftMonth,
} from ".";
import { axisDays, axisStep } from "./CumulativeLineChart";

const text = (element: HTMLElement) => element.textContent?.replace(/\s/g, " ");

describe("Money", () => {
  it.each([
    [<Money key="a" value={7912.6} />, "R$7.912,60"],
    [<Money key="b" value={-646.8} />, "− R$646,80"],
    [<Money key="c" value={173.5} sign="always" currency={false} />, "+ 173,50"],
    [<Money key="d" value={-12} sign="never" currency={false} />, "12,00"],
    [<Money key="e" value={0} sign="always" currency={false} />, "0,00"],
    [<Money key="f" value={-0.001} currency={false} />, "0,00"],
    [<Money key="g" value={123456.785} currency={false} />, "123.456,79"],
  ])("formata %#", (element, expected) => {
    const { container } = render(element);
    expect(text(container)).toBe(expected);
  });

  it("deixa os centavos em cinza", () => {
    render(<Money value={10.5} />);
    expect(screen.getByText(",50")).toHaveClass("text-muted-foreground");
  });
});

describe("meses", () => {
  it("avança e volta atravessando o ano", () => {
    expect(shiftMonth({ month: 1, year: 2026 }, -1)).toEqual({ month: 12, year: 2025 });
    expect(shiftMonth({ month: 11, year: 2026 }, 3)).toEqual({ month: 2, year: 2027 });
    expect(compareMonths({ month: 1, year: 2027 }, { month: 12, year: 2026 })).toBeGreaterThan(0);
  });
});

describe("PeriodPicker", () => {
  function Example({ onChange }: { onChange: (value: { month: number; year: number }) => void }) {
    const [value, setValue] = useState({ month: 11, year: 2026 });
    return (
      <PeriodPicker
        asTitle
        value={value}
        max={{ month: 12, year: 2026 }}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }

  it("anda pelas setas e bloqueia o futuro", () => {
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("novembro 2026");
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(onChange).toHaveBeenLastCalledWith({ month: 12, year: 2026 });
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeDisabled();
  });

  it("salta para outro mês pela grade", () => {
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /novembro/ }));
    expect(screen.getByRole("button", { name: "Próximo ano" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Ano anterior" }));
    fireEvent.click(screen.getByRole("button", { name: "março de 2025" }));
    expect(onChange).toHaveBeenLastCalledWith({ month: 3, year: 2025 });
    expect(screen.queryByRole("button", { name: "março de 2025" })).toBeNull();
  });
});

it("ComparePicker troca o período comparado pelo teclado", async () => {
  const onChange = vi.fn();
  render(
    <ComparePicker
      value="nov"
      onChange={onChange}
      options={[{ value: "nov", label: "novembro" }, { value: "avg", label: "média de 6 meses" }]}
    />
  );
  const trigger = screen.getByRole("button", { name: /Comparar com\s*novembro/ });
  fireEvent.keyDown(trigger, { key: "Enter" });
  expect(await screen.findByRole("menuitemradio", { name: "novembro" })).toBeChecked();
  fireEvent.click(screen.getByRole("menuitemradio", { name: "média de 6 meses" }));
  expect(onChange).toHaveBeenCalledWith("avg");
});

describe("ListRow", () => {
  it("vira link, botão ou linha parada", () => {
    const onClick = vi.fn();
    render(
      <List>
        <ListRow title="Internet" description="Fixa" href="/bills" value="119,90" />
        <ListRow title="Academia" onClick={onClick} />
        <ListRow title="Aluguel" actions={<button type="button">Pausar</button>} />
      </List>
    );
    expect(screen.getByRole("link", { name: /Internet/ })).toHaveAttribute("href", "/bills");
    fireEvent.click(screen.getByRole("button", { name: "Academia" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Pausar" })).toBeInTheDocument();
  });
});

describe("ComparisonList", () => {
  const items = [
    { id: "a", name: "Moradia", value: 800, previous: 1000 },
    { id: "b", name: "Lazer", value: 200, previous: null },
    { id: "c", name: "Sem categoria", value: 100, note: "Revisar 3 lançamentos" },
  ];
  const widths = () =>
    screen.getAllByTestId("comparison-bar-value").map((bar) => bar.style.width);

  it("põe as barras na mesma escala, contando os dois períodos", () => {
    render(<ComparisonList items={items} previousLabel="novembro até o dia 23" />);
    expect(widths()).toEqual(["80%", "20%"]);
    expect(screen.getByTestId("comparison-bar-previous").style.left).toBe("100%");
    const [moradia, lazer, semCategoria] = screen.getAllByRole("listitem");
    expect(text(moradia)).toContain("− 200,00");
    expect(moradia).toHaveTextContent("73%");
    expect(moradia).toHaveTextContent(/novembro até o dia 23: R\$\s1\.000,00/);
    expect(lazer).toHaveTextContent("novo");
    expect(semCategoria).toHaveTextContent("Revisar 3 lançamentos");
  });

  it("sem comparação, ignora o período anterior", () => {
    render(<ComparisonList items={items} total={2000} />);
    expect(widths()).toEqual(["100%", "25%"]);
    expect(screen.queryByTestId("comparison-bar-previous")).toBeNull();
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("40%");
  });

  it("abre o item por link ou por função", () => {
    const onSelect = vi.fn();
    render(<ComparisonList items={[{ ...items[0], href: "/transactions" }, items[1]]} onSelect={onSelect} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/transactions");
    fireEvent.click(screen.getByRole("button"));
    expect(onSelect).toHaveBeenCalledWith("b");
  });

  it("aceita lista vazia, zero e estorno maior que o gasto", () => {
    const { rerender } = render(<ComparisonList items={[]} />);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    rerender(<ComparisonList items={[{ id: "a", name: "Compras", value: -50 }, { id: "b", name: "Lazer", value: 0 }]} />);
    expect(widths()).toEqual(["0%", "0%"]);
  });

  it("não deixa a barra passar da trilha", () => {
    render(<ComparisonBar value={150} max={100} />);
    expect(widths()).toEqual(["100%"]);
  });

  it("mostra a quantidade e o texto de igualdade, e tira o percentual quando pedido", () => {
    const item = { id: "a", name: "Moradia", value: 100, previous: 100, count: 7 };
    const { rerender } = render(
      <ComparisonList items={[item]} previousLabel="novembro" countLabel="Lançamentos" sameLabel="igual" />
    );
    expect(screen.getByRole("listitem")).toHaveTextContent(/7100%igual/);
    rerender(<ComparisonList items={[item]} previousLabel="novembro" showShare={false} />);
    expect(screen.getByRole("listitem")).not.toHaveTextContent("%");
  });
});

describe("MonthlyBars", () => {
  const months = [
    { month: 11, year: 2026, value: 1000 },
    { month: 12, year: 2026, value: 500 },
  ];

  it("destaca o mês selecionado e avisa a escolha", () => {
    const onSelect = vi.fn();
    render(<MonthlyBars months={months} selected={{ month: 12, year: 2026 }} onSelect={onSelect} />);
    expect(screen.getByRole("button", { name: /dezembro de 2026: R\$\s500,00/, pressed: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /novembro/, pressed: false }));
    expect(onSelect).toHaveBeenCalledWith({ month: 11, year: 2026 });
  });

  it("sem seleção, descreve cada mês em texto", () => {
    render(<MonthlyBars months={months} selected={{ month: 12, year: 2026 }} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(within(screen.getByRole("list", { name: "Gasto por mês" })).getByText(/novembro de 2026: R\$\s1\.000,00/)).toBeInTheDocument();
  });
});

it("MonthlyBars escreve o valor curto sobre cada barra", () => {
  const values = [842, 8512, 138405, 999_700, 0].map((value, index) => ({ month: index + 1, year: 2026, value }));
  render(<MonthlyBars showValues months={values} selected={{ month: 1, year: 2026 }} />);
  ["842", "8,5 mil", "138 mil", "1,0 mi"].forEach((label) => expect(screen.getByText(label)).toBeInTheDocument());
});

describe("eixos do gráfico acumulado", () => {
  it("arredonda o topo", () => {
    expect(axisStep(9870)).toBe(5000);
    expect(axisStep(10870)).toBe(7500);
    expect(axisStep(0)).toBe(1);
    expect(axisStep(130)).toBe(75);
  });

  it("troca os dias vizinhos por hoje", () => {
    expect(axisDays(31, 23)).toEqual([1, 8, 15, 23, 31]);
    expect(axisDays(30)).toEqual([1, 8, 15, 22, 30]);
    expect(axisDays(31, 2)).toEqual([2, 8, 15, 22, 31]);
  });
});

it("DetailPanel tem nome, descrição e fecha com Esc ou pelo botão", () => {
  const onOpenChange = vi.fn();
  render(
    <DetailPanel open onOpenChange={onOpenChange} title="Mercado Aurora" description="18 de dezembro" footer={<button>Corrigir</button>}>
      conteúdo
    </DetailPanel>
  );
  const dialog = screen.getByRole("dialog", { name: "Mercado Aurora" });
  expect(dialog).toHaveAccessibleDescription("18 de dezembro");
  fireEvent.keyDown(dialog, { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(onOpenChange.mock.calls).toEqual([[false], [false]]);
});

it("SegmentedControl é um grupo de rádio com nome", () => {
  const onChange = vi.fn();
  render(
    <SegmentedControl
      label="Agrupar por"
      value="categoria"
      onChange={onChange}
      options={[{ value: "categoria", label: "Categoria" }, { value: "conta", label: "Conta" }]}
    />
  );
  expect(screen.getByRole("group", { name: "Agrupar por" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Categoria" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "Conta" }));
  expect(onChange).toHaveBeenCalledWith("conta");
});

it("EmptyState mostra frase e próximo passo", () => {
  render(<EmptyState title="Nada por aqui" description="Conecte um banco." action={<button>Conectar</button>} />);
  expect(screen.getByText("Nada por aqui")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Conectar" })).toBeInTheDocument();
});

describe("CategoryIcon", () => {
  it("usa o ícone salvo antes do nome, e ignora acentos", () => {
    expect(categoryIconFor("Qualquer", "car")).toBe(categoryIconFor("Transporte"));
    expect(categoryIconFor("ALIMENTAÇÃO")).toBe(categoryIconFor("Restaurantes"));
    expect(categoryIconFor(null)).toBe(categoryIconFor("Sem categoria"));
  });

  it("é decorativo", () => {
    const { container } = render(<CategoryIcon name="Lazer" />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});

it("DetailPanel devolve o foco a quem o abriu", async () => {
  function Example() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Abrir</button>
        <DetailPanel open={open} onOpenChange={setOpen} title="Detalhe">conteúdo</DetailPanel>
      </>
    );
  }
  render(<Example />);
  const opener = screen.getByRole("button", { name: "Abrir" });
  opener.focus();
  fireEvent.click(opener);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(opener).toHaveFocus());
});
