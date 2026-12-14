import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, settingsWith } from '../test-utils'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'

const tablePage = vi.hoisted(() => ({ props: null }))
const dataTable = vi.hoisted(() => ({ props: null }))
vi.mock('../../src/api/ApiCall', async () =>
  (await import('../mocks/api-call')).apiCallMock()
)
vi.mock('../../src/components/CippTable/CippDataTable', () => ({
  CippDataTable: (props) => {
    dataTable.props = props
    return null
  },
}))
vi.mock('../../src/components/CippComponents/CippTablePage.jsx', () => ({
  CippTablePage: (props) => {
    tablePage.props = props
    return <div>{props.tableFilter}</div>
  },
}))
import { api, getResult, postResult } from '../mocks/api-call'
import { ApiGetCall } from '../../src/api/ApiCall'
import router from 'next/router'

import Page from '../../src/pages/tenant/baselines/alignment/index.jsx'

const baselinesResult = getResult({
  data: [
    {
      GUID: 'g1',
      templateName: 'Baseline One',
      stages: [{ name: 'Pilot' }, { name: 'Broad' }],
    },
  ],
})
const emptyResult = getResult({ data: { standards: [] } })
const defaultGet = (opts) =>
  opts?.url === '/api/ListBaselines' ? baselinesResult : emptyResult
api.get = defaultGet

const lastAggregateCall = () =>
  ApiGetCall.mock.calls
    .map(([opts]) => opts)
    .filter((opts) => opts?.data?.byStandard)
    .at(-1)

describe('Baseline Alignment tab - by-standard filters', () => {
  afterEach(() => {
    router.query = {}
    delete router.isReady
    api.get = defaultGet
  })

  it('Edit Baseline targets the one baseline a standard resolves from, and hides when it is ambiguous', async () => {
    const standardsResult = getResult({
      data: {
        standards: [
          {
            standardName: 'Single',
            rows: [{ templateId: 'g1' }, { templateId: 'g1' }],
          },
          {
            standardName: 'Mixed',
            rows: [{ templateId: 'g1' }, { templateId: 'g2' }],
          },
        ],
      },
    })
    api.get = (opts) =>
      opts?.data?.byStandard ? standardsResult : defaultGet(opts)
    const user = userEvent.setup()
    renderWithProviders(<Page />)
    await user.click(screen.getByRole('button', { name: /standard view/i }))

    const [single, mixed] = tablePage.props.data
    const editBaseline = tablePage.props.actions.find(
      (action) => action.label === 'Edit Baseline'
    )
    expect(editBaseline.link).toBe('/tenant/baselines/template?id=[templateId]')
    expect(single.templateId).toBe('g1')
    expect(editBaseline.hideCondition(single)).toBe(false)
    expect(mixed.templateId).toBeNull()
    expect(editBaseline.hideCondition(mixed)).toBe(true)
  }, 30000)

  it('Edit Baseline uses the filtered baseline when one is picked', async () => {
    router.query = { view: 'standard', baselineId: 'g2' }
    router.isReady = true
    const standardsResult = getResult({
      data: {
        standards: [
          {
            standardName: 'Mixed',
            rows: [{ templateId: 'g1' }, { templateId: 'g2' }],
          },
        ],
      },
    })
    api.get = (opts) =>
      opts?.data?.byStandard ? standardsResult : defaultGet(opts)
    renderWithProviders(<Page />)
    await screen.findByRole('combobox', { name: 'Baseline' })

    expect(tablePage.props.data[0].templateId).toBe('g2')
  }, 30000)

  it('uses baselineId/stage from the URL and shows the filters only in standard view', async () => {
    router.query = { baselineId: 'g1', stage: '2' }
    const user = userEvent.setup()
    renderWithProviders(<Page />)

    expect(
      screen.queryByRole('combobox', { name: 'Baseline' })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /standard view/i }))

    expect(
      screen.getByRole('combobox', { name: 'Baseline' })
    ).toBeInTheDocument()
    expect(screen.getByText(/scored once per tenant/)).toBeInTheDocument()
    expect(lastAggregateCall()).toEqual(
      expect.objectContaining({
        data: { byStandard: true, baselineId: 'g1', stage: 2 },
        queryKey: 'ListBaselineAlignment-byStandard-g1-2',
      })
    )
  }, 30000)

  it('opens the by-standard view directly from ?view=standard', async () => {
    router.query = { view: 'standard', baselineId: 'g1' }
    router.isReady = true
    renderWithProviders(<Page />)

    expect(
      await screen.findByRole('combobox', { name: 'Baseline' })
    ).toBeInTheDocument()
    expect(lastAggregateCall()).toEqual(
      expect.objectContaining({ data: { byStandard: true, baselineId: 'g1' } })
    )
  }, 30000)

  it('sends the unfiltered request when the URL has no filter', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Page />)
    await user.click(screen.getByRole('button', { name: /standard view/i }))

    expect(lastAggregateCall()).toEqual(
      expect.objectContaining({
        data: { byStandard: true },
        queryKey: 'ListBaselineAlignment-byStandard',
      })
    )
    expect(screen.queryByText(/scored once per tenant/)).not.toBeInTheDocument()
  }, 30000)
  it('runs every assigned baseline for the selected tenant from Tenant View', async () => {
    const post = postResult()
    api.post = post
    const user = userEvent.setup()
    renderWithProviders(<Page />)
    await user.click(
      screen.getByRole('button', { name: 'Run All Assigned Baselines' })
    )
    expect(
      await screen.findByText(
        /Run every baseline assigned to testdomain.com now/
      )
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    const payload = post.mutate.mock.calls.at(-1)[0]
    expect(payload.url).toBe('/api/ExecBaselineRun')
    expect(payload.data).toEqual({
      mode: 'run',
      tenantFilter: 'testdomain.com',
    })
    api.post = postResult()
  }, 30000)

  it('hides Run All Assigned Baselines for All Tenants', async () => {
    renderWithProviders(<Page />, {
      settings: settingsWith({ currentTenant: 'AllTenants' }),
    })
    expect(
      screen.queryByRole('button', { name: 'Run All Assigned Baselines' })
    ).not.toBeInTheDocument()
  }, 30000)

  it('shows the standard description in the Standard Details drawer, and tolerates rows without a definition', async () => {
    const definitions = getResult({
      data: [{ name: 'standards.Known', helpText: 'Blocks legacy sign-in.' }],
    })
    const alignment = getResult({
      data: {
        rows: [
          { standardName: 'standards.Known#1', standardLabel: 'Known' },
          { standardName: 'standards.Unknown', standardLabel: 'Unknown' },
        ],
      },
    })
    api.get = (opts) =>
      opts?.url === '/api/ListBaselineStandards'
        ? definitions
        : opts?.url === '/api/ListBaselineAlignment'
          ? alignment
          : defaultGet(opts)
    renderWithProviders(<Page />)
    const drawer = dataTable.props.offCanvas
    const [known, unknown] = alignment.data.rows

    renderWithProviders(<>{drawer.children(known)}</>)
    expect(screen.getByText('Blocks legacy sign-in.')).toBeInTheDocument()

    const { container } = renderWithProviders(<>{drawer.children(unknown)}</>)
    expect(container.textContent).not.toContain('Blocks legacy sign-in.')
  }, 30000)

  it('offers a tenant override for a standard that has no settings', () => {
    const catalogResult = getResult({
      data: [{ name: 'EnablePronouns', label: 'Enable pronouns' }],
    })
    const alignment = getResult({
      data: { rows: [{ standardName: 'EnablePronouns' }] },
    })
    api.get = (opts) =>
      opts?.url === '/api/ListBaselineStandards'
        ? catalogResult
        : opts?.url === '/api/ListBaselineAlignment'
          ? alignment
          : defaultGet(opts)
    renderWithProviders(<Page />)

    const override = dataTable.props.actions.find(
      (action) => action.label === 'Create Tenant Override'
    )
    const row = { standardName: 'EnablePronouns', sourceTemplate: 'Baseline One' }
    expect(override.condition(row)).toBe(true)
    expect(
      override.condition({ ...row, sourceTemplate: 'Tenant Override' })
    ).toBe(false)
  }, 30000)

  const openAddOverride = async () => {
    const catalogResult = getResult({
      data: [
        {
          name: 'Plain',
          label: 'Plain',
          variables: { level: { type: 'textField', label: 'Level' } },
        },
        { name: 'ManualTask', label: 'Manual task' },
        { name: 'Overridden', label: 'Overridden' },
        { name: 'Extra', label: 'Extra setting' },
        { name: 'Multi', label: 'Multi instance', multiple: true },
      ],
    })
    const alignment = getResult({
      data: {
        rows: [
          {
            standardName: 'Plain',
            standardLabel: 'Plain setting',
            tenantFilter: 'testdomain.com',
            status: 'No Data',
            sourceTemplate: 'Baseline One',
            inheritance: [
              {
                templateName: 'Baseline One',
                value: { level: 'high' },
                remediateEnabled: true,
                alertEnabled: false,
                effective: true,
              },
            ],
          },
          { standardName: 'ManualTask#1', standardLabel: 'Call the customer', sourceTemplate: 'Baseline One' },
          { standardName: 'Overridden', standardLabel: 'Already overridden', sourceTemplate: 'Tenant Override' },
          { standardName: 'Retired', standardLabel: 'No definition', sourceTemplate: 'Baseline One' },
        ],
      },
    })
    api.get = (opts) =>
      opts?.url === '/api/ListBaselineStandards'
        ? catalogResult
        : opts?.url === '/api/ListBaselineAlignment'
          ? alignment
          : defaultGet(opts)
    const post = postResult()
    api.post = post
    const user = userEvent.setup()
    renderWithProviders(
      <LocalizationProvider dateAdapter={AdapterDateFns}>
        <Page />
      </LocalizationProvider>
    )

    await user.click(screen.getByRole('button', { name: 'Add Tenant Override' }))
    await user.click(await screen.findByRole('combobox', { name: 'Standard' }))
    return { user, post }
  }

  it('adds a tenant override for a configured standard picked before any run', async () => {
    const { user, post } = await openAddOverride()
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent)
    expect(options).toEqual(['Plain setting', 'Extra setting (not in an assigned baseline)'])

    await user.click(screen.getByRole('option', { name: 'Plain setting' }))
    expect(await screen.findByDisplayValue('high')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /^Reason/ }), 'Customer exception')
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    const payload = post.mutate.mock.calls.at(-1)[0]
    expect(payload.url).toBe('/api/ExecBaselineOverride')
    expect(payload.data).toEqual({
      action: 'createOverride',
      tenantFilter: 'testdomain.com',
      standard: 'Plain',
      variables: { level: 'high' },
      remediateEnabled: true,
      alertEnabled: false,
      reason: 'Customer exception',
    })
    api.post = postResult()
  }, 30000)

  it('adds a report-only override for a standard no assigned baseline covers', async () => {
    const { user, post } = await openAddOverride()
    await user.click(
      await screen.findByRole('option', { name: 'Extra setting (not in an assigned baseline)' })
    )
    expect(await screen.findByText(/No baseline assigned to this tenant applies/)).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /^Reason/ }), 'Agreed before rollout')
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    expect(post.mutate.mock.calls.at(-1)[0].data).toEqual({
      action: 'createOverride',
      tenantFilter: 'testdomain.com',
      standard: 'Extra',
      variables: {},
      remediateEnabled: false,
      alertEnabled: false,
      reason: 'Agreed before rollout',
    })
    api.post = postResult()
  }, 30000)
})
