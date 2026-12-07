import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '../test-utils'
import router from '../mocks/next-router'

vi.mock('../../src/api/ApiCall', async () => (await import('../mocks/api-call')).apiCallMock())
import { api, getResult, postResult } from '../mocks/api-call'

// the header entry is the behavior under test, the cards below it are stubbed
vi.mock('../../src/layouts/HeaderedTabbedLayout', () => ({
  HeaderedTabbedLayout: ({ subtitle = [] }) => (
    <ul>
      {subtitle.map((item, i) => (
        <li key={i}>{item.text}</li>
      ))}
    </ul>
  ),
}))
vi.mock('../../src/components/CippComponents/CippUserSwitcher', () => ({ CippUserSwitcher: () => null }))
vi.mock('../../src/components/CippComponents/CippUserActions', () => ({ useCippUserActions: () => [] }))
vi.mock('../../src/components/CippComponents/CippRoleAssignmentActions', () => ({
  useCippRoleAssignmentActions: () => [],
}))
vi.mock('../../src/components/CippComponents/CippApiDialog', () => ({ CippApiDialog: () => null }))
vi.mock('../../src/components/CippComponents/CippTimeAgo', () => ({
  CippTimeAgo: ({ data }) => <time>{data}</time>,
}))

import Page from '../../src/pages/identity/administration/users/user/index.jsx'

const user = getResult({
  data: [{ id: 'u1', displayName: 'Jane', userPrincipalName: 'jane@contoso.com' }],
})
const empty = getResult({ data: [] })
api.get = (opts) => ((opts?.url ?? '').startsWith('/api/ListUsers') ? user : empty)

const bulkWith = (signInActivityItem) =>
  postResult({ data: { data: signInActivityItem ? [signInActivityItem] : [] } })

describe('User view page - last successful sign-in in the header', () => {
  beforeEach(() => {
    router.query = { userId: 'u1' }
  })

  it('asks Graph for the sign-in activity of the user', () => {
    api.post = bulkWith()
    renderWithProviders(<Page />)

    expect(api.post.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/ListGraphBulkRequest',
        data: expect.objectContaining({
          Requests: expect.arrayContaining([
            expect.objectContaining({ id: 'userMemberOf' }),
            expect.objectContaining({
              id: 'signInActivity',
              url: '/users/u1?$select=signInActivity',
              method: 'GET',
            }),
          ]),
        }),
      })
    )
  })

  it('shows the last successful sign-in, not the last attempt', () => {
    api.post = bulkWith({
      id: 'signInActivity',
      status: 200,
      body: {
        id: 'u1',
        signInActivity: {
          lastSignInDateTime: '2026-03-19T20:08:57Z',
          lastNonInteractiveSignInDateTime: '2026-03-19T20:14:00Z',
          lastSuccessfulSignInDateTime: '2026-03-01T08:00:00Z',
        },
      },
    })
    renderWithProviders(<Page />)

    const entry = screen.getByText(/Last successful sign-in:/)
    expect(entry).toHaveTextContent('2026-03-01T08:00:00Z')
    expect(entry).not.toHaveTextContent('2026-03-19')
  })

  it('says none is recorded when Graph answers without a successful sign-in', () => {
    api.post = bulkWith({ id: 'signInActivity', status: 200, body: { id: 'u1', signInActivity: null } })
    renderWithProviders(<Page />)

    expect(screen.getByText('No successful sign-in recorded')).toBeInTheDocument()
  })

  it('leaves the entry out while the loaded sign-in activity belongs to another user', () => {
    api.post = bulkWith({
      id: 'signInActivity',
      status: 200,
      body: { id: 'u2', signInActivity: { lastSuccessfulSignInDateTime: '2026-03-01T08:00:00Z' } },
    })
    renderWithProviders(<Page />)

    expect(screen.getByText(/Created:/)).toBeInTheDocument()
    expect(screen.queryByText(/successful sign-in/)).not.toBeInTheDocument()
  })

  it('leaves the entry out when Graph refuses the request', () => {
    api.post = bulkWith({
      id: 'signInActivity',
      status: 403,
      body: { error: { code: 'Authentication_RequestFromNonPremiumTenantOrB2CTenant' } },
    })
    renderWithProviders(<Page />)

    expect(screen.getByText(/Created:/)).toBeInTheDocument()
    expect(screen.queryByText(/successful sign-in/)).not.toBeInTheDocument()
  })
})
