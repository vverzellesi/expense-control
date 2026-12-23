import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

// Mock useSpacePermissions
const mockPermissions = {
  canViewTransactions: true,
  canEditTransactions: true,
  canViewAllTransactions: true,
  canViewInvestments: true,
  canViewBudgets: true,
  canManageSpace: false,
  canViewIncomes: true,
  isSpaceContext: false,
  role: null,
  loading: false,
}

vi.mock('@/lib/hooks/useSpacePermissions', () => ({
  useSpacePermissions: vi.fn(() => mockPermissions),
}))

vi.mock('@/components/onboarding/OnboardingModal', () => ({
  OnboardingModal: () => null,
}))
vi.mock('@/components/InvestmentDashboardCard', () => ({
  InvestmentDashboardCard: () => <div data-testid="investment-card">InvestmentDashboardCard</div>,
}))
vi.mock('@/components/FinancialHealthSection', () => ({
  FinancialHealthSection: (props: any) => (
    <div data-testid="financial-health">
      FinancialHealthSection income={props.income} expense={props.expense}
    </div>
  ),
  IncomeSplit: () => null,
}))

import { useSpacePermissions } from '@/lib/hooks/useSpacePermissions'
const mockUseSpacePermissions = useSpacePermissions as ReturnType<typeof vi.fn>

const mockSummaryData = {
  summary: { income: 5000, expense: 3000, balance: 2000 },
  comparison: {
    incomeChange: 10,
    expenseChange: -5,
    balanceChange: 20,
    previousMonth: { income: 4500, expense: 3200, balance: 1300 },
  },
  savingsGoal: null,
  categoryBreakdown: [],
  monthlyData: [],
  budgetAlerts: [],
  allBudgets: [],
  fixedExpenses: [],
  fixedExpensesTotal: 0,
  installmentsTotal: 0,
  upcomingInstallments: [],
  weeklySummary: null,
  weeklyBreakdown: null,
}

global.fetch = vi.fn()

import Dashboard from './page'

describe('Dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseSpacePermissions.mockReturnValue(mockPermissions)
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockSummaryData),
    })
  })

  it('shows InvestmentDashboardCard when user has canViewInvestments', async () => {
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.queryByText('Carregando...')).toBeNull()
    })

    expect(screen.getByTestId('investment-card')).toBeDefined()
  })

  it('hides InvestmentDashboardCard when canViewInvestments is false', async () => {
    mockUseSpacePermissions.mockReturnValue({
      ...mockPermissions,
      canViewInvestments: false,
      isSpaceContext: true,
    })

    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.queryByText('Carregando...')).toBeNull()
    })

    expect(screen.queryByTestId('investment-card')).toBeNull()
  })

  it('renders FinancialHealthSection with summary data', async () => {
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.queryByText('Carregando...')).toBeNull()
    })

    expect(screen.getByTestId('financial-health')).toBeDefined()
    expect(screen.getByText(/income=5000/)).toBeDefined()
    expect(screen.getByText(/expense=3000/)).toBeDefined()
  })

  it('lista as categorias com barra e link para as transações', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          ...mockSummaryData,
          categoryBreakdown: [
            { categoryId: 'c1', categoryName: 'Moradia', categoryColor: '#8B5CF6', total: 200, percentage: 100, previousTotal: 150, changePercentage: 33 },
          ],
        }),
    })
    const { container } = render(<Dashboard />)
    const link = await screen.findByRole('link', { name: /Moradia/ })
    expect(link.getAttribute('href')).toContain('categoryId=c1')
    // A cor cadastrada aparece só na tela Categorias
    expect(container.innerHTML).not.toMatch(/8B5CF6|139, 92, 246/i)
  })
})
