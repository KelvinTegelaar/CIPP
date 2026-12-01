import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../test-utils'

vi.mock('../../../src/api/ApiCall', async () =>
  (await import('../../mocks/api-call')).apiCallMock()
)
vi.mock('../../../src/components/CippComponents/CippCodeBlock', () => ({
  CippCodeBlock: ({ code }) => <pre data-testid="sent-json">{code}</pre>,
}))
import { api, getResult } from '../../mocks/api-call'
import { ApiGetCall } from '../../../src/api/ApiCall'
import { CippManagedBaselineRequestDetails } from '../../../src/components/CippBaselines/CippManagedBaselineRequestDetails'

const row = {
  requestId: 'request-1',
  tenantFilter: 'contoso.onmicrosoft.com',
  status: ['Waiting on CyberDrain'],
  industry: 'Healthcare',
  clientSize: '50-250 users',
  frameworks: ['CIS'],
  wants: 'Strict sharing.',
  exceptions: 'Front desk scanners.',
  requestedDateTime: 1794000000,
  sentDateTime: 1794000600,
  requestedBy: 'tech@msp.example',
}

const sentResult = getResult({
  data: {
    Results: {
      requestId: 'request-1',
      standards: [
        {
          standard: 'SmartLockout',
          status: 'Drift',
          inBaseline: true,
          differsOn: ['lockoutThreshold', 'products.0', 'products.1'],
        },
        {
          standard: 'OauthConsent',
          status: 'Drift',
          inBaseline: false,
          differsOn: [],
        },
        { standard: 'EnableFIDO2', status: 'Compliant', inBaseline: false },
        { standard: 'Unknown', status: 'No Data', inBaseline: false },
      ],
    },
    Metadata: {
      standardLabels: {
        SmartLockout: 'Configure Smart Lockout',
        OauthConsent: 'Require admin consent',
        EnableFIDO2: 'Enable FIDO2',
      },
      settingLabels: {
        SmartLockout: {
          lockoutThreshold: 'Lockout Threshold (failed attempts)',
        },
      },
    },
  },
})

describe('CippManagedBaselineRequestDetails', () => {
  beforeEach(() => {
    ApiGetCall.mockClear()
    api.get = sentResult
  })

  it('shows where the request stands and what was asked', () => {
    renderWithProviders(<CippManagedBaselineRequestDetails row={row} />)

    expect(
      screen.getByText('Custom baseline from contoso.onmicrosoft.com')
    ).toBeInTheDocument()
    expect(screen.getByText('Waiting on CyberDrain')).toBeInTheDocument()
    expect(screen.getByText('Healthcare')).toBeInTheDocument()
    expect(screen.getByText('CIS')).toBeInTheDocument()
    expect(screen.getByText('CyberDrain builds it')).toBeInTheDocument()
    expect(screen.getByText('Strict sharing.')).toBeInTheDocument()
    expect(screen.getByText('Front desk scanners.')).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Review and Confirm' })
    ).toBeNull()
  })

  it('lists what was sent by outcome, with the names of the standards', async () => {
    renderWithProviders(<CippManagedBaselineRequestDetails row={row} />)

    expect(ApiGetCall.mock.calls[0][0]).toMatchObject({
      url: '/api/ListManagedBaselineRequests',
      data: { requestId: 'request-1' },
    })
    expect(screen.getAllByRole('progressbar')).toHaveLength(3)
    expect(
      screen.getByText('Differs from the CIPP default (2)')
    ).toBeInTheDocument()
    expect(screen.getByText('Already matches (1)')).toBeInTheDocument()
    expect(screen.getByText('Configure Smart Lockout')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Differs on Lockout Threshold (failed attempts), Products'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('In a baseline')).toBeInTheDocument()
    // A standard this CIPP has no name for keeps its own.
    expect(screen.getByText('Unknown')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Find a standard'), 'fido')

    expect(screen.getByText('Enable FIDO2')).toBeInTheDocument()
    expect(screen.queryByText('Configure Smart Lockout')).toBeNull()
  })

  it('still shows exactly what was sent', () => {
    renderWithProviders(<CippManagedBaselineRequestDetails row={row} />)

    expect(screen.getByText('Exactly What Was Sent')).toBeInTheDocument()
    expect(screen.getByTestId('sent-json').textContent).toContain(
      '"standard": "SmartLockout"'
    )
    expect(screen.getByTestId('sent-json').textContent).not.toContain(
      'standardLabels'
    )
  })

  it('offers the review once the baseline is delivered, and the guide when there is one', async () => {
    const onOpenGuide = vi.fn()
    renderWithProviders(
      <CippManagedBaselineRequestDetails
        row={{
          ...row,
          ready: true,
          status: ['Completed - ready to confirm'],
          engineerNotes: 'Two stages.',
        }}
        onOpenGuide={onOpenGuide}
      />
    )

    expect(
      screen.getByRole('link', { name: 'Review and Confirm' })
    ).toHaveAttribute(
      'href',
      '/tenant/baselines/template?managedRequest=request-1'
    )
    expect(screen.getByText('Two stages.')).toBeInTheDocument()

    await userEvent.click(
      screen.getByRole('button', { name: 'Implementation Guide' })
    )
    expect(onOpenGuide).toHaveBeenCalledTimes(1)
  })

  it('says why a request failed instead of showing the steps', () => {
    renderWithProviders(
      <CippManagedBaselineRequestDetails
        row={{
          ...row,
          status: ['Failed'],
          error: 'Data collection did not finish.',
        }}
      />
    )

    expect(
      screen.getByText('Data collection did not finish.')
    ).toBeInTheDocument()
    expect(screen.queryByText('CyberDrain builds it')).toBeNull()
  })

  it('shows how far the comparison is while it runs', () => {
    renderWithProviders(
      <CippManagedBaselineRequestDetails
        row={{
          ...row,
          sentDateTime: null,
          status: ['Waiting on data collection'],
          collected: 40,
          total: 200,
        }}
      />
    )

    expect(screen.getByText('40 of 200 standards compared')).toBeInTheDocument()
    expect(screen.getByText('Exactly What Will Be Sent')).toBeInTheDocument()
  })
})
