# Component Tree - Hierarquia de Componentes React

## Layout Root

```mermaid
flowchart TB
    subgraph ROOT["Root Layout"]
        HTML["html/body"]
        SP["SessionProvider"]
        AL["AppLayout"]
        T["Toaster"]
        TS["ThemeSync"]
        HTML --> TS
        HTML --> SP --> AL
        SP --> T
    end

    AL -->|"/ ou /auth/*"| NOCHROME["Children sem chrome"]
    AL -->|"outras rotas"| SHELL

    subgraph SHELL["App Shell"]
        NAV["AppNavigation"]
        AL --> FV["FinancialViews · mês, caixa e faturas"]
        SN["SectionNav: telas do destino atual"]
        MAIN["main > children"]
    end

    NAV -->|"computador"| SB["Sidebar"]
    NAV -->|"celular"| BN["BottomNav"]
    NAV --> OBM["OnboardingModal"]
    NAV --> BRM["BugReportModal"]
    SB --> SSW["SpaceSwitcher"]
    SB --> PI["PendingInvites"]
    SB --> PM["ProfileMenu: tema, ajuda, relatar erro, sair"]
    BN --> MORE["Mais (DetailPanel)"]
    MORE --> SSW
    MORE --> PI
    MORE --> TT["ThemeToggle"]
    OBM --> OBS["OnboardingSlide"]
    OBM --> OBD["OnboardingDots"]
```

## Paginas e seus Componentes

```mermaid
flowchart TB
    subgraph LANDING["/ Landing Page"]
        LP["LandingPage"]
        LP --> LN["LandingNav"]
        LP --> HS["HeroSection"]
        LP --> FC["FeatureCategories"]
        LP --> HW["HowItWorks"]
        LP --> BN["Benefits"]
        LP --> FAQ["FAQ"]
        LP --> CTA["FinalCTA"]
        LP --> LF["LandingFooter"]
    end

    subgraph DASH["Visão do mês (/dashboard)"]
        D["Dashboard"]
        D --> OM["OnboardingModal"]
        D --> MOP["MonthOverviewPage"]
        MOP --> PPK["PeriodPicker"]
        MOP --> MSU["MonthSummary"]
        MSU --> CLC["CumulativeLineChart"]
        MOP --> MEND["MonthEnd: até o fim do mês, só no mês atual"]
        MOP --> CAL2["CategoryList"]
        CAL2 --> CL["ComparisonList"]
        MOP --> MER["MerchantList"]
        MOP --> ALR["AlertList: alertas e compromissos em revisão"]
        MOP --> MD["MonthDetails: divisão do gasto e receitas"]
        MOP --> MEX["MonthExtras: fechado, busca ao abrir"]
        MEX --> ISP["IncomeSplit"]
        MEX --> IDC["InvestmentDashboardCard"]
        MOP --> MCK["MonthCheck: conferência do cálculo, fechada"]
        MCK --> PT["PurchaseTrail"] --> DP["DetailPanel"]
    end

    subgraph TRANS["Transactions"]
        TP["TransactionsPage"]
        TP --> PPK["PeriodPicker"]
        TP --> FBR["FilterBar e FilterTags"]
        TP --> SGC["SegmentedControl: Todo o histórico ou Só o mês"]
        TP --> HSU["HistorySummary: total da busca e MonthlyBars"]
        TP --> MFL["MoreFilters (DetailPanel)"]
        TP --> TLI["TransactionList: por dia, ou por mês na busca"]
        TP --> CPK["CategoryPicker"]
        TP --> TPN["TransactionPanel (DetailPanel)"]
        TP --> TF["TransactionForm"]
    end

    subgraph COMMIT["Compromissos"]
        CMP["CommitmentsPage"]
        CMP --> CMH["CommitmentsHero"]
        CMH --> MBC["MonthlyBars com showValues"]
        CMP --> CML["CommitmentList: Todos, Fixas, Assinaturas, Parcelas"]
        CML --> CMR["CommitmentRow"]
        CMP --> CMA["CommitmentsAside: para conferir (parece já pago primeiro, depois por impacto), por tipo, terminam primeiro"]
        CMP --> CMN["CalculationNotes: regras e faturas no caixa"]
        CMP --> CMD["CommitmentDetail (DetailPanel)"]
        CMP --> CMM["ManageMenu: /recurring e /installments"]
    end

    subgraph INV["Investments"]
        IP["InvestmentsPage"]
        IP --> IC["InvestmentCard"]
        IP --> IF["InvestmentForm"]
        IDP["InvestmentDetailPage"]
        IDP --> ICB["InvestmentCategoryBadge"]
    end

    subgraph SIM["Simulador"]
        SP2["SimuladorPage"]
        SP2 --> SF["SimulationForm"]
        SP2 --> SC["SimulationChips"]
        SP2 --> ISC["ImpactSummaryCards"]
        SP2 --> ICH["ImpactChart"]
        SP2 --> SCO["ScenarioComparison"]
        SP2 --> RPD["RegisterPurchaseDialog"]
        SP2 --> SA["SimulatorActions"]
    end

    subgraph SPENDING["Explorar gastos"]
        ES["ExploreSpending"]
        ES --> SPH["SpendingHeader: trilha, mês ou setas de 12 meses e ano"]
        ES --> SPN["SpendingControls: Mês, 12 meses, Ano e Resumo ou Calendário"]
        ES --> SCAL["SpendingCalendar (display=calendar)"]
        SCAL --> CFI["CalendarFilters"]
        SCAL --> MGR["MonthGrid: um mês, com valor por dia"]
        SCAL --> YGR["YearGrid: 12 meses ou ano"]
        SCAL --> DDE["DayDetail e TopDays"]
        SCAL --> TRE["Trends: média por dia da semana"]
        SCAL --> TPA
        SCAL --> CCD
        ES --> SHR["SpendingHero"]
        SHR --> MB3["MonthlyBars"]
        SHR --> BN108["BillNotes: uma linha de ajustes de fatura"]
        ES --> CL5["ComparisonList"]
        ES --> SIT["SpendingItems"]
        ES --> TPA["TransactionPanel (DetailPanel)"]
        ES --> CCD["CorrectCategoryDialog"]
    end

    subgraph REPORTS["Outros relatórios"]
        RP["ReportsPage"]
        RP --> SPH2["SpendingHeader"]
        RP --> OT["OverviewTab"]
        OT --> CL2["ComparisonList"]
        OT --> MBar2["MonthlyBarChart"]
        RP --> AET["AnnualEvolutionTab"]
        AET --> ACC["AnnualComparisonChart"]
        OT --> RBM108["ReportBillMarkers"]
        AET --> RBM108
        RBM108 --> BM108
        RP --> ORT["OriginsTab"]
        ORT --> CL3["ComparisonList"]
        RP --> IT["InstallmentsTab"]
        IT --> ITC["InstallmentTimelineChart"]
        RP --> CTT["CategoryTrendsTab"]
        CTT --> CTLC["CategoryTrendLineChart"]
        RP --> ST["SavingsTab"]
        ST --> SHC["SavingsHistoryChart"]
        RP --> FVT["FixedVariableTab"]
        FVT --> FVC["FixedVariableChart"]
        RP --> IVT["InvestmentsTab"]
        IVT --> IEC["InvestmentEvolutionChart"]
        IVT --> CL4["ComparisonList"]
        RP --> NWT["NetWorthTab"]
        NWT --> NWC["NetWorthChart"]
        RP --> RGT["RecurringGrowthTab"]
        RGT --> RGC["RecurringGrowthChart"]
    end

    subgraph SPACES["Spaces"]
        SSP["SpaceSettingsPage"]
        SSP --> MI["MembersList"]
        SSP --> INV2["InvitesList"]
        SSP --> IG["InviteGenerator"]
    end

    subgraph BILLS["Bills"]
        BP["BillsPage"]
        BP --> CO["CardsOverview · cartões em uso e Outros cartões"]
        BP --> SV["StatementView"]
        SV --> BC["BillComposition · tipos e parcelas"]
        SV --> BI["BillItems · por tipo ou categoria, 8 por grupo"]
        BI --> DP
        SV --> EP["EndingPurchases · parcelas encerradas"]
        SV --> BF["BillForecast · próximos vencimentos"]
        BP --> MAC["MoreAboutCards · recolhido"]
        MAC --> CHS["CardHealthSection: endividamento e nota dos cartões"]
        MAC --> CR["CardRates · taxas"]
        BP --> PDF["StatementDocumentSummary · leitura local, recolhida"]
    end

    subgraph CASH["Fluxo de caixa (/caixa)"]
        CP["CashFlowPage"] --> CF["CashFlow"]
        CF --> CFS["Summary · diferença, entrou e saiu"]
        CF --> CFM["Movements · por dia ou maiores valores"]
        CF --> CFC["Checks · fora dos totais, diferença com o gasto, contas sem extrato"]
        CF --> DP
    end

    subgraph PROJ["Projection"]
        PP["ProjectionPage"]
        PP --> PH["Sobra estimada do próximo mês, com a conta em uma frase"]
        PP --> PT["Mês a mês: renda, fixas, parcelas, dia a dia e sobra"]
        PP --> PE["Parcelamentos que terminam"]
        PP --> PA["Mês atual, com o que já foi lançado"]
        PP --> PN["Como a conta é feita"]
    end
```

## UI Primitives (Radix-based)

```mermaid
flowchart LR
    subgraph UI["src/components/ui/"]
        BTN["Button"]
        INP["Input"]
        LBL["Label"]
        SEL["Select"]
        DLG["Dialog"]
        ADLG["AlertDialog"]
        CRD["Card: só para o que flutua ou se move inteiro"]
        SEC["Section: seção sem moldura"]
        STA["StatGroup e Stat: números de apoio"]
        BDG["Badge"]
        PRG["Progress"]
        SWT["Switch"]
        TBL["Table"]
        TABS["Tabs"]
        POP["Popover"]
        CAL["Calendar"]
        CHK["Checkbox"]
        ACC["Accordion"]
        TST["Toast/Toaster"]
    end
```

## Navegação

Os destinos ficam em `src/components/navigation/destinations.ts`. Cada um lista em `pages` as telas de hoje que reúne: a primeira é a que o menu abre, e as demais aparecem em `SectionNav` e em "Mais".

| Destino | Abre hoje | Também reúne |
|---|---|---|
| Visão do mês | `/dashboard` | `/caixa` |
| Explorar gastos | `/gastos` | `/reports`, aberta por "Outros relatórios" no fim da tela |
| Transações | `/transactions` | |
| Compromissos | `/compromissos` | `/recurring` e `/installments`, abertas por Gerenciar |
| Faturas | `/bills` | `/cartoes`, que redireciona para `/bills` |
| Planejamento | `/projection` | `/simulador` |
| Investimentos | `/investments` | |
| Configurações | `/settings` | `/categories`, `/import`, `/trash` |

Quem criar uma tela nova troca `pages` do destino e cuida do redirecionamento da rota antiga. O teste `navigation.test.tsx` falha se alguma rota deixar de ser alcançável.

O contador de Transações vem de `useReviewCount`, com os gastos do mês sem categoria. Ele não faz polling, para o banco poder suspender.

### Visão do mês

Os componentes ficam em `src/components/month-overview/` e as regras de exibição, sem React, em `view.ts`. O mês fica no endereço (`month` e `year`).

Ordem da tela: resumo, "Até o fim do mês" (só no mês atual), "Para onde foi" ao lado de "Maiores estabelecimentos", "Vale conferir", divisão do gasto e receitas, "Mais sobre o mês" e "Conferência do cálculo". Links do resumo para `#gastos-provisorios`, `#resultado-periodo`, `#ajustes-fatura` e `#lancamentos-futuros` abrem a conferência. `ForecastReview` continua em uso em Compromissos.

| Busca | Quando | Para |
|---|---|---|
| `/api/spending/month` | Sempre | Número, frase, gráfico, listas, alertas e conferência |
| `/api/commitments` | Mês atual | "Ainda vence no mês", estimativa e duplicidade em "Vale conferir" |
| `/api/bills/statements` sem `origin` | Mês atual | Fatura do cartão em uso. Vencida, paga ou ausente, busca a do mês seguinte com o mesmo `origin` |
| `/api/purchase-trail` | Ao abrir "Acompanhar uma compra" | Compras com fatura identificada |
| `/api/summary` e `/api/insights/*` | Ao abrir "Mais sobre o mês" | Orçamentos, meta, divisão da renda, saúde financeira e parcelas |

## Base visual

Os tokens ficam em `src/app/globals.css` (`:root` e `.dark`) e são expostos em `tailwind.config.ts`. Telas autenticadas não usam cores fixas do Tailwind.

| Uso | Classes |
|---|---|
| Página, menu e o que flutua | `bg-background`, `bg-sidebar`, `bg-popover` com `shadow-float` |
| Texto | `text-foreground`, `text-muted-foreground` |
| Período atual, comparado e trilha | `chart-current`, `chart-compare`, `chart-track` |
| Ação principal e foco | `primary`, `ring` |
| Entrada na lista | `positive` |
| Algo a resolver | `warning` |
| Vencido, falha, erro e exclusão | `destructive` |
| Títulos | `page-title`, `section-title` |

Gasto, saldo e percentual comprometido usam `text-foreground`, inclusive quando sobem ou ficam negativos. A cor cadastrada da categoria aparece só na tela Categorias.

O tema é salvo no `localStorage` em `mypocket-theme`. Um script no `<head>` aplica a classe antes da primeira pintura. A página pública e `/auth/*` ficam sempre claras.

## Componentes comuns

Importe de `@/components/common`. Nenhum busca dados: valores chegam prontos por props, em reais, e meses usam `{ month: 1 a 12, year }`.

| Componente | Para que serve | Props principais |
|---|---|---|
| `PeriodPicker` | Mês com setas e grade | `value`, `onChange`, `min`, `max`, `asTitle` |
| `ComparePicker` | "Comparar com novembro" | `options`, `value`, `onChange` |
| `Money` | Valor com "R$" e centavos em cinza | `value`, `size` (`inline`, `detail`, `hero`), `currency`, `sign` |
| `List` e `ListRow` | Linhas separadas por 1 px | `title`, `description`, `leading`, `value`, `valueDescription`, `href` ou `onClick`, `actions` |
| `ComparisonList` | Lista com barras na mesma escala, no lugar da rosca | `items`, `previousLabel`, `differenceLabel`, `total`, `countLabel`, `sameLabel`, `showShare`, `onSelect` |
| `ComparisonBar` | Uma barra solta, com marca do período anterior | `value`, `max`, `previous` |
| `CumulativeLineChart` | Acumulado de dois períodos | `current`, `previous`, `projected`, `days`, `inProgress`, `summary` |
| `MonthlyBars` | Uma barra por mês, com o selecionado em verde | `months`, `selected`, `onSelect`, `showValues`, `renderMarker` |
| `DetailPanel` | Detalhe à direita no computador e de baixo no celular | `open`, `onOpenChange`, `title`, `description`, `footer` |
| `SegmentedControl` | Escolha única entre poucas opções | `label`, `options`, `value`, `onChange` |
| `EmptyState` | Frase e próximo passo | `title`, `description`, `action` |
| `CategoryIcon` | Ícone cinza da categoria | `name`, `icon` |

- `ComparisonList` só compara quando recebe `previousLabel`. Escreva nele a janela exata, como "novembro até o dia 23". Item com `previous` nulo mostra "novo", e `note` troca a barra por um aviso, como "Revisar 3 lançamentos".
- `ComparisonList` e `MonthlyBars` mantêm a ordem recebida.
- `CumulativeLineChart` recebe totais já acumulados, com o dia 1 na posição 0. `current` termina em hoje, `previous` vai até o fim do mês e `projected` começa no dia seguinte ao último de `current`. Em mês fechado, passe `inProgress={false}`.
- Em listas, use `<Money currency={false} />` e escreva "Valor (R$)" no título da coluna. Em entradas, some `sign="always"` e `text-positive`.

```tsx
<ComparisonList
  previousLabel="novembro até o dia 23"
  differenceLabel="Contra nov."
  items={[
    {
      id: "mercado",
      name: "Mercado",
      value: 1486.3,
      previous: 1312.8,
      icon: <CategoryIcon name="Mercado" />,
      href: "/transactions?categoryId=mercado",
    },
  ]}
/>
```

## Explorar gastos

Fica em `src/components/spending`. O endereço guarda todo o estado, lido por `parseView` e montado por `viewHref` (`view.ts`). Use `viewHref` ou os mesmos parâmetros para criar links.

| Parâmetro | Efeito |
|---|---|
| `month` e `year` | Mês. Sem eles, o atual |
| `span=12m` ou `span=year` | Os 12 meses que terminam no mês ou o ano do mês, até hoje. Sem ele, o mês |
| `categoryId` | Detalhe da categoria. `uncategorized` para o que não tem categoria |
| `merchant` | Detalhe do estabelecimento, com o nome normalizado da API. Combina com `categoryId` |
| `level=merchant` | Lista agrupada por estabelecimento |
| `transactionId` | Lançamento aberto no painel |

### Calendário

Fica em `src/components/spending-calendar`, no mesmo endereço, com `display=calendar`. Aceita `month`, `year`, `span`, `categoryId`, `merchant` e `transactionId`, e mais:

| Parâmetro | Efeito |
|---|---|
| `origin` | Só uma conta |
| `everyday=true` | Só o gasto do dia a dia (segmento `current` de `spending.ts`), sem fixos, parcelas antigas e juros. Tira também os pagamentos de fixa sem vínculo (`src/lib/spending-views/fixed-payments.ts`) |
| `day` | Dia aberto, dentro do mês |

Os dados vêm de `/api/spending/calendar` (`src/lib/spending-views/daily.ts`), com o mesmo total de `/api/spending/explore`. As médias dividem pelos dias já passados desde o primeiro lançamento. As cores são quartis dos dias com gasto, contando os três meses anteriores quando o recorte é um mês, para um valor muito alto não apagar os outros. Em 12 meses e ano, cada mês abre o próprio calendário.

### Resumo da tela

No mês em andamento, total, linhas e barra param em hoje, e o que já está gravado para depois aparece à parte. Em 12 meses e ano, as barras são os meses do recorte e somam o total. A comparação só aparece quando o primeiro lançamento do espaço vem antes do período anterior (`period.comparable` em `/api/spending/explore`); sem isso, a tela diz por quê. Os ajustes de fatura ficam numa linha abaixo das barras (`BillNotes`), e os relatórios continuam com `BillMarker`.

Visão do mês e Explorar gastos mostram os mesmos nomes e a mesma contagem a revisar:
- O nome de estabelecimento vem de `merchantNames` (`src/lib/spending-views/merchant-name.ts`), usado por `month.ts`, `alerts.ts` e `explore.ts` (campo `label` das linhas, `merchantName` das compras e do filtro). Ele tira "Pagamento Boleto", "Pix enviado para" e similares. O lançamento individual continua com `merchantLabel` e o prefixo. Chaves e links seguem com `normalizeMerchant`.
- "Sem categoria" usa `useReviewCounts` (`src/components/transactions/review-counts.tsx`), com `/api/transactions/count` e `excludePendingUnnamed`, a mesma regra do menu. O que espera o nome do banco aparece em cinza e, sem nada para categorizar, a linha não pede revisão. A correção de categoria usa `PUT /api/transactions/[id]` e, se a pessoa pedir e confirmar, `/api/rules`.

## Transações

A tela fica em `src/app/transactions/page.tsx` e os componentes em `src/components/transactions/`.

- O estado dos filtros é o endereço. `filters.ts` lê e escreve `categoryId`, `type`, `origin`, `isFixed`, `isInstallment`, `month`, `year`, `startDate`, `endDate`, `search`, `scope`, `tag`, `minAmount` e `maxAmount`. `new=true` abre o formulário.
- Com `search`, a busca cobre todo o histórico até hoje: a tela manda `search` e `until` para `GET /api/transactions`, que lê só id e descrição dos lançamentos visíveis, casa sem acento e sem maiúsculas, também pelo nome legível (`src/lib/transaction-search.ts`), e devolve só os que casaram. `scope=period` volta ao mês ou ao intervalo, onde a busca roda na lista já carregada.
- Compra provisória do cartão sem nome (`awaitsBankName` em `ledger.ts`) aparece como pendente do banco e fica fora da revisão.
- `categoryId=uncategorized` liga a revisão: cada linha traz as categorias mais prováveis, calculadas em `ledger.ts` a partir dos últimos três meses.
- `useTransactions` troca a categoria na tela antes de gravar e desfaz se a gravação falhar.
- Cada dia usa `content-visibility: auto`, então os dias fora da tela não são desenhados.

## Resumo

Hierarquia completa dos componentes React. O root layout envolve tudo em SessionProvider > AppLayout > Toaster. AppLayout renderiza AppNavigation e SectionNav para rotas autenticadas. SpaceSwitcher alterna entre conta pessoal e espaço compartilhado, e PendingInvites avisa sobre convites, tanto no menu lateral quanto em "Mais". Páginas complexas (Visão do mês, Reports, Simulador) compõem feature components específicos, enquanto páginas simples (Categories, Settings, Trash) usam apenas UI primitives diretamente. A seção Spaces adiciona SpaceSettingsPage com gerenciamento de membros e convites.
