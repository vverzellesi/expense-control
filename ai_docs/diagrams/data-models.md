# Data Models - Diagrama ER

```mermaid
erDiagram
    User ||--o{ Account : has
    User ||--o{ Session : has
    User ||--o{ Transaction : owns
    User ||--o{ Category : owns
    User ||--o{ RecurringExpense : owns
    User ||--o{ Installment : owns
    User ||--o{ Origin : owns
    User ||--o{ Budget : owns
    User ||--o{ CategoryRule : owns
    User ||--o{ Settings : owns
    User ||--o{ SavingsHistory : owns
    User ||--o{ InvestmentCategory : owns
    User ||--o{ Investment : owns
    User ||--o{ InvestmentSnapshot : owns
    User ||--o{ BillPayment : owns
    User ||--o{ Simulation : owns
    User ||--o{ Space : creates
    User ||--o{ SpaceMember : "member of"

    Space ||--o{ SpaceMember : has
    Space ||--o{ SpaceInvite : has
    Space ||--o{ Transaction : contains
    Space ||--o{ Category : contains
    Space ||--o{ Origin : contains
    Space ||--o{ Budget : contains
    Space ||--o{ CategoryRule : contains
    Space ||--o{ RecurringExpense : contains
    Space ||--o{ Installment : contains
    Space ||--o{ Investment : contains
    Space ||--o{ InvestmentCategory : contains

    Category ||--o{ Transaction : categorizes
    Category ||--o{ Budget : limits
    Category ||--o{ CategoryRule : "matched by"
    Category ||--o{ RecurringExpense : categorizes
    Category ||--o{ Simulation : categorizes

    Installment ||--o{ Transaction : groups
    Installment ||--o| BillPayment : "financed by"

    RecurringExpense ||--o{ Transaction : generates

    InvestmentCategory ||--o{ Investment : classifies
    Investment ||--o{ InvestmentTransaction : tracks

    InvestmentTransaction ||--o| Transaction : "linked to"

    User ||--o{ PluggyAccountLink : owns
    User ||--o{ PluggySyncRun : runs
    User ||--o| PluggySyncLease : holds
    Origin ||--o{ PluggyAccountLink : "synced by"
    PluggyAccountLink ||--o| PluggyAccountLink : replaces
    PluggyAccountLink ||--o{ PluggyTransactionLink : records
    Transaction ||--o{ PluggyTransactionLink : "linked from"

    User {
        string id PK
        string name
        string email UK
        string hashedPassword
        datetime createdAt
        datetime updatedAt
    }

    Transaction {
        string id PK
        string description
        float amount
        datetime date
        string type "INCOME | EXPENSE"
        string origin
        string categoryId FK
        boolean isFixed
        boolean isInstallment
        string installmentId FK
        int currentInstallment
        string recurringExpenseId FK
        string tags "JSON array"
        datetime deletedAt "soft delete"
        string userId FK
        string spaceId FK "opcional"
        string categorySource "rule | ai | manual; null = legado"
    }

    Category {
        string id PK
        string name
        string color
        string icon
        string userId FK
    }

    RecurringExpense {
        string id PK
        string description
        float defaultAmount
        int dayOfMonth
        string type "INCOME | EXPENSE"
        string origin
        string categoryId FK
        boolean isActive
        boolean autoGenerate
        string userId FK
    }

    Installment {
        string id PK
        string description
        float totalAmount
        int totalInstallments
        float installmentAmount
        datetime startDate
        string origin
        string userId FK
    }

    Budget {
        string id PK
        string categoryId FK
        float amount
        boolean isActive
        string userId FK
    }

    CategoryRule {
        string id PK
        string keyword
        string categoryId FK
        string userId FK
    }

    Origin {
        string id PK
        string name
        int billingCycleDay
        int dueDateDay
        string spaceId FK
        string userId FK
    }

    Investment {
        string id PK
        string name
        string description
        string categoryId FK
        float currentValue
        float totalInvested
        float totalWithdrawn
        float goalAmount
        string broker
        string userId FK
    }

    InvestmentCategory {
        string id PK
        string name
        string color
        string icon
        boolean isDefault
        string userId FK
    }

    InvestmentTransaction {
        string id PK
        string investmentId FK
        string type "DEPOSIT | WITHDRAWAL"
        float amount
        datetime date
        string notes
        string linkedTransactionId FK
    }

    InvestmentSnapshot {
        string id PK
        int month
        int year
        float totalValue
        float totalInvested
        float totalWithdrawn
        string userId FK
    }

    BillPayment {
        string id PK
        int billMonth
        int billYear
        string origin
        float totalBillAmount
        float amountPaid
        float amountCarried
        string paymentType "PARTIAL | FINANCED"
        string installmentId FK
        float interestRate
        float interestAmount
        string userId FK
    }

    Simulation {
        string id PK
        string description
        float totalAmount
        int totalInstallments
        string categoryId FK
        boolean isActive
        string userId FK
    }

    SavingsHistory {
        string id PK
        int month
        int year
        float goal
        float actual
        boolean isAchieved
        float percentage
        string userId FK
    }

    Settings {
        string id PK
        string key
        string value
        string userId FK
    }

    Account {
        string id PK
        string userId FK
        string type
        string provider
        string providerAccountId
    }

    Session {
        string id PK
        string sessionToken UK
        string userId FK
        datetime expires
    }

    Space {
        string id PK
        string name
        string createdBy FK
        datetime createdAt
        datetime updatedAt
    }

    SpaceMember {
        string id PK
        string spaceId FK
        string userId FK
        SpaceRole role "ADMIN | MEMBER | LIMITED"
        datetime joinedAt
    }

    SpaceInvite {
        string id PK
        string spaceId FK
        string email
        string code UK
        SpaceRole role "ADMIN | MEMBER | LIMITED"
        InviteStatus status "PENDING | ACCEPTED | EXPIRED"
        datetime expiresAt
        datetime createdAt
    }

    PluggyAccountLink {
        string id PK
        string userId FK
        string itemId
        string pluggyAccountId UK
        string accountType "BANK | CREDIT"
        string originId FK "Origin pessoal"
        datetime syncFrom "corte"
        boolean enabled
        datetime lastSuccessfulSyncAt
        string replacesAccountLinkId FK "reconexão, UK"
        datetime cutoffBillDueDate "cartão: corte por fatura"
    }

    PluggyTransactionLink {
        string id PK
        string accountLinkId FK
        string externalId "UK com accountLinkId"
        string providerId
        string transactionId FK "opcional"
        string disposition "created | adopted | excluded | pending | needs_review | before_cutoff | superseded"
        string reasonCode
        string sourceStatus "PENDING | POSTED"
        datetime sourceDate
        datetime ledgerDate
        datetime purchaseDate
        int sourceAmountCents
        string direction "DEBIT | CREDIT"
        int installmentNumber
        int totalInstallments
        datetime lastSeenAt
        datetime systemDeletedAt "soft delete feito pelo sistema"
    }

    PluggySyncRun {
        string id PK
        string userId FK
        string trigger "cron | manual"
        string status "running | ok | warning | error | interrupted"
        json counts
        json checks
        string error "sanitizado"
    }

    PluggySyncLease {
        string userId PK
        string ownerToken
        datetime expiresAt
    }
```

Diagrama ER completo das 27 entidades Prisma. User é o hub central com relacionamentos 1:N para quase todas as entidades de domínio. Transaction é a entidade mais conectada, podendo pertencer a Category, Installment e RecurringExpense. O domínio de investimentos tem sua própria hierarquia (InvestmentCategory > Investment > InvestmentTransaction) com link para Transaction via linkedTransactionId. O domínio de espaços compartilhados introduz Space, SpaceMember e SpaceInvite. Space tem relacionamentos 1:N com a maioria das entidades de domínio (Transaction, Category, Origin, Budget, etc.) via spaceId opcional, permitindo que recursos existam tanto no contexto pessoal (spaceId null) quanto em um espaço compartilhado. A integração Open Finance (Pluggy) acrescenta PluggyAccountLink (conta da Pluggy ligada a um Origin pessoal do dono, com linhagem de reconexão), PluggyTransactionLink (destino de cada registro lido; vários ids históricos podem apontar para a mesma Transaction, e o vínculo sobrevive ao soft delete), PluggySyncRun (auditoria das execuções) e PluggySyncLease (exclusão mútua por usuário).

### Vigência das regras do cartão

`Origin` guarda os dias da última regra cadastrada. O histórico opcional fica em `Settings.value`, com a regra inicial em `base` e a lista ordenada `changes`. Cada mudança inclui `from` (mês de vencimento em AAAA-MM), `billingCycleDay` e `dueDateDay`.

A chave pessoal é `card-cycle:personal:<originId>` e pertence ao titular. No espaço, a chave `card-cycle:space:<spaceId>:<originId>` pertence ao criador do espaço. Renomear o cartão mantém a chave. A cópia para um espaço recebe uma chave própria. A correção integral remove a chave e volta a usar uma única regra.
