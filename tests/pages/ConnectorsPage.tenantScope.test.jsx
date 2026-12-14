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

import Page from '../../src/pages/email/transport/list-connectors'

const renderPage = (currentTenant) =>
  renderWithProviders(<Page />, { settings: settingsWith({ currentTenant }) })

beforeEach(() => {
  api.get = getResult({ data: undefined })
  api.paginated = paginatedResult()
  api.post = postResult()
})

describe('Connectors page tenant scope', () => {
  it.each(['AllTenants', 'group:g1'])(
    'blocks New Connector under %s, where no single tenant would receive it',
    (selection) => {
      renderPage(selection)
      expect(
        screen.getByRole('button', { name: 'New Connector' })
      ).toBeDisabled()
      expect(
        screen.getByRole('button', { name: 'Deploy Template' })
      ).toBeEnabled()
    }
  )

  it('reads the paged cache under All Tenants and unwraps its Results', () => {
    renderPage('AllTenants')
    expect(tableProps.current.apiUrl).toBe(
      '/api/ListExchangeConnectors?UseReportDB=true'
    )
    expect(tableProps.current.apiData).toEqual({ manualPagination: true })
    expect(tableProps.current.apiDataKey).toBe('Results')
    expect(tableProps.current.simpleColumns).toContain('Tenant')
  })

  it('reads one tenant live as a bare list with New Connector available', () => {
    renderPage('contoso.com')
    expect(tableProps.current.apiUrl).toBe('/api/ListExchangeConnectors')
    expect(tableProps.current.apiDataKey).toBeUndefined()
    expect(screen.getByRole('button', { name: 'New Connector' })).toBeEnabled()
  })
})
