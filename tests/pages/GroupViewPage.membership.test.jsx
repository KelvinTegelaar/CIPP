import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '../test-utils'
import router from '../mocks/next-router'

vi.mock('../../src/api/ApiCall', async () =>
  (await import('../mocks/api-call')).apiCallMock()
)
import { api, getResult, postResult } from '../mocks/api-call'

import Page from '../../src/pages/identity/administration/groups/group/index.jsx'

// shape of graph beta groups/{id} as ListGraphRequest returns it
const group = (overrides) => ({
  id: 'group-1',
  displayName: 'Group 1',
  mailEnabled: false,
  securityEnabled: true,
  groupTypes: [],
  membershipRule: null,
  membershipRuleProcessingState: null,
  ...overrides,
})

const rule = '(user.department -eq "Research  Operations")'

// one result object per test, a fresh identity per render loops the page's effects
const renderGroup = (overrides) => {
  const groupResult = getResult({ data: { Results: group(overrides) } })
  const listResult = getResult({ data: { Results: [] } })
  api.get = (opts) =>
    opts?.data?.Endpoint === 'groups/group-1' ? groupResult : listResult
  renderWithProviders(<Page />)
}

// the value sits in the element right after its label
const valueOf = async (label) =>
  (await screen.findByText(label)).nextElementSibling

describe('Group view page - membership type and rule', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.post = postResult()
    router.query = { groupId: 'group-1' }
    router.pathname = '/identity/administration/groups/group'
  })

  it('shows a dynamic Microsoft 365 group as Dynamic with its rule unaltered', async () => {
    renderGroup({
      mailEnabled: true,
      securityEnabled: false,
      groupTypes: ['Unified', 'DynamicMembership'],
      membershipRule: rule,
      membershipRuleProcessingState: 'On',
    })

    expect((await valueOf('Membership Type:')).textContent).toBe('Dynamic')
    const ruleValue = await valueOf('Membership Rule:')
    expect(ruleValue.textContent).toBe(rule)
    // without pre-wrap the browser collapses the double space inside the quoted value
    expect(ruleValue).toHaveStyle({ whiteSpace: 'pre-wrap' })
  })

  it('flags a dynamic group whose rule processing is paused', async () => {
    renderGroup({
      groupTypes: ['DynamicMembership'],
      membershipRule: rule,
      membershipRuleProcessingState: 'Paused',
    })

    expect((await valueOf('Membership Type:')).textContent).toBe(
      'Dynamic (rule processing paused)'
    )
  })

  it('shows an assigned group as Assigned without a rule line', async () => {
    renderGroup({
      mailEnabled: true,
      securityEnabled: false,
      groupTypes: ['Unified'],
    })

    expect((await valueOf('Membership Type:')).textContent).toBe('Assigned')
    expect(screen.queryByText('Membership Rule:')).toBeNull()
  })
})
