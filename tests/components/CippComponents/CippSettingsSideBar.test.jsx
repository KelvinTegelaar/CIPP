import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { renderWithProviders } from '../../test-utils'

vi.mock('../../../src/api/ApiCall', async () => (await import('../../mocks/api-call')).apiCallMock())
import { api, postResult } from '../../mocks/api-call'

import { CippSettingsSideBar } from '../../../src/components/CippComponents/CippSettingsSideBar'

const handleUpdate = vi.fn()
vi.mock('../../../src/hooks/use-settings', () => ({ useSettings: () => ({ handleUpdate }) }))

const Harness = ({ orgMode }) => {
  const formcontrol = useForm({
    defaultValues: {
      tableViewMode: { value: 'table', label: 'Always classic table' },
      tablePageSize: { value: '50', label: '50' },
      enforced: { usageLocation: true, portalLinks: false },
    },
  })
  return <CippSettingsSideBar formcontrol={formcontrol} orgMode={orgMode} />
}

const save = async (orgMode) => {
  const user = userEvent.setup()
  api.post = postResult()
  renderWithProviders(<Harness orgMode={orgMode} />)
  await user.click(await screen.findByRole('button', { name: /save changes/i }))
  await waitFor(() => expect(api.post.mutate).toHaveBeenCalled())
  return api.post.mutate.mock.calls[0][0]
}

describe('CippSettingsSideBar', () => {
  it('saves for the signed-in user and keeps the table view in this browser', async () => {
    const payload = await save(false)
    expect(payload.url).toBe('/api/ExecUserSettings')
    expect(payload.data.user).toBeUndefined()
    expect(payload.data.currentSettings.tablePageSize).toEqual({ value: '50', label: '50' })
    expect(payload.data.currentSettings.tableViewMode).toBeUndefined()
    expect(handleUpdate).toHaveBeenCalledWith({
      tableViewMode: { value: 'table', label: 'Always classic table' },
    })
  })

  it('saves organisation defaults with the enforced setting names', async () => {
    const payload = await save(true)
    expect(payload.url).toBe('/api/ExecUserDefaults')
    expect(payload.data.enforcedSettings).toEqual(['usageLocation'])
  })
})
