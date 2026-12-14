import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '../../test-utils'
import CippMcpManagement, {
  McpFeatureDisabledAlert,
} from '../../../src/components/CippIntegrations/CippMcpManagement'
import { api, getResult } from '../../mocks/api-call'

vi.mock('../../../src/api/ApiCall', async () =>
  (await import('../../mocks/api-call')).apiCallMock()
)
// Shape of a Get-CIPPFeatureFlag row as ListFeatureFlags returns it.
const flagsResult = (enabled) =>
  getResult({
    data: [
      {
        Id: 'MCPServer',
        Name: 'MCP Server',
        Description: 'Model Context Protocol (MCP) server endpoint.',
        AllowUserToggle: true,
        Timers: [],
        Endpoints: ['ExecMcp'],
        Pages: [],
        HidesPages: null,
        Hidden: false,
        Enabled: enabled,
      },
    ],
  })

describe('McpFeatureDisabledAlert', () => {
  it('stays hidden while the flags load and when MCPServer is enabled', () => {
    api.get = getResult({ isSuccess: false, isLoading: true })
    const { rerender } = renderWithProviders(<McpFeatureDisabledAlert />)
    expect(screen.queryByText(/MCP Server feature is disabled/)).toBeNull()

    api.get = flagsResult(true)
    rerender(<McpFeatureDisabledAlert />)
    expect(screen.queryByText(/MCP Server feature is disabled/)).toBeNull()
  })

  it('directs the user to the Features page when MCPServer is disabled', () => {
    api.get = flagsResult(false)
    renderWithProviders(<McpFeatureDisabledAlert />)
    expect(screen.getByText(/MCP Server feature is disabled/)).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Open Features' }).getAttribute('href')
    ).toBe('/cipp/settings/features')
  })
})

const me = (permissions) =>
  getResult({
    data: { clientPrincipal: { userRoles: ['custom'] }, permissions },
  })
const mcpAuth = getResult({
  data: {
    Results: {
      ResourceConfigured: true,
      Clients: [
        {
          AppId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          AppName: 'Connector',
          PublicRedirectUris: [],
          WebRedirectUris: [],
        },
      ],
    },
  },
})
const routed = (auth) => (options) =>
  options.url === '/api/me'
    ? auth
    : options.data?.Action === 'GetMcpAuth'
      ? mcpAuth
      : getResult({ data: { Results: {} } })

describe('CippMcpManagement callbacks', () => {
  it('locks the callbacks for a role without CIPP.AppSettings.ReadWrite', () => {
    api.get = routed(me(['CIPP.Extension.ReadWrite']))
    renderWithProviders(<CippMcpManagement />)

    expect(
      screen.getByRole('button', { name: 'Save Redirect URIs' }).disabled
    ).toBe(true)
    expect(
      screen.getByRole('combobox', { name: /Mobile & desktop callbacks/ })
        .disabled
    ).toBe(true)
    expect(
      screen.getByRole('combobox', { name: /Web callbacks/ }).disabled
    ).toBe(true)
    expect(
      screen.getByText(/application settings permission for\s+all tenants/)
    ).toBeTruthy()
  })

  it('leaves the callbacks editable for a role with CIPP.AppSettings.ReadWrite', () => {
    api.get = routed(
      me(['CIPP.Extension.ReadWrite', 'CIPP.AppSettings.ReadWrite'])
    )
    renderWithProviders(<CippMcpManagement />)

    expect(
      screen.getByRole('button', { name: 'Save Redirect URIs' }).disabled
    ).toBe(false)
    expect(
      screen.getByRole('combobox', { name: /Mobile & desktop callbacks/ })
        .disabled
    ).toBe(false)
    expect(
      screen.queryByText(/application settings permission for\s+all tenants/)
    ).toBeNull()
  })
})
