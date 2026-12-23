import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { TransactionForm } from './TransactionForm'

// Mock ResizeObserver for Radix UI
beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

// Mock useToast
vi.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

// Mock fetch globally
const mockFetch = vi.fn()
global.fetch = mockFetch

const defaultProps = {
  categories: [
    { id: 'cat-1', name: 'Alimentação', color: '#ff0000', icon: null, userId: 'u1', spaceId: null },
  ] as any[],
  origins: [
    { id: 'org-1', name: 'Nubank', userId: 'u1', spaceId: null, createdAt: new Date(), updatedAt: new Date() },
  ] as any[],
  transaction: null,
  onSuccess: vi.fn(),
  onCancel: vi.fn(),
}

describe('TransactionForm - isPrivate toggle', () => {
  beforeEach(() => {
    mockFetch.mockReset()
  })

  it('should show privacy toggle when user has spaces', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [{ id: 'm1', userId: 'u1', spaceId: 's1', space: { id: 's1', name: 'Família' } }],
    })

    render(<TransactionForm {...defaultProps} />)

    await waitFor(() => {
      expect(screen.getByLabelText('Transação privada')).toBeInTheDocument()
    })
  })

  it('should NOT show privacy toggle when user has no spaces', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    })

    render(<TransactionForm {...defaultProps} />)

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/spaces')
    })

    expect(screen.queryByLabelText('Transação privada')).not.toBeInTheDocument()
  })

  it('should default isPrivate to false', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [{ id: 'm1', userId: 'u1', spaceId: 's1', space: { id: 's1', name: 'Família' } }],
    })

    render(<TransactionForm {...defaultProps} />)

    await waitFor(() => {
      const toggle = screen.getByRole('switch', { name: 'Transação privada' })
      expect(toggle).toBeInTheDocument()
      expect(toggle).toHaveAttribute('aria-checked', 'false')
    })
  })
})

describe('TransactionForm - transferência', () => {
  const transfer = {
    id: 't1', description: 'Entre contas', amount: -500, date: '2026-12-10T15:00:00.000Z', type: 'TRANSFER', origin: 'Nubank',
    categoryId: null, isFixed: false, isInstallment: false, isPrivate: false, tags: null, spaceId: null, createdByUserId: 'u1',
  } as any

  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({ ok: true, json: async () => [] })
  })

  const save = async (button: string) => {
    fireEvent.click(screen.getByRole('button', { name: button }))
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2))
    const [url, init] = mockFetch.mock.calls[1]
    return { url, method: init.method, body: JSON.parse(init.body) }
  }

  it('só pergunta o sentido em transferência, com saiu como padrão', () => {
    render(<TransactionForm {...defaultProps} />)
    expect(screen.queryByRole('radio', { name: 'Saiu da conta' })).toBeNull()
    fireEvent.click(screen.getByText('Transferência'))
    expect(screen.getByRole('radio', { name: 'Saiu da conta' })).toBeChecked()
    fireEvent.click(screen.getByText('Receita'))
    expect(screen.queryByRole('radio', { name: 'Saiu da conta' })).toBeNull()
  })

  it.each([
    [-500, 'Saiu da conta', 'OUT'],
    [500, 'Entrou na conta', 'IN'],
  ])('ao editar %d, mostra e mantém o sentido gravado', async (amount, label, direction) => {
    render(<TransactionForm {...defaultProps} transaction={{ ...transfer, amount }} />)
    expect(screen.getByRole('radio', { name: label })).toBeChecked()
    expect(await save('Atualizar')).toMatchObject({ method: 'PUT', body: { type: 'TRANSFER', amount: 500, transferDirection: direction } })
  })

  it('permite trocar o sentido', async () => {
    render(<TransactionForm {...defaultProps} transaction={transfer} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Entrou na conta' }))
    expect((await save('Atualizar')).body.transferDirection).toBe('IN')
  })

  it.each([
    ['EXPENSE', -500, 'Saiu da conta'],
    ['INCOME', 500, 'Entrou na conta'],
  ])('%s que vira transferência parte do sentido que já tinha', (type, amount, label) => {
    render(<TransactionForm {...defaultProps} transaction={{ ...transfer, type, amount }} />)
    fireEvent.click(screen.getByText('Transferência'))
    expect(screen.getByRole('radio', { name: label })).toBeChecked()
  })

  it('não envia o sentido em gasto ou receita', async () => {
    render(<TransactionForm {...defaultProps} transaction={{ ...transfer, type: 'EXPENSE' }} />)
    expect((await save('Atualizar')).body).not.toHaveProperty('transferDirection')
  })
})

describe('TransactionForm - quem pode mudar a marca de privado', () => {
  const inSpace = {
    id: 't1', description: 'Loja Exemplo', amount: -50, date: '2026-12-10T15:00:00.000Z', type: 'EXPENSE', origin: 'Nubank',
    categoryId: null, isFixed: false, isInstallment: false, isPrivate: false, tags: null, spaceId: 's1', createdByUserId: 'eu',
  } as any
  const open = async (transaction: any) => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({ ok: true, json: async () => [{ id: 'm1', userId: 'eu', spaceId: 's1' }] })
    render(<TransactionForm {...defaultProps} transaction={transaction} />)
    return screen.findByRole('switch', { name: 'Transação privada' })
  }

  it.each([
    ['lançamento novo', null],
    ['lançamento que a pessoa criou', inSpace],
    ['conta pessoal', { ...inSpace, spaceId: null, createdByUserId: null }],
  ])('%s: pode mudar', async (_name, transaction) => {
    const toggle = await open(transaction)
    expect(toggle).toBeEnabled()
    expect(screen.queryByText('Só quem criou pode mudar.')).toBeNull()
  })

  it.each([
    ['de outra pessoa', 'outra'],
    ['sem autor gravado', null],
  ])('lançamento do espaço %s: mostra a marca, sem permitir mudar', async (_name, createdByUserId) => {
    const toggle = await open({ ...inSpace, createdByUserId })
    expect(toggle).toBeDisabled()
    expect(toggle).toHaveAccessibleDescription('Só quem criou pode mudar.')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'false')
  })
})
