import React from 'react'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../test-utils'
import { api, apiCallMock, getResult, postResult } from '../../mocks/api-call'
import {
  CippRemoteDomainDrawer,
  toFormValues,
  toRemoteDomainParams,
} from '../../../src/components/CippComponents/CippRemoteDomainDrawer'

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
vi.mock(
  '../../../src/components/CippComponents/CippFormTenantSelector',
  () => ({
    CippFormTenantSelector: ({ formControl, name }) => (
      <button
        type="button"
        onClick={() =>
          formControl.setValue(name, [{ value: 'b.com', label: 'B' }])
        }
      >
        pick tenant
      </button>
    ),
  })
)

// shape of a Get-RemoteDomain row, as Invoke-ListRemoteDomains returns it
const domain = (overrides = {}) => ({
  Guid: 'd1',
  Name: 'Contoso',
  DomainName: 'contoso.com',
  AllowedOOFType: 'External',
  AutoReplyEnabled: true,
  AutoForwardEnabled: true,
  DeliveryReportEnabled: true,
  NDREnabled: true,
  MeetingForwardNotificationEnabled: false,
  TNEFEnabled: null,
  CharacterSet: '',
  NonMimeCharacterSet: '',
  ...overrides,
})

const submitted = async () => {
  await waitFor(() => expect(api.post.mutate).toHaveBeenCalledTimes(1))
  return api.post.mutate.mock.calls[0][0]
}

describe('CippRemoteDomainDrawer payload shaping', () => {
  it('keeps an unset TNEF choice unset instead of turning it off', () => {
    const tnef = (TNEFEnabled) =>
      toRemoteDomainParams({ ...toFormValues(null), TNEFEnabled }, null)
        .TNEFEnabled
    expect(tnef('user')).toBeNull()
    expect(tnef('never')).toBe(false)
    expect(tnef('always')).toBe(true)
  })

  it('does not send a blank character set for a new remote domain', () => {
    const params = toRemoteDomainParams(toFormValues(null), null)
    expect(params).not.toHaveProperty('CharacterSet')
    expect(params).not.toHaveProperty('NonMimeCharacterSet')
    expect(params.AutoForwardEnabled).toBe(true)
  })

  it('sends only the changed settings of a live remote domain, so a stale row reverts nothing', () => {
    const row = domain({ CharacterSet: 'iso-8859-1' })
    const params = toRemoteDomainParams(
      { ...toFormValues(row), NDREnabled: false, CharacterSet: ' ' },
      row,
      { dirtyFields: { NDREnabled: true, CharacterSet: true } }
    )
    expect(params).toEqual({
      Name: 'Contoso',
      DomainName: 'contoso.com',
      NDREnabled: false,
      CharacterSet: '',
    })
  })

  it('deploys only what a template carries, including a blank character set', () => {
    const template = {
      GUID: 't1',
      Name: 'Partner',
      DomainName: 'partner.com',
      NDREnabled: false,
      CharacterSet: '',
    }
    const params = toRemoteDomainParams(toFormValues(template), template, {
      mode: 'deploy',
    })
    expect(params).toEqual({
      Name: 'Partner',
      DomainName: 'partner.com',
      NDREnabled: false,
      CharacterSet: '',
    })
  })

  it('starts a new remote domain from the Exchange defaults', () => {
    expect(toFormValues(null)).toMatchObject({
      AllowedOOFType: 'External',
      AutoReplyEnabled: true,
      AutoForwardEnabled: true,
      MeetingForwardNotificationEnabled: false,
      TNEFEnabled: 'user',
    })
  })
})

describe('CippRemoteDomainDrawer', () => {
  beforeEach(() => {
    api.get = getResult({ data: undefined })
    api.post = postResult()
  })

  it("edits an All Tenants row in the row's own tenant with the domain name locked", async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippRemoteDomainDrawer
        rowAction
        row={domain({ Tenant: 'a.com' })}
        drawerVisible
        setDrawerVisible={() => {}}
      />
    )
    expect(screen.getByRole('textbox', { name: 'Domain name' })).toBeDisabled()
    expect(
      screen.getByRole('textbox', { name: 'Name', exact: true })
    ).toBeEnabled()
    await user.click(
      screen.getByRole('switch', { name: 'Allow automatic forwarding' })
    )
    await user.click(
      screen.getByRole('button', { name: 'Update Remote Domain' })
    )
    const { url, data } = await submitted()
    expect(url).toBe('/api/EditRemoteDomain')
    expect(data).toMatchObject({
      tenantFilter: 'a.com',
      DomainName: 'contoso.com',
      AutoForwardEnabled: false,
    })
    expect(data).not.toHaveProperty('AutoReplyEnabled')
    expect(data).not.toHaveProperty('selectedTenants')
  })

  it('locks the name of the Default remote domain', () => {
    renderWithProviders(
      <CippRemoteDomainDrawer
        rowAction
        row={domain({ Name: 'Default', DomainName: '*' })}
        drawerVisible
        setDrawerVisible={() => {}}
      />
    )
    expect(
      screen.getByRole('textbox', { name: 'Name', exact: true })
    ).toBeDisabled()
  })

  it('overwrites a template by its own GUID and lets its domain name change', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippRemoteDomainDrawer
        rowAction
        mode="template"
        row={{
          GUID: 't1',
          Name: 'Partner',
          DomainName: 'partner.com',
          AutoForwardEnabled: false,
        }}
        drawerVisible
        setDrawerVisible={() => {}}
      />
    )
    expect(screen.getByRole('textbox', { name: 'Domain name' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Update Template' }))
    const { url, data } = await submitted()
    expect(url).toBe('/api/AddRemoteDomainTemplate')
    expect(data).toMatchObject({
      TemplateGUID: 't1',
      DomainName: 'partner.com',
      AutoForwardEnabled: false,
    })
    expect(data).not.toHaveProperty('tenantFilter')
  })

  it('deploys a template to the tenants picked in the drawer, not the selected tenant', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippRemoteDomainDrawer
        rowAction
        mode="deploy"
        row={{
          GUID: 't1',
          Name: 'Partner',
          DomainName: 'partner.com',
          AutoForwardEnabled: false,
        }}
        drawerVisible
        setDrawerVisible={() => {}}
      />
    )
    await user.click(screen.getByRole('button', { name: 'pick tenant' }))
    await user.click(screen.getByRole('button', { name: 'Deploy' }))
    const { url, data } = await submitted()
    expect(url).toBe('/api/AddRemoteDomain')
    expect(data.selectedTenants).toEqual([{ value: 'b.com', label: 'B' }])
    expect(data).not.toHaveProperty('tenantFilter')
    expect(data).not.toHaveProperty('TemplateGUID')
    expect(data.AutoForwardEnabled).toBe(false)
    expect(data).not.toHaveProperty('AutoReplyEnabled')
  })

  it('does not save without a domain name', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippRemoteDomainDrawer drawerVisible setDrawerVisible={() => {}} />
    )
    await user.type(
      screen.getByRole('textbox', { name: 'Name', exact: true }),
      'Contoso'
    )
    await user.click(
      screen.getByRole('button', { name: 'Create Remote Domain' })
    )
    expect(await screen.findByText('A domain name is required')).toBeVisible()
    expect(api.post.mutate).not.toHaveBeenCalled()
  })
})
