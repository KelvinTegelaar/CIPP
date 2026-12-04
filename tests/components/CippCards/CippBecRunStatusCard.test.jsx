import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import { renderWithProviders } from '../../test-utils'
import { CippBecRunStatusCard } from '../../../src/components/CippCards/CippBecRunStatusCard'

vi.mock('react-time-ago', () => ({
  default: ({ date }) => (
    <span data-testid="timeago">{date.toISOString()}</span>
  ),
}))
vi.mock(
  '../../../src/components/CippComponents/CippBecContainmentDrawer',
  () => ({
    CippBecContainmentDrawer: ({ buttonText, disabled }) => (
      <button disabled={disabled}>{buttonText}</button>
    ),
  })
)

const base = {
  userPrincipalName: 'victim@contoso.com',
  userId: 'u1',
  tenantFilter: 'contoso.com',
}

describe('CippBecRunStatusCard', () => {
  it('starts nothing by itself and offers one investigation button when the user has no runs', async () => {
    const onStart = vi.fn()
    renderWithProviders(
      <CippBecRunStatusCard {...base} state="none" onStart={onStart} />
    )
    expect(
      screen.getByText(/No investigation has been run for this user yet/i)
    ).toBeInTheDocument()
    expect(screen.getByText('No runs yet')).toBeInTheDocument()
    expect(screen.getByText('victim@contoso.com')).toBeInTheDocument()
    expect(screen.queryByText(/quick check/i)).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: /run investigation/i })
    )
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(
      screen.queryByRole('button', { name: /contain user/i })
    ).not.toBeInTheDocument()
  })

  it('offers start and end pickers for a custom range and holds the run until it has a start', () => {
    const card = (runWindow) => (
      <LocalizationProvider dateAdapter={AdapterDateFns}>
        <CippBecRunStatusCard
          {...base}
          state="none"
          onStart={vi.fn()}
          onRunWindowChange={vi.fn()}
          runWindow={runWindow}
        />
      </LocalizationProvider>
    )
    const first = renderWithProviders(card({ value: 'custom' }))
    expect(screen.getAllByText('Start').length).toBeGreaterThan(0)
    expect(
      screen.getAllByText('End (leave empty for now)').length
    ).toBeGreaterThan(0)
    expect(
      screen.getByText(
        'Without Entra ID P1/P2, sign-in logs are unavailable and directory audit logs only go back 7 days (30 with).'
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /run investigation/i })
    ).toBeDisabled()
    first.unmount()
    const second = renderWithProviders(
      card({ value: 'custom', start: 1764666000, end: null })
    )
    expect(
      screen.getByRole('button', { name: /run investigation/i })
    ).toBeEnabled()
    second.unmount()
    renderWithProviders(card({ value: '4h' }))
    expect(screen.queryByText('Start')).not.toBeInTheDocument()
  })

  it('shows a queued run as waiting for a worker, with the start button disabled', () => {
    renderWithProviders(
      <CippBecRunStatusCard
        {...base}
        state="waiting"
        caseId="BEC-1"
        scope="Full"
        poll={{
          Waiting: true,
          CaseId: 'BEC-1',
          RequestedAt: '2026-08-23T08:00:00Z',
          Progress: {
            Name: 'victim@contoso.com',
            Status: 'queued',
            Steps: [
              {
                Title: 'Unified audit log',
                Status: 'pending',
                Message: 'Waiting for deployment to start',
              },
              {
                Title: 'Sign-ins',
                Status: 'pending',
                Message: 'Waiting for deployment to start',
              },
            ],
          },
        }}
        onStart={vi.fn()}
      />
    )
    expect(
      screen.getByText('Queued - waiting for a worker')
    ).toBeInTheDocument()
    expect(
      screen.getByText(/waits for a background worker/i)
    ).toBeInTheDocument()
    expect(screen.getByText('Unified audit log')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /run investigation/i })
    ).toBeDisabled()
    // containment can run against the case while the investigation does
    expect(screen.getByRole('button', { name: /contain user/i })).toBeEnabled()
  })

  it('shows the running phase and the step list once a worker has the run', () => {
    renderWithProviders(
      <CippBecRunStatusCard
        {...base}
        state="waiting"
        caseId="BEC-1"
        scope="Full"
        poll={{
          Waiting: true,
          CaseId: 'BEC-1',
          StartedAt: '2026-08-23T08:00:20Z',
          Progress: {
            Name: 'victim@contoso.com',
            Status: 'running',
            Steps: [
              {
                Title: 'Unified audit log',
                Status: 'succeeded',
                Message: 'Done',
              },
              {
                Title: 'Sign-ins',
                Status: 'running',
                Message: 'Reading sign-ins and mobile devices',
              },
              { Title: 'Score', Status: 'pending', Message: '' },
            ],
          },
        }}
        onStart={vi.fn()}
      />
    )
    expect(screen.getByText('Running - step 2 of 3')).toBeInTheDocument()
    expect(
      screen.getByText(/Sign-ins: Reading sign-ins and mobile devices/)
    ).toBeInTheDocument()
    expect(screen.getByText('Case BEC-1')).toBeInTheDocument()
    expect(screen.queryByText(/Quick check/)).not.toBeInTheDocument()
  })

  it('shows the failure and the phase it failed in', () => {
    renderWithProviders(
      <CippBecRunStatusCard
        {...base}
        state="error"
        caseId="BEC-2"
        poll={{
          Waiting: false,
          Error: 'bulk blew up',
          Progress: {
            Status: 'failed',
            Steps: [
              {
                Title: 'Tenant sign-ins',
                Status: 'failed',
                Message: 'bulk blew up',
              },
            ],
          },
        }}
        onStart={vi.fn()}
      />
    )
    expect(screen.getAllByText('Failed').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/bulk blew up/).length).toBeGreaterThanOrEqual(1)
    expect(
      screen.getByText(/Failed during: Tenant sign-ins/)
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /run a new investigation/i })
    ).toBeEnabled()
  })
})
