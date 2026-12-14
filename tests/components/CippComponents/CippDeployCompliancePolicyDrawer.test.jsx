import React from 'react'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../test-utils'
import {
  api,
  apiCallMock,
  getResult,
  paginatedResult,
  postResult,
} from '../../mocks/api-call'
import { CippDeployCompliancePolicyDrawer } from '../../../src/components/CippComponents/CippDeployCompliancePolicyDrawer'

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

const lockedTemplate = {
  name: 'Seven years locked',
  ExchangeLocation: 'All',
  RestrictiveRetention: true,
  GUID: 'tpl-1',
}
const templates = paginatedResult([], { data: { pages: [[lockedTemplate]] } })
const warning = /Preservation Lock cannot be undone/

async function openWithJson(user, buttonName) {
  await user.click(screen.getByRole('button', { name: buttonName }))
  await user.click(screen.getByRole('textbox', { name: 'Parameters (JSON)' }))
  await user.paste('{"Name":"Seven years","ExchangeLocation":"All"}')
}

describe('CippDeployCompliancePolicyDrawer', () => {
  beforeEach(() => {
    const tenants = getResult({
      data: [
        {
          displayName: 'Test tenant',
          defaultDomainName: 'testdomain.com',
          customerId: 'test',
        },
        {
          displayName: 'Fabrikam',
          defaultDomainName: 'fabrikam.com',
          customerId: 'fabrikam',
        },
      ],
    })
    const groups = getResult()
    api.get = ({ url }) =>
      url.startsWith('/api/ListTenants') ? tenants : groups
    api.paginated = paginatedResult()
    api.post = postResult()
  })

  it('deploys a retention policy without the lock while the switch is off', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippDeployCompliancePolicyDrawer mode="RetentionCompliancePolicy" />
    )
    await openWithJson(user, 'Deploy Retention Policy')

    expect(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    ).not.toBeChecked()
    expect(screen.queryByText(warning)).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText('I understand this cannot be undone')
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Deploy' }))
    await waitFor(() => expect(api.post.mutate).toHaveBeenCalledTimes(1))
    const { url, data } = api.post.mutate.mock.calls[0][0]
    expect(url).toBe('/api/AddRetentionCompliancePolicy')
    expect(data.PreservationLock).toBe(false)
    expect(data).not.toHaveProperty('PreservationLockConfirmed')
  }, 30000)

  it('keeps Deploy disabled until the lock is confirmed, then sends it', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippDeployCompliancePolicyDrawer mode="RetentionCompliancePolicy" />
    )
    await openWithJson(user, 'Deploy Retention Policy')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Deploy' })).toBeEnabled()
    )

    await user.click(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    )
    expect(screen.getByText(warning)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deploy' })).toBeDisabled()

    await user.click(
      screen.getByLabelText('I understand this cannot be undone')
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Deploy' })).toBeEnabled()
    )
    await user.click(screen.getByRole('button', { name: 'Deploy' }))

    await waitFor(() => expect(api.post.mutate).toHaveBeenCalledTimes(1))
    const { data } = api.post.mutate.mock.calls[0][0]
    expect(data.PreservationLock).toBe(true)
    expect(data).not.toHaveProperty('PreservationLockConfirmed')
  }, 30000)

  it('asks for a fresh confirmation after a deploy that did not apply the lock', async () => {
    const mutate = vi.fn()
    api.post = function useFailingDeploy() {
      const [isError, setIsError] = React.useState(false)
      mutate.mockImplementation(() => setIsError(true))
      return postResult({ mutate, isError })
    }
    const user = userEvent.setup()
    renderWithProviders(
      <CippDeployCompliancePolicyDrawer mode="RetentionCompliancePolicy" />
    )
    await openWithJson(user, 'Deploy Retention Policy')
    await user.click(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    )
    await user.click(
      screen.getByLabelText('I understand this cannot be undone')
    )
    await user.click(screen.getByRole('button', { name: 'Deploy' }))

    await waitFor(() =>
      expect(
        screen.getByLabelText('I understand this cannot be undone')
      ).not.toBeChecked()
    )
    expect(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    ).toBeChecked()
    expect(screen.getByRole('button', { name: 'Deploy' })).toBeDisabled()
    expect(mutate).toHaveBeenCalledTimes(1)
  }, 30000)

  it('uses each confirmation once even if Deploy is activated twice before the request updates', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippDeployCompliancePolicyDrawer mode="RetentionCompliancePolicy" />
    )
    await openWithJson(user, 'Deploy Retention Policy')
    await user.click(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    )
    await user.click(
      screen.getByLabelText('I understand this cannot be undone')
    )

    const deploy = screen.getByRole('button', { name: 'Deploy' })
    expect(deploy).toBeEnabled()
    await act(async () => {
      deploy.click()
      deploy.click()
    })

    expect(api.post.mutate).toHaveBeenCalledTimes(1)
    expect(deploy).toBeDisabled()
  }, 30000)

  it('says a lock on a new policy may need a second deploy', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippDeployCompliancePolicyDrawer mode="RetentionCompliancePolicy" />
    )
    await openWithJson(user, 'Deploy Retention Policy')
    await user.click(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    )

    expect(
      screen.getByText(
        /only after the policy has finished distributing, so a second deploy with this switch on may be needed\. On an existing policy, CIPP checks the enabled setting and retention rule settings/
      )
    ).toBeInTheDocument()
  }, 30000)

  it('clears the confirmation when the lock is switched off', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippDeployCompliancePolicyDrawer mode="RetentionCompliancePolicy" />
    )
    await openWithJson(user, 'Deploy Retention Policy')

    await user.click(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    )
    await user.click(
      screen.getByLabelText('I understand this cannot be undone')
    )
    await user.click(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    )
    await user.click(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    )

    expect(
      screen.getByLabelText('I understand this cannot be undone')
    ).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Deploy' })).toBeDisabled()
  }, 30000)

  it.each(['the template', 'the policy JSON', 'the selected tenants'])(
    'requires fresh lock confirmation after changing %s',
    async (changedField) => {
      api.paginated = templates
      const user = userEvent.setup()
      renderWithProviders(
        <CippDeployCompliancePolicyDrawer mode="RetentionCompliancePolicy" />
      )
      await openWithJson(user, 'Deploy Retention Policy')

      const applyLock = screen.getByLabelText(
        'Apply Preservation Lock (permanent)'
      )
      await user.click(applyLock)
      const confirm = screen.getByLabelText(
        'I understand this cannot be undone'
      )
      await user.click(confirm)
      const deploy = screen.getByRole('button', { name: 'Deploy' })
      expect(deploy).toBeEnabled()

      if (changedField === 'the template') {
        await user.click(
          screen.getByRole('combobox', { name: 'Select a template (optional)' })
        )
        await user.click(
          await screen.findByRole('option', { name: 'Seven years locked' })
        )
      } else if (changedField === 'the policy JSON') {
        const parameters = screen.getByRole('textbox', {
          name: 'Parameters (JSON)',
        })
        await user.clear(parameters)
        await user.click(parameters)
        await user.paste('{"Name":"Different policy","ExchangeLocation":"All"}')
      } else {
        await user.click(
          screen.getByRole('combobox', { name: 'Select Tenants' })
        )
        await user.click(
          await screen.findByRole('option', { name: 'Fabrikam (fabrikam.com)' })
        )
      }

      expect(applyLock).toBeChecked()
      expect(confirm).not.toBeChecked()
      expect(deploy).toBeDisabled()
      expect(api.post.mutate).not.toHaveBeenCalled()

      await user.click(confirm)
      await user.click(deploy)
      expect(api.post.mutate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ PreservationLock: true }),
        })
      )
    },
    30000
  )

  it('says a locked template is deployed without the lock unless the switch is on', async () => {
    api.paginated = templates
    const user = userEvent.setup()
    renderWithProviders(
      <CippDeployCompliancePolicyDrawer mode="RetentionCompliancePolicy" />
    )
    await user.click(
      screen.getByRole('button', { name: 'Deploy Retention Policy' })
    )
    expect(
      screen.queryByText(/captured from a policy with Preservation Lock/)
    ).not.toBeInTheDocument()

    await user.click(
      screen.getByRole('combobox', { name: 'Select a template (optional)' })
    )
    await user.click(
      await screen.findByRole('option', { name: 'Seven years locked' })
    )

    expect(
      screen.getByText(/captured from a policy with Preservation Lock/)
    ).toBeInTheDocument()
    expect(
      screen.getByLabelText('Apply Preservation Lock (permanent)')
    ).not.toBeChecked()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Deploy' })).toBeEnabled()
    )
    await user.click(screen.getByRole('button', { name: 'Deploy' }))

    await waitFor(() => expect(api.post.mutate).toHaveBeenCalledTimes(1))
    const { data } = api.post.mutate.mock.calls[0][0]
    expect(JSON.parse(data.PowerShellCommand).RestrictiveRetention).toBe(true)
    expect(data.PreservationLock).toBe(false)
  }, 30000)

  it('shows no lock controls and sends no lock field for a DLP policy', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <CippDeployCompliancePolicyDrawer mode="DlpCompliancePolicy" />
    )
    await openWithJson(user, 'Deploy DLP Policy')

    expect(
      screen.queryByLabelText('Apply Preservation Lock (permanent)')
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Deploy' }))
    await waitFor(() => expect(api.post.mutate).toHaveBeenCalledTimes(1))
    const { url, data } = api.post.mutate.mock.calls[0][0]
    expect(url).toBe('/api/AddDlpCompliancePolicy')
    expect(Object.keys(data).sort()).toEqual([
      'PowerShellCommand',
      'TemplateList',
      'selectedTenants',
    ])
  }, 30000)
})
