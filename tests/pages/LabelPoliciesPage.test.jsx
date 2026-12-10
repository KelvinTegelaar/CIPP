import React from 'react'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, settingsWith } from '../test-utils'
import { api, getResult, postResult } from '../mocks/api-call'
import { CippApiDialog } from '../../src/components/CippComponents/CippApiDialog'

const tableProps = vi.hoisted(() => ({ current: null }))
vi.mock('../../src/api/ApiCall', async () =>
  (await import('../mocks/api-call')).apiCallMock()
)
vi.mock('../../src/components/CippComponents/CippTablePage.jsx', () => ({
  CippTablePage: (props) => {
    tableProps.current = props
    return <div data-testid="table-page-stub" />
  },
}))

import Page from '../../src/pages/security/compliance/label-policies/index.jsx'

const policy = {
  Name: 'Finance team',
  Guid: 'aaaaaaaa-0000-0000-0000-000000000001',
  Status: 'Distributed',
  DistributionSyncStatus: 'Success',
}

const renderPage = (currentTenant = 'contoso.com') => {
  const { unmount } = renderWithProviders(<Page />, {
    settings: settingsWith({ currentTenant }),
  })
  unmount()
  return tableProps.current
}

const action = (label) =>
  renderPage().actions.find((entry) => entry.label === label)

const confirm = async (api_, row) => {
  const user = userEvent.setup()
  renderWithProviders(
    <CippApiDialog
      createDialog={{ open: true, handleClose: vi.fn() }}
      title="Confirmation"
      api={api_}
      row={row}
    />,
    { settings: settingsWith({ currentTenant: 'contoso.com' }) }
  )
  await user.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() => expect(api.post.mutate).toHaveBeenCalledTimes(1))
  return api.post.mutate.mock.calls[0][0]
}

beforeEach(() => {
  api.post = postResult()
  api.get = getResult()
})

describe('Sensitivity label policies page', () => {
  it('keys the table query on the selected tenant', () => {
    expect(renderPage('contoso.com').queryKey).toBe(
      'ListSensitivityLabelPolicy-contoso.com'
    )
    expect(renderPage('fabrikam.com').queryKey).toBe(
      'ListSensitivityLabelPolicy-fabrikam.com'
    )
    expect(tableProps.current.apiUrl).toBe('/api/ListSensitivityLabelPolicy')
  })

  it('offers Retry distribution only when the sync status is not healthy, one policy at a time', () => {
    const retry = action('Retry distribution')
    const when = (fields) => retry.condition({ ...policy, ...fields })
    expect(when({ DistributionSyncStatus: 'Error' })).toBe(true)
    expect(when({ DistributionSyncStatus: 'Failed' })).toBe(true)
    expect(when({ DistributionSyncStatus: 'Success' })).toBe(false)
    expect(when({ DistributionSyncStatus: 'Pending' })).toBe(false)
    expect(when({ DistributionSyncStatus: 'Unknown' })).toBe(false)
    expect(when({ DistributionSyncStatus: undefined })).toBe(false)
    expect(
      when({ DistributionSyncStatus: 'Success', DistributionStatus: 'Error' })
    ).toBe(false)
    expect(retry.hideBulk).toBe(true)
  })

  it('retries distribution of the row by its GUID', async () => {
    const call = await confirm(action('Retry distribution'), {
      ...policy,
      DistributionSyncStatus: 'Error',
    })
    expect(call.url).toBe('/api/ExecSensitivityLabelPolicyRetry')
    expect(call.data).toEqual({
      tenantFilter: 'contoso.com',
      Guid: policy.Guid,
    })
  })

  it('warns that users lose the labels before deleting the policy by its GUID', async () => {
    const remove = action('Delete Policy')
    expect(remove.color).toBe('danger')
    const call = await confirm(remove, policy)
    expect(
      screen.getByText(
        'Delete the label policy Finance team? Users lose these labels in their apps within 24 hours; labels already on content stay.'
      )
    ).toBeTruthy()
    expect(call.url).toBe('/api/RemoveSensitivityLabelPolicy')
    expect(call.data).toEqual({
      tenantFilter: 'contoso.com',
      Guid: policy.Guid,
    })
    expect(remove.relatedQueryKeys).toContain('ListSensitivityLabel*')
  })

  it('sends the individual policy GUIDs when deleting multiple rows', async () => {
    const otherPolicy = {
      ...policy,
      Name: 'Finance team pilot',
      Guid: 'aaaaaaaa-0000-0000-0000-000000000002',
    }
    const call = await confirm(action('Delete Policy'), [policy, otherPolicy])
    expect(call.bulkRequest).toBe(true)
    expect(call.data).toEqual([
      { tenantFilter: 'contoso.com', Guid: policy.Guid },
      { tenantFilter: 'contoso.com', Guid: otherPolicy.Guid },
    ])
  })
})
