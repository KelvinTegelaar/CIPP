import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders, settingsWith } from '../test-utils'
import { api, getResult, paginatedResult, postResult } from '../mocks/api-call'

const tableProps = vi.hoisted(() => ({ current: null }))

vi.mock('../../src/api/ApiCall', async () =>
  (await import('../mocks/api-call')).apiCallMock()
)
vi.mock('../../src/layouts/index', () => ({ Layout: vi.fn() }))
vi.mock('../../src/layouts/TabbedLayout', () => ({ TabbedLayout: vi.fn() }))
vi.mock('../../src/components/CippComponents/CippTablePage.jsx', () => ({
  CippTablePage: (props) => {
    tableProps.current = props
    return props.cardButton
  },
}))

import Page from '../../src/pages/email/administration/contacts'

const renderPage = (currentTenant) =>
  renderWithProviders(<Page />, { settings: settingsWith({ currentTenant }) })

const button = (name) => screen.queryByRole('button', { name })

beforeEach(() => {
  api.get = getResult({ data: undefined })
  api.paginated = paginatedResult()
  api.post = postResult()
})

describe('Contacts page tenant scope', () => {
  it.each(['AllTenants', 'group:g1'])(
    'hides Add and Bulk Add under %s, where no single tenant would receive the contact',
    (selection) => {
      renderPage(selection)
      expect(button('Add Contact')).toBeNull()
      expect(button('Bulk Add Contacts')).toBeNull()
      expect(button('Deploy Contact Template')).toBeEnabled()
    }
  )

  it('reads the paged cache under All Tenants and unwraps its Results', () => {
    renderPage('AllTenants')
    expect(tableProps.current.apiUrl).toBe('/api/ListContacts?UseReportDB=true')
    expect(tableProps.current.apiData).toEqual({ manualPagination: true })
    expect(tableProps.current.apiDataKey).toBe('Results')
    expect(tableProps.current.simpleColumns).toContain('Tenant')
  })

  it('offers Edit and Remove only on a row known to be cloud managed', () => {
    renderPage('AllTenants')
    const allowed = (label, row) =>
      tableProps.current.actions.find((a) => a.label === label).condition(row)
    for (const label of ['Edit Contact', 'Remove Contact']) {
      expect(allowed(label, { IsDirSynced: false })).toBe(true)
      expect(allowed(label, { IsDirSynced: true })).toBe(false)
      // a row cached before the sync state was collected
      expect(allowed(label, {})).toBe(false)
    }
  })

  it('reads one tenant live as a bare list with the add buttons available', () => {
    renderPage('contoso.com')
    expect(tableProps.current.apiUrl).toBe('/api/ListContacts')
    expect(tableProps.current.apiDataKey).toBeUndefined()
    expect(button('Add Contact')).toBeEnabled()
    expect(button('Bulk Add Contacts')).toBeEnabled()
  })
})
