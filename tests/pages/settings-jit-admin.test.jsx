import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../test-utils'
import CippJitAdminSettings from '../../src/pages/cipp/settings/jit-admin/index.jsx'
import JitCard from '../../src/components/CippSettings/CippJitAdminSettings'

vi.mock('../../src/api/ApiCall', async () =>
  (await import('../mocks/api-call')).apiCallMock()
)
import { api, getResult, postResult } from '../mocks/api-call'

vi.mock('../../src/layouts/index', () => ({ Layout: ({ children }) => children }))
vi.mock('../../src/components/CippComponents/CippHead', () => ({
  CippHead: () => null,
}))
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('../../src/components/CippComponents/CippApiResults', () => ({
  CippApiResults: () => null,
}))
vi.mock(
  '../../src/components/CippComponents/CippFormTenantSelector',
  () => ({
    CippFormTenantSelector: () => null,
  })
)

const rule = (approver, count) => ({
  ApprovalTenants: [],
  ApprovalTriggerRoles: [],
  ApproverRoles: [{ label: approver, value: approver }],
  RequiredApprovals: count,
})

// one stable object per test, or the form reset effect loops
const seed = (data) => {
  const settings = getResult({ data })
  const roles = getResult({ data: [] })
  api.get = (opts) =>
    opts.url.startsWith('/api/ExecJITAdminSettings') ? settings : roles
}

const savedRules = () => api.post.mutate.mock.calls.at(-1)[0].data.ApprovalRules

describe('JIT Admin settings page approval rules', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.post = postResult()
  })

  it('shows settings saved before rule lists as one rule', async () => {
    seed({ RequireApproval: true, ApprovalRules: [rule('admin', 2)] })
    renderWithProviders(<CippJitAdminSettings />)
    expect(await screen.findByText('Rule 1')).toBeInTheDocument()
    expect(screen.queryByText('Rule 2')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove rule' })).toBeDisabled()
  })

  it('saves rules in the order they are arranged', async () => {
    const user = userEvent.setup()
    seed({
      RequireApproval: true,
      ApprovalRules: [rule('helpdesk', 1), rule('security', 3)],
    })
    renderWithProviders(<CippJitAdminSettings />)
    await screen.findByText('Rule 2')
    await user.click(screen.getAllByRole('button', { name: 'Move rule up' })[1])
    await user.click(screen.getByRole('button', { name: 'Save Settings' }))
    expect(savedRules().map((r) => r.ApproverRoles[0].value)).toEqual([
      'security',
      'helpdesk',
    ])
    expect(api.post.mutate.mock.calls.at(-1)[0].data.RequireApproval).toBe(true)
  })

  it('adds and removes rules', async () => {
    const user = userEvent.setup()
    seed({ RequireApproval: true, ApprovalRules: [rule('helpdesk', 1)] })
    renderWithProviders(<CippJitAdminSettings />)
    await screen.findByText('Rule 1')
    await user.click(screen.getByRole('button', { name: 'Add Rule' }))
    expect(screen.getByText('Rule 2')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Remove rule' })[0])
    await waitFor(() =>
      expect(screen.queryByText('Rule 2')).not.toBeInTheDocument()
    )
  })

  it('summarises the settings on the settings card', async () => {
    seed({
      MaxDuration: 'P1D',
      RequireApproval: true,
      ApprovalRules: [rule('helpdesk', 1), rule('security', 3)],
    })
    renderWithProviders(<JitCard />)
    expect(await screen.findByText('Approval on, 2 rules')).toBeInTheDocument()
    expect(screen.getByText('Maximum P1D')).toBeInTheDocument()
    expect(screen.queryByText('Rule 1')).not.toBeInTheDocument()
  })
})
