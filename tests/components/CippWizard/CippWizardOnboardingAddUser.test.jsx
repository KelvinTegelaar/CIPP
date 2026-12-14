import React, { useEffect, useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { renderWithProviders } from '../../test-utils'
import { CippWizardOnboardingAddUser } from '../../../src/components/CippWizard/CippWizardOnboardingAddUser'

vi.mock('../../../src/api/ApiCall', async () =>
  (await import('../../mocks/api-call')).apiCallMock()
)

vi.mock('../../../src/components/CippWizard/CippWizardStepButtons', () => ({
  __esModule: true,
  default: () => <div data-testid="CippWizardStepButtons" />,
  CippWizardStepButtons: () => <div data-testid="CippWizardStepButtons" />,
}))

// The Add User form selects the tenant's default template on load; only that part matters here.
vi.mock('../../../src/components/CippFormPages/CippAddEditUser', () => ({
  __esModule: true,
  default: function AddEditUserStub({ formControl }) {
    useEffect(() => {
      formControl.setValue('userTemplate', {
        label: 'Default',
        value: 'template-default',
        addedFields: {
          GUID: 'template-default',
          defaultForTenant: true,
          provisionOneDrive: true,
          enableArchive: true,
          mailboxLocale: 'da-DK',
        },
      })
    }, [formControl])
    return null
  },
}))

let wizardForm = null
let setShown = null
function Harness() {
  const formControl = useForm({
    mode: 'onChange',
    defaultValues: {
      tenantFilter: { label: 'testdomain.com', value: 'testdomain.com' },
    },
  })
  const [shown, setShownState] = useState(true)
  useEffect(() => {
    wizardForm = formControl
    setShown = setShownState
  }, [formControl])
  return shown ? (
    <CippWizardOnboardingAddUser
      formControl={formControl}
      currentStep={2}
      lastStep={2}
      onPreviousStep={() => {}}
      onNextStep={() => {}}
    />
  ) : null
}

describe('CippWizardOnboardingAddUser - default template setup', () => {
  beforeEach(() => {
    wizardForm = null
  })

  it('turns on the setup switches the default template asks for', async () => {
    renderWithProviders(<Harness />)
    await waitFor(() =>
      expect(wizardForm.getValues('HIDDEN_setup.provisionOneDrive')).toBe(true)
    )
    expect(wizardForm.getValues('HIDDEN_setup.enableArchive')).toBe(true)
    expect(wizardForm.getValues('HIDDEN_setup.locale')).toMatchObject({
      value: 'da-DK',
    })
  })

  it('keeps a switch the technician turned off when the step is shown again', async () => {
    renderWithProviders(<Harness />)
    await waitFor(() =>
      expect(wizardForm.getValues('HIDDEN_setup.provisionOneDrive')).toBe(true)
    )
    await act(() =>
      wizardForm.setValue('HIDDEN_setup.provisionOneDrive', false)
    )

    await act(() => setShown(false))
    await act(() => setShown(true))

    await waitFor(() =>
      expect(wizardForm.getValues('HIDDEN_setup.enableArchive')).toBe(true)
    )
    expect(wizardForm.getValues('HIDDEN_setup.provisionOneDrive')).toBe(false)
  })
})
