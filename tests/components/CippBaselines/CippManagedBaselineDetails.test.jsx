import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../test-utils'

vi.mock('../../../src/api/ApiCall', async () =>
  (await import('../../mocks/api-call')).apiCallMock()
)
vi.mock('../../../src/components/CippComponents/CippApiDialog', () => ({
  CippApiDialog: ({ createDialog, api, row }) =>
    createDialog.open ? (
      <div>
        dialog: {api.label} for {row.id}
      </div>
    ) : null,
}))
import { api, getResult } from '../../mocks/api-call'
import { ApiGetCall } from '../../../src/api/ApiCall'
import { CippManagedBaselineDetails } from '../../../src/components/CippBaselines/CippManagedBaselineDetails'

const standard = (name, label, category, impact, impactColour) => ({
  name,
  label,
  category,
  impact,
  impactColour,
})

const row = {
  id: 'no-licence',
  name: 'No Licence Required',
  description: 'Everything a tenant without extra licences can enforce.',
  tags: ['No extra licence', 'Alert only'],
  standardsCount: 4,
  version: 2,
  updatedAt: '2026-11-28T20:09:32Z',
  imported: false,
  stages: [
    {
      name: 'Baseline',
      standards: [
        standard(
          'DKIM',
          'Enable DKIM',
          'Exchange Standards',
          'Low Impact',
          'info'
        ),
        standard(
          'SMTP',
          'Disable SMTP Basic Authentication',
          'Exchange Standards',
          'Medium Impact',
          'warning'
        ),
        standard(
          'FIDO2',
          'Enable FIDO2',
          'Entra (AAD) Standards',
          'Low Impact',
          'info'
        ),
      ],
    },
    {
      name: 'Hardening',
      // A single standard arrives as a bare object.
      standards: standard(
        'Reshare',
        'Disable Resharing',
        'SharePoint Standards',
        'High Impact',
        'error'
      ),
    },
  ],
}

const guideResult = getResult({
  data: {
    Results: {
      stages: [
        {
          name: 'Baseline',
          guide: 'Check the devices that send mail.\n\nThen wait a week.',
          communications: [{ title: 'Notice', body: 'Hello' }],
        },
      ],
    },
  },
})

describe('CippManagedBaselineDetails', () => {
  beforeEach(() => {
    ApiGetCall.mockClear()
    api.get = guideResult
  })

  it('shows the facts as tags and numbers', () => {
    renderWithProviders(<CippManagedBaselineDetails row={row} />)

    expect(screen.getByText('No extra licence')).toBeInTheDocument()
    expect(screen.getByText('Alert only')).toBeInTheDocument()
    expect(
      within(screen.getByText('Standards').parentElement).getByText('4')
    ).toBeInTheDocument()
    expect(
      within(screen.getAllByText('Stages')[0].parentElement).getByText('2')
    ).toBeInTheDocument()
  })

  it('shows how many standards each area has, largest first', () => {
    renderWithProviders(<CippManagedBaselineDetails row={row} />)

    const bars = screen.getAllByRole('progressbar')
    expect(bars).toHaveLength(3)
    expect(bars[0]).toHaveAttribute('aria-valuenow', '100')
    expect(bars[1]).toHaveAttribute('aria-valuenow', '50')
  })

  it('lists every standard of every stage, one per line with its impact', () => {
    renderWithProviders(<CippManagedBaselineDetails row={row} />)

    expect(screen.getByText('Stage 1: Baseline')).toBeInTheDocument()
    expect(screen.getByText('Stage 2: Hardening')).toBeInTheDocument()
    expect(screen.getByText('Exchange (2)')).toBeInTheDocument()
    expect(screen.getByText('Entra (AAD) (1)')).toBeInTheDocument()
    expect(screen.getByText('Enable DKIM')).toBeInTheDocument()
    expect(
      screen.getByText('Disable SMTP Basic Authentication')
    ).toBeInTheDocument()
    expect(screen.getByText('Disable Resharing')).toBeInTheDocument()
    expect(screen.getByText('High')).toBeInTheDocument()
  })

  it('narrows the lists while typing in the filter', async () => {
    renderWithProviders(<CippManagedBaselineDetails row={row} />)

    await userEvent.type(screen.getByLabelText('Find a standard'), 'smtp')

    expect(
      screen.getByText('Disable SMTP Basic Authentication')
    ).toBeInTheDocument()
    expect(screen.queryByText('Enable DKIM')).toBeNull()
    expect(
      screen.getByText('No standard in this stage matches.')
    ).toBeInTheDocument()
  })

  it('shows the first part of a stage guide with a way to the rest', async () => {
    const onOpenGuide = vi.fn()
    renderWithProviders(
      <CippManagedBaselineDetails row={row} onOpenGuide={onOpenGuide} />
    )

    expect(ApiGetCall.mock.calls[0][0]).toMatchObject({
      url: '/api/ListManagedBaselineGuide',
      data: { id: 'no-licence' },
      queryKey: 'ManagedBaselineGuide-no-licence',
    })
    expect(
      screen.getByText('Check the devices that send mail.')
    ).toBeInTheDocument()
    expect(screen.queryByText('Then wait a week.')).toBeNull()

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Read the guidance and 1 client message',
      })
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Implementation Guide' })
    )

    expect(onOpenGuide).toHaveBeenCalledTimes(2)
  })

  it('names the template or manual task behind a standard once the guide reply has it', async () => {
    const templates = {
      name: 'Hardening',
      standards: [
        {
          ...standard(
            'ConditionalAccessTemplate',
            'Conditional Access Template',
            'Templates',
            'High Impact',
            'error'
          ),
          title: 'Require MFA for admins',
        },
        {
          ...standard(
            'ConditionalAccessTemplate',
            'Conditional Access Template',
            'Templates',
            'High Impact',
            'error'
          ),
          title: 'Block legacy authentication',
        },
        {
          ...standard('ManualTask', 'Manual Task', 'Manual Tasks', '', ''),
          title: 'Review the admin accounts',
        },
      ],
    }
    api.get = getResult({ data: { Results: { stages: [templates] } } })
    renderWithProviders(<CippManagedBaselineDetails row={row} />)

    expect(screen.getByText('Require MFA for admins')).toBeInTheDocument()
    expect(screen.getByText('Block legacy authentication')).toBeInTheDocument()
    expect(screen.getByText('Review the admin accounts')).toBeInTheDocument()
    expect(screen.getAllByText('Conditional Access Template')).toHaveLength(2)
    expect(screen.queryByText('Disable Resharing')).toBeNull()

    await userEvent.type(screen.getByLabelText('Find a standard'), 'legacy')

    expect(screen.getByText('Block legacy authentication')).toBeInTheDocument()
    expect(screen.queryByText('Require MFA for admins')).toBeNull()
  })

  it('offers to add a baseline that is not added yet, and to edit one that is', async () => {
    const { unmount } = renderWithProviders(
      <CippManagedBaselineDetails row={row} />
    )

    await userEvent.click(
      screen.getByRole('button', { name: 'Add to My Baselines' })
    )
    expect(
      screen.getByText('dialog: Add to My Baselines for no-licence')
    ).toBeInTheDocument()
    unmount()

    renderWithProviders(
      <CippManagedBaselineDetails
        row={{
          ...row,
          imported: true,
          importedVersion: 1,
          baselineGuid: 'abc',
        }}
      />
    )
    expect(
      screen.queryByRole('button', { name: 'Add to My Baselines' })
    ).toBeNull()
    expect(screen.getByRole('link', { name: 'Edit Baseline' })).toHaveAttribute(
      'href',
      '/tenant/baselines/template?id=abc'
    )
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
  })
})
