import React from 'react'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, settingsWith } from '../../test-utils'
import {
  api,
  apiCallMock,
  getResult,
  paginatedResult,
  postResult,
} from '../../mocks/api-call'
import {
  CippConnectorDrawer,
  directionOf,
  toConnectorParams,
  toFormValues,
  toTemplateParams,
} from '../../../src/components/CippComponents/CippConnectorDrawer'

vi.mock('../../../src/api/ApiCall', () => apiCallMock())
vi.mock('../../../src/components/CippComponents/CippApiResults', () => ({
  CippApiResults: () => null,
}))
vi.mock('../../../src/components/CippComponents/CippOffCanvas', () => ({
  CippOffCanvas: ({ visible, title, children, footer }) =>
    visible ? (
      <div data-testid="CippOffCanvas">
        <h2>{title}</h2>
        {children}
        {footer}
      </div>
    ) : null,
}))

const inbound = (overrides = {}) => ({
  ...toFormValues({ cippconnectortype: 'Inbound', Name: 'Gateway' }),
  ...overrides,
})

describe('CippConnectorDrawer payload shaping', () => {
  it('reads the direction from either row casing', () => {
    expect(directionOf({ cippconnectortype: 'outbound' })).toBe('Outbound')
    expect(directionOf({ cippconnectortype: 'Inbound' })).toBe('Inbound')
  })

  it('prefills Enhanced Filtering and strips address-space syntax from sender domains', () => {
    const values = toFormValues({
      cippconnectortype: 'Inbound',
      Name: 'Gateway',
      SenderDomains: ['smtp:*;1', 'smtp:contoso.com;1'],
      EFSkipIPs: ['10.0.0.1'],
      EFSkipLastIP: false,
    })
    expect(values.SenderDomains.map((item) => item.value)).toEqual([
      '*',
      'contoso.com',
    ])
    expect(values.EFMode).toBe('ips')
    expect(toFormValues({ EFSkipLastIP: true }).EFMode).toBe('lastIP')
    expect(toFormValues({}).EFMode).toBe('off')
  })

  it('sends cleared Enhanced Filtering lists as empty arrays on edit', () => {
    const params = toConnectorParams(
      inbound({
        EFMode: 'off',
        EFSkipIPs: [{ label: '10.0.0.1', value: '10.0.0.1' }],
        EFUsers: null,
      }),
      true
    )
    expect(params.EFSkipLastIP).toBe(false)
    expect(params.EFSkipIPs).toEqual([])
    expect(params.EFUsers).toEqual([])
  })

  it('skips specific IPs and limits to recipients', () => {
    const params = toConnectorParams(
      inbound({
        EFMode: 'ips',
        EFSkipIPs: [
          { label: ' 10.0.0.1 ', value: ' 10.0.0.1 ' },
          '10.0.0.0/24',
        ],
        EFUsers: [{ label: 'a@contoso.com', value: 'a@contoso.com' }],
      })
    )
    expect(params.EFSkipLastIP).toBe(false)
    expect(params.EFSkipIPs).toEqual(['10.0.0.1', '10.0.0.0/24'])
    expect(params.EFUsers).toEqual(['a@contoso.com'])
  })

  it('leaves empty fields out of a new connector or template', () => {
    const params = toConnectorParams(inbound({ EFMode: 'lastIP' }))
    expect(params).toMatchObject({
      Name: 'Gateway',
      EFSkipLastIP: true,
      RequireTls: false,
    })
    expect(params).not.toHaveProperty('EFSkipIPs')
    expect(params).not.toHaveProperty('SenderIPAddresses')
    expect(params).not.toHaveProperty('TlsSenderCertificateName')
  })

  it('sends partner-only settings only for partner connectors', () => {
    const onPrem = toConnectorParams(
      inbound({ ConnectorType: 'OnPremises', TreatMessagesAsInternal: true })
    )
    expect(onPrem.TreatMessagesAsInternal).toBe(true)
    expect(onPrem).not.toHaveProperty('RequireTls')
    expect(
      toConnectorParams(inbound({ TreatMessagesAsInternal: true }))
        .TreatMessagesAsInternal
    ).toBe(false)
  })

  it('keeps template fields the form does not show and removes cleared ones', () => {
    const template = {
      GUID: 't1',
      cippconnectortype: 'Inbound',
      name: 'Gateway',
      ConnectorSource: 'Default',
      EFTestMode: true,
      TrustedOrganizations: ['fabrikam.onmicrosoft.com'],
      SenderIPAddresses: ['10.0.0.1'],
      EFSkipIPs: ['10.0.0.2'],
    }
    const values = {
      ...toFormValues(template),
      SenderIPAddresses: [],
      EFMode: 'off',
      Comment: 'updated',
    }
    const params = toTemplateParams(template, values)
    expect(params).toMatchObject({
      Name: 'Gateway',
      Comment: 'updated',
      ConnectorSource: 'Default',
      EFTestMode: true,
      TrustedOrganizations: ['fabrikam.onmicrosoft.com'],
      EFSkipLastIP: false,
    })
    expect(params).not.toHaveProperty('SenderIPAddresses')
    expect(params).not.toHaveProperty('EFSkipIPs')
    expect(params).not.toHaveProperty('GUID')
    expect(params).not.toHaveProperty('cippconnectortype')
    expect(params).not.toHaveProperty('name')
  })

  it('shapes outbound routing and TLS', () => {
    const base = toFormValues({
      cippconnectortype: 'outbound',
      Name: 'Smart host',
    })
    const mx = toConnectorParams(
      { ...base, SmartHosts: [{ value: 'old.contoso.com' }] },
      true
    )
    expect(mx.UseMXRecord).toBe(true)
    expect(mx.SmartHosts).toEqual([])
    expect(mx.TlsSettings).toBeNull()
    expect(mx).not.toHaveProperty('SenderDomains')

    const smartHost = toConnectorParams({
      ...base,
      UseMXRecord: false,
      SmartHosts: [{ value: 'mail.contoso.com' }],
      TlsSettings: 'DomainValidation',
      TlsDomain: '*.contoso.com',
      RouteAllMessagesViaOnPremises: true,
    })
    expect(smartHost).toMatchObject({
      UseMXRecord: false,
      SmartHosts: ['mail.contoso.com'],
      TlsSettings: 'DomainValidation',
      TlsDomain: '*.contoso.com',
      RouteAllMessagesViaOnPremises: false,
    })
  })

  it('sends validation modes, and sender rewriting only for on-premises connectors', () => {
    const row = {
      cippconnectortype: 'outbound',
      Name: 'Out',
      MtaStsMode: 'None',
      SmtpDaneMode: 'Mandatory',
      SenderRewritingEnabled: true,
    }
    const partner = toConnectorParams(toFormValues(row), true)
    expect(partner).toMatchObject({
      MtaStsMode: 'None',
      SmtpDaneMode: 'Mandatory',
    })
    expect(partner).not.toHaveProperty('SenderRewritingEnabled')

    const onPrem = toConnectorParams(
      toFormValues({ ...row, ConnectorType: 'OnPremises' }),
      true
    )
    expect(onPrem.SenderRewritingEnabled).toBe(true)

    const fresh = toConnectorParams(
      toFormValues({ cippconnectortype: 'outbound', Name: 'New' })
    )
    expect(fresh).toMatchObject({
      MtaStsMode: 'Opportunistic',
      SmtpDaneMode: 'Opportunistic',
    })
  })

  it('round-trips accepted domains and trusted organisations', () => {
    const values = toFormValues({
      cippconnectortype: 'Inbound',
      Name: 'Merger',
      AssociatedAcceptedDomains: ['contoso.com'],
      TrustedOrganizations: ['smtp:fabrikam.onmicrosoft.com;1'],
    })
    expect(toConnectorParams(values, true)).toMatchObject({
      AssociatedAcceptedDomains: ['contoso.com'],
      TrustedOrganizations: ['fabrikam.onmicrosoft.com'],
    })
    const cleared = toConnectorParams(inbound(), true)
    expect(cleared.AssociatedAcceptedDomains).toEqual([])
    expect(cleared.TrustedOrganizations).toEqual([])
    expect(toConnectorParams(inbound())).not.toHaveProperty(
      'TrustedOrganizations'
    )
  })
})

describe('CippConnectorDrawer', () => {
  beforeEach(() => {
    api.get = getResult({ data: undefined })
    api.paginated = paginatedResult()
    api.post = postResult()
  })

  it('edits a tenant connector and clears skip listing when turned off', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippConnectorDrawer
        rowAction
        connector={{
          Guid: 'c1',
          Name: 'Gateway',
          cippconnectortype: 'Inbound',
          ConnectorType: 'Partner',
          SenderDomains: ['smtp:*;1'],
          EFSkipIPs: ['10.0.0.1'],
        }}
        drawerVisible
        setDrawerVisible={() => {}}
      />
    )
    expect(screen.getByText('Edit Connector: Gateway')).toBeInTheDocument()
    expect(screen.queryByText('Direction')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Off' }))
    await user.click(screen.getByRole('button', { name: 'Update Connector' }))
    await waitFor(() => expect(api.post.mutate).toHaveBeenCalledTimes(1))
    const { url, data } = api.post.mutate.mock.calls[0][0]
    expect(url).toBe('/api/EditExConnector')
    expect(data).toMatchObject({
      GUID: 'c1',
      Type: 'Inbound',
      SenderDomains: ['*'],
      EFSkipIPs: [],
    })
  })

  it('edits a connector opened from the All Tenants view in the tenant of its row', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippConnectorDrawer
        rowAction
        connector={{
          Guid: 'c1',
          Name: 'Gateway',
          cippconnectortype: 'Inbound',
          Tenant: 'contoso.com',
        }}
        drawerVisible
        setDrawerVisible={() => {}}
      />,
      { settings: settingsWith({ currentTenant: 'AllTenants' }) }
    )
    await user.click(screen.getByRole('button', { name: 'Update Connector' }))
    await waitFor(() => expect(api.post.mutate).toHaveBeenCalledTimes(1))
    expect(api.post.mutate.mock.calls[0][0].data.tenantFilter).toBe(
      'contoso.com'
    )
  })

  it('updates a template by GUID', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippConnectorDrawer
        rowAction
        templateMode
        template={{
          GUID: 't1',
          name: 'Smart host',
          cippconnectortype: 'outbound',
          UseMXRecord: false,
          SmartHosts: ['mail.contoso.com'],
        }}
        drawerVisible
        setDrawerVisible={() => {}}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Update Template' }))
    await waitFor(() => expect(api.post.mutate).toHaveBeenCalledTimes(1))
    const { url, data } = api.post.mutate.mock.calls[0][0]
    expect(url).toBe('/api/AddExConnectorTemplate')
    expect(data).toMatchObject({
      GUID: 't1',
      name: 'Smart host',
      cippconnectortype: 'Outbound',
    })
    expect(JSON.parse(data.PowerShellCommand)).toMatchObject({
      UseMXRecord: false,
      SmartHosts: ['mail.contoso.com'],
    })
  })
})
