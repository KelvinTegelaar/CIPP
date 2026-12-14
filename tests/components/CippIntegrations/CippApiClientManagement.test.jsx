import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { renderWithProviders } from '../../test-utils'
import { McpAccessSwitch } from '../../../src/components/CippIntegrations/CippApiClientManagement'
import { api, getResult } from '../../mocks/api-call'

vi.mock('../../../src/api/ApiCall', async () =>
  (await import('../../mocks/api-call')).apiCallMock()
)

const me = (permissions) =>
  getResult({
    data: { clientPrincipal: { userRoles: ['custom'] }, permissions },
  })
const withoutAppSettings = me(['CIPP.Extension.ReadWrite'])
const withAppSettings = me([
  'CIPP.Extension.ReadWrite',
  'CIPP.AppSettings.ReadWrite',
])

const Harness = ({ row }) => (
  <McpAccessSwitch formControl={useForm()} row={row} />
)
const mcpSwitch = () =>
  screen.getByRole('switch', { name: 'MCP Access Allowed' })

describe('McpAccessSwitch', () => {
  it('is locked for a role without CIPP.AppSettings.ReadWrite when MCP Access is off', () => {
    api.get = withoutAppSettings
    renderWithProviders(<Harness row={{ MCPAllowed: false }} />)

    expect(mcpSwitch().disabled).toBe(true)
    expect(
      screen.getByText(/application settings permission for all tenants/)
    ).toBeTruthy()
  })

  it('is locked for that role when adding a client', () => {
    api.get = withoutAppSettings
    renderWithProviders(<Harness />)

    expect(mcpSwitch().disabled).toBe(true)
  })

  it('stays usable for that role on a client that already has MCP Access', () => {
    api.get = withoutAppSettings
    renderWithProviders(<Harness row={{ MCPAllowed: true }} />)

    expect(mcpSwitch().disabled).toBe(false)
    expect(
      screen.queryByText(/application settings permission for all tenants/)
    ).toBeNull()
  })

  it('is usable for a role with CIPP.AppSettings.ReadWrite', () => {
    api.get = withAppSettings
    renderWithProviders(<Harness />)

    expect(mcpSwitch().disabled).toBe(false)
  })
})
