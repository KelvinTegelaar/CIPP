import React from 'react'
import { act, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { renderWithTheme } from '../../test-utils'
import {
  CippBaselineNextRun,
  formatNextRun,
} from '../../../src/components/CippBaselines/CippBaselineNextRun'

const apiMock = vi.hoisted(() => ({ result: { data: undefined }, props: null }))
vi.mock('../../../src/api/ApiCall', () => ({
  ApiGetCall: (props) => {
    apiMock.props = props
    return apiMock.result
  },
}))

const MINUTE = 60000
const HOUR = 60 * MINUTE
const now = new Date('2026-01-15T10:00:00Z')
const nextRunIn = (ms) => new Date(now.getTime() + ms).toISOString()

beforeEach(() => {
  apiMock.result = { data: undefined }
  apiMock.props = null
})

describe('formatNextRun', () => {
  it('shows hours and minutes while more than an hour away', () => {
    expect(formatNextRun(5 * HOUR + 42 * MINUTE)).toBe('Next run in 5h 42m')
    expect(formatNextRun(HOUR)).toBe('Next run in 1h 0m')
  })

  it('rounds a part minute up, so it never reads a minute short', () => {
    expect(formatNextRun(2 * HOUR + 1000)).toBe('Next run in 2h 1m')
  })

  it('switches to minutes and seconds inside the final hour', () => {
    expect(formatNextRun(HOUR - 1000)).toBe('Next run in 59:59')
    expect(formatNextRun(5000)).toBe('Next run in 0:05')
  })

  it('says the run has started once the time has passed', () => {
    expect(formatNextRun(0)).toBe('Running now')
    expect(formatNextRun(-5 * MINUTE)).toBe('Running now')
  })
})

describe('CippBaselineNextRun', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const renderNow = () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    return renderWithTheme(<CippBaselineNextRun />)
  }

  it('renders nothing on the server, so hydration cannot mismatch', () => {
    apiMock.result = { data: { NextRun: nextRunIn(HOUR) } }
    expect(renderToStaticMarkup(<CippBaselineNextRun />)).toBe('')
  })

  it.each([
    ['still loading', undefined],
    ['the schedule is not known', { NextRun: null, LastRun: null }],
  ])('renders nothing when %s', (_label, data) => {
    apiMock.result = { data }
    renderNow()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })

  it('counts down to the time the server reports, in local time', () => {
    const nextRun = nextRunIn(2 * HOUR + 7 * MINUTE)
    apiMock.result = { data: { NextRun: nextRun } }
    renderNow()

    const dueAt = new Date(nextRun).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    })
    const group = screen.getByRole('group', { name: /next baseline run/i })
    expect(group).toHaveTextContent(`Next run in 2h 7m, due at ${dueAt}`)
    expect(group).not.toHaveAttribute('aria-live')
  })

  it('ticks every second inside the final hour', () => {
    apiMock.result = { data: { NextRun: nextRunIn(90000) } }
    renderNow()
    expect(screen.getByText('Next run in 1:30')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText('Next run in 1:29')).toBeInTheDocument()
  })

  it('reads Running now, with no due time, once the start time has passed', () => {
    apiMock.result = { data: { NextRun: nextRunIn(-30000) } }
    renderNow()

    const group = screen.getByRole('group', { name: /next baseline run/i })
    expect(group).toHaveTextContent('Running now')
    expect(group).not.toHaveTextContent('due at')
  })

  it('asks again every minute while the start time is in the past, else every 10', () => {
    renderNow()
    const interval = apiMock.props.refetchInterval
    expect(interval({ state: { data: { NextRun: nextRunIn(-1000) } } })).toBe(
      MINUTE
    )
    expect(interval({ state: { data: { NextRun: nextRunIn(HOUR) } } })).toBe(
      10 * MINUTE
    )
    expect(interval({ state: { data: { NextRun: null } } })).toBe(10 * MINUTE)
  })

  it('can be reached with the keyboard only when there is a last run to show', () => {
    apiMock.result = {
      data: { NextRun: nextRunIn(HOUR), LastRun: nextRunIn(-HOUR) },
    }
    const { unmount } = renderNow()
    expect(screen.getByRole('group')).toHaveAttribute('tabindex', '0')
    unmount()

    apiMock.result = { data: { NextRun: nextRunIn(HOUR) } }
    renderWithTheme(<CippBaselineNextRun />)
    expect(screen.getByRole('group')).not.toHaveAttribute('tabindex')
  })
})
