import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, settingsWith } from '../test-utils'

const tableProps = vi.hoisted(() => ({ current: null }))
const getDetails = vi.hoisted(() => vi.fn())

vi.mock('../../src/api/ApiCall', () => ({ ApiGetCall: getDetails }))
vi.mock('../../src/layouts/index', () => ({ Layout: vi.fn() }))
vi.mock('../../src/components/CippComponents/CippReportDBControls', () => ({
  useCippReportDB: () => ({ cacheColumns: [] }),
}))
vi.mock('../../src/components/CippComponents/CippTablePage.jsx', () => ({
  CippTablePage: (props) => {
    tableProps.current = props
    return null
  },
}))
vi.mock('../../src/components/CippComponents/CippApiDialog', () => ({
  CippApiDialog: () => null,
}))

import Page from '../../src/pages/tenant/administration/cross-tenant-access'

const page = () => {
  const { unmount } = renderWithProviders(<Page />)
  unmount()
  return tableProps.current
}

describe('Cross-tenant Microsoft 365 sharing', () => {
  it('distinguishes missing, inherited and scoped Microsoft 365 trust', () => {
    const { actions, dataTransform } = page()
    const edit = actions.find((action) => action.label === 'Edit partner')
    const rows = dataTransform([
      { isDefault: false },
      { isDefault: false, m365CollaborationInbound: null },
      {
        isDefault: false,
        m365CollaborationInbound: {
          users: { accessType: 'allowed', targets: [{ target: 'group-id' }] },
        },
      },
    ])
    expect(rows.map((row) => row.m365Inbound)).toEqual([
      'Not returned',
      'Uses default',
      'Specific users or apps',
    ])
    expect(
      rows.map((row) => edit.defaultvalues(row).m365CollaborationInbound)
    ).toEqual(['unchanged', 'inherit', 'unchanged'])
  })

  it('includes sharing in the edit actions and leaves every level unchanged initially', () => {
    const { actions } = page()
    expect(
      actions.some(
        (action) => action.label === 'Configure Microsoft 365 sharing'
      )
    ).toBe(false)
    const defaults = actions.find(
      (action) => action.label === 'Edit default settings'
    )
    const partner = actions.find((action) => action.label === 'Edit partner')
    const field = (action, name) => action.fields.find((f) => f.name === name)
    expect(field(defaults, 'anonymousCalendarSharing')).toBeTruthy()
    expect(field(partner, 'anonymousCalendarSharing')).toBeUndefined()
    expect(field(partner, 'freeBusy').options.map((o) => o.value)).toEqual([
      'unchanged',
      'basic',
      'limitedDetails',
      'blocked',
      'inherit',
    ])
    expect(field(partner, 'calendarSharingScope')).toBeUndefined()
    const names = partner.fields.map((f) => f.name)
    expect(names.indexOf('m365SharingHeading')).toBeLessThan(
      names.indexOf('freeBusy')
    )
    expect(names.indexOf('calendarSharing')).toBeLessThan(
      names.indexOf('inboundTrust')
    )
    expect(partner.fields.some((f) => f.name.startsWith('crossTenant'))).toBe(
      false
    )
    for (const action of [defaults, partner]) {
      expect(
        action.fields
          .filter((field) => field.type === 'select')
          .every((field) => field.disableClearable === true)
      ).toBe(true)
    }
    const partnerValues = partner.defaultvalues({})
    for (const name of ['freeBusy', 'mailTips', 'calendarSharing']) {
      expect(partnerValues[name]).toBe('unchanged')
    }
    expect(
      defaults.defaultvalues({ isDefault: true }).anonymousCalendarSharing
    ).toBe('unchanged')
    expect(
      defaults.defaultvalues({ isDefault: true }).b2bCollaborationInbound
    ).toBe('unchanged')
    expect(partner.data.partnerTenantId).toBe('tenantId')
  })

  it('uses the cached row customer, not the partner tenant, when loading live details', () => {
    const { offCanvas } = page()
    getDetails.mockReturnValue({
      data: [{ policy: { tenantId: 'partner-id' }, capabilities: [] }],
    })
    renderWithProviders(
      offCanvas.children({
        Tenant: 'customer.com',
        tenantId: 'partner-id',
        isDefault: false,
      }),
      { settings: settingsWith({ currentTenant: 'AllTenants' }) }
    )
    expect(getDetails).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: {
          tenantFilter: 'customer.com',
          partnerTenantId: 'partner-id',
          InvalidateCIPPCache: true,
        },
        queryKey: 'ListCrossTenantAccessDetails-customer.com-partner-id',
        waiting: true,
      })
    )
    expect(
      screen.getByText(
        'No explicit M365 capabilities returned for this partner. Check the default policy for settings that may apply.'
      )
    ).toBeTruthy()
  })

  it('labels capabilities by Graph type when the name is different', () => {
    const { offCanvas } = page()
    getDetails.mockReturnValue({
      data: [
        {
          policy: {},
          capabilities: [
            {
              name: 'custom-key',
              '@odata.type': '#microsoft.graph.crossTenantMailTipsAll',
              inboundAccess: { isAllowed: true },
            },
          ],
        },
      ],
    })
    renderWithProviders(offCanvas.children({ isDefault: true }))
    expect(screen.getByText('MailTips: all')).toBeTruthy()
    expect(screen.getByText(/custom-key/)).toBeTruthy()
  })

  it('does not fetch another tenant when a cached row lacks its customer', () => {
    const { offCanvas } = page()
    getDetails.mockReturnValue({})
    renderWithProviders(
      offCanvas.children({ tenantId: 'partner-id', isDefault: false }),
      { settings: settingsWith({ currentTenant: 'AllTenants' }) }
    )
    expect(getDetails).toHaveBeenLastCalledWith(
      expect.objectContaining({ waiting: false })
    )
    expect(
      screen.getByText('Select a tenant to view these settings.')
    ).toBeTruthy()
  })
})
