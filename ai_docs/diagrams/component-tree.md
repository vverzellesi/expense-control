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
        MH["MobileHeader"]
        SB["Sidebar"]
        MAIN["main > children"]
    end

    SB --> SSW["SpaceSwitcher"]
    SB --> PI["PendingInvites"]
    SB --> NAV["Grupos: Visão geral, Compromissos, Planejamento, Movimentações"]
    SB --> UTIL["Rodapé: Importar, Categorias, Lixeira, Configurações, Ajuda, Reportar bug"]
    SB --> TT["ThemeToggle"]
    SB --> BRM["BugReportModal"]
    SB --> OBM["OnboardingModal"]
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

    subgraph DASH["Dashboard"]
        D["Dashboard"]
        D --> FHS["FinancialHealthSection"]
        FHS --> MC["MetricCard"]
        D --> CPie["CategoryPieChart"]
        D --> MBar["MonthlyBarChart"]
        D --> OM["OnboardingModal"]
        D --> IDC["InvestmentDashboardCard"]
        IDC --> IPie["InvestmentPieChart"]
    end

    subgraph TRANS["Transactions"]
        TP["TransactionsPage"]
        TP --> TF["TransactionForm"]
        TP --> DRP["DateRangePicker"]
        TP --> FD["FilterDrawer"]
    end

    subgraph INV["Investments"]
        IP["InvestmentsPage"]
        IP --> IC["InvestmentCard"]
        IC --> ICB["InvestmentCategoryBadge"]
        IP --> IF["InvestmentForm"]
        IDP["InvestmentDetailPage"]
        IDP --> ICB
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

    subgraph REPORTS["Reports"]
        RP["ReportsPage"]
        RP --> OT["OverviewTab"]
        OT --> CPie2["CategoryPieChart"]
        OT --> MBar2["MonthlyBarChart"]
        RP --> AET["AnnualEvolutionTab"]
        AET --> ACC["AnnualComparisonChart"]
        RP --> ORT["OriginsTab"]
        ORT --> OPC["OriginsPieChart"]
        RP --> IT["InstallmentsTab"]
        IT --> ITC["InstallmentTimelineChart"]
        RP --> CTT["CategoryTrendsTab"]
        CTT --> CTLC["CategoryTrendLineChart"]
        RP --> ST["SavingsTab"]
        ST --> SHC["SavingsHistoryChart"]
        RP --> FVT["FixedVariableTab"]
        FVT --> FVC["FixedVariableChart"]
        RP --> CHT["CalendarHeatmapTab"]
        CHT --> CH["CalendarHeatmap"]
        RP --> IVT["InvestmentsTab"]
        IVT --> IEC["InvestmentEvolutionChart"]
        IVT --> IPie2["InvestmentPieChart"]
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
        BP --> BPM["BillPaymentModal"]
    end

    subgraph PROJ["Projection"]
        PP["ProjectionPage"]
        PP --> PC["ProjectionChart"]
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
        CRD["Card"]
        MCD["MetricCard"]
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

## Base visual

Os tokens ficam em `src/app/globals.css` (valores claros em `:root` e escuros em `.dark`) e são expostos em `tailwind.config.ts`. Telas autenticadas não usam cores fixas do Tailwind, como `text-gray-500`.

| Uso | Classes |
|---|---|
| Superfícies | `bg-background`, `bg-card`, `bg-popover`, `bg-muted` |
| Texto | `text-foreground`, `text-muted-foreground` |
| Marca e ação principal | `primary`, `primary-soft` |
| Entrada ou resultado bom | `positive`, `positive-soft` |
| Atenção | `warning`, `warning-soft` |
| Problema ou exclusão | `destructive`, `destructive-soft` |
| Hierarquia | `page-title`, `section-title`, `metric-label`, `metric-value` |
| Séries de gráfico | `hsl(var(--chart-income))`, `--chart-expense`, `--chart-balance`, `--chart-fixed`, `--chart-installment`, `--chart-variable`, `--chart-warning` |

Gasto comum usa `text-foreground`. Grade, eixos, legenda e tooltip dos gráficos já seguem o tema por regras globais. Para indicadores, use `MetricCard`, que ajusta o tamanho do valor à largura do cartão.

O tema é salvo no `localStorage` em `mypocket-theme`. Um script no `<head>` aplica a classe antes da primeira pintura. A página pública e `/auth/*` ficam sempre claras.

## Resumo

Hierarquia completa dos componentes React. O root layout envolve tudo em SessionProvider > AppLayout > Toaster. AppLayout renderiza Sidebar + MobileHeader para rotas autenticadas. No celular, a Sidebar abre em um Dialog, com os mesmos grupos. A Sidebar inclui SpaceSwitcher (alternância entre contexto pessoal e espaço compartilhado) e PendingInvites (notificação de convites pendentes). Páginas complexas (Dashboard, Reports, Simulador) compõem feature components específicos, enquanto páginas simples (Categories, Settings, Trash) usam apenas UI primitives diretamente. A seção Spaces adiciona SpaceSettingsPage com gerenciamento de membros e convites.
