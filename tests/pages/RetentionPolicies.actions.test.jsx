import React from 'react'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test-utils'
import { api, getResult } from '../mocks/api-call'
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

import Page from '../../src/pages/security/compliance/retention/index.jsx'

const appPolicy = {
  Name: 'Teams chats 7 years',
  Type: 'AppRetention',
  Enabled: true,
}
const classicPolicy = { Name: 'Mail 7 years', Type: 'Hold', Enabled: false }

const emptyGet = getResult()

describe('Retention policies page - row actions', () => {
  let post

  beforeEach(() => {
    post = {
      mutate: vi.fn(),
      reset: vi.fn(),
      isPending: false,
      isSuccess: false,
      data: undefined,
    }
    api.post = post
    api.get = () => emptyGet
    const { unmount } = renderWithProviders(<Page />)
    unmount()
  })

  const confirm = async (label, row) => {
    const action = tableProps.current.actions.find(
      (entry) => entry.label === label
    )
    const user = userEvent.setup()
    renderWithProviders(
      <CippApiDialog
        createDialog={{ open: true, handleClose: vi.fn() }}
        title={label}
        api={action}
        row={row}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(post.mutate).toHaveBeenCalledTimes(1))
    return post.mutate.mock.calls[0][0]
  }

  it.each([
    [
      'Disable Policy',
      'an app',
      appPolicy,
      '/api/EditRetentionCompliancePolicy',
    ],
    [
      'Enable Policy',
      'a classic',
      classicPolicy,
      '/api/EditRetentionCompliancePolicy',
    ],
    [
      'Delete Policy',
      'an app',
      appPolicy,
      '/api/RemoveRetentionCompliancePolicy',
    ],
    [
      'Delete Policy',
      'a classic',
      classicPolicy,
      '/api/RemoveRetentionCompliancePolicy',
    ],
  ])(
    '%s sends the Type of %s retention policy',
    async (label, _kind, row, url) => {
      const call = await confirm(label, row)
      expect(call.url).toBe(url)
      expect(call.data).toMatchObject({ Identity: row.Name, Type: row.Type })
    }
  )

  it('offers Create template based on policy only on classic policies', () => {
    const capture = tableProps.current.actions.find(
      (entry) => entry.label === 'Create template based on policy'
    )
    expect(capture.condition?.(appPolicy)).toBe(false)
    expect(capture.condition?.(classicPolicy)).toBe(true)
  })

  it('sends each selected row with its own Type in bulk', async () => {
    const call = await confirm('Delete Policy', [appPolicy, classicPolicy])
    expect(call.bulkRequest).toBe(true)
    expect(call.data.map((item) => [item.Identity, item.Type])).toEqual([
      ['Teams chats 7 years', 'AppRetention'],
      ['Mail 7 years', 'Hold'],
    ])
  })
})
