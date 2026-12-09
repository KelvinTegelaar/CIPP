import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../test-utils'
import router from '../mocks/next-router'
import fixture from '../mocks/baseline-tenant-fixture.json'

vi.mock('../../src/api/ApiCall', async () =>
  (await import('../mocks/api-call')).apiCallMock()
)
import { api, getResult, postResult } from '../mocks/api-call'

import Page from '../../src/pages/tenant/baselines/template.jsx'

// A number field bound to a variable on a standard nobody expands, so its field never mounts:
// only the save check can catch it.
const probeStandard = {
  name: 'ProbeRetention',
  label: 'Probe Retention',
  cat: 'Exchange Standards',
  impact: 'Low Impact',
  requiredCapabilities: [],
  secureScoreImpact: 0,
  compare: 'subset',
  variables: {
    days: {
      type: 'number',
      label: 'Retention days',
      default: 120,
      recommended: 120,
    },
  },
  expected: { RetentionDays: '%days%' },
  read: { cacheType: 'ExoTransportConfig' },
  remediate: { executor: 'ProbeRetention', days: '%days%' },
}

const baselineWith = (value) => ({
  ...fixture.baseline,
  stages: fixture.baseline.stages.map((stage, index) => ({
    ...stage,
    standards:
      index === 0 ? [...stage.standards, 'ProbeRetention'] : stage.standards,
    standardsConfig:
      index === 0
        ? [
            ...stage.standardsConfig,
            {
              standard: 'ProbeRetention',
              instance: 'ProbeRetention',
              variables: { days: value },
              remediateEnabled: false,
              alertEnabled: false,
              alertOnRemediate: false,
            },
          ]
        : stage.standardsConfig,
  })),
})

const variablesResult = getResult({
  data: {
    Results: [
      { Variable: '%TextVar%', VariableType: 'string', Type: 'custom' },
      { Variable: '%IntVar%', VariableType: 'integer', Type: 'custom' },
    ],
  },
})
const definitionsResult = getResult({
  data: [...fixture.definitions, probeStandard],
})
const emptyResult = getResult({ isSuccess: false })
const renderWith = (value) => {
  const baselinesResult = getResult({ data: [baselineWith(value)] })
  api.get = (opts) => {
    if (opts?.url === '/api/ListBaselines') return baselinesResult
    if (opts?.url === '/api/ListBaselineStandards') return definitionsResult
    if (opts?.url?.startsWith('/api/ListCustomVariables'))
      return variablesResult
    return emptyResult
  }
  api.post = () => postResult()
  router.query = { id: fixture.baseline.GUID }
  router.pathname = '/tenant/baselines/template'
  renderWithProviders(<Page />)
}

describe('Baseline template editor - numbers bound to a custom variable', () => {
  it('blocks saving when a number uses a variable that is not a number', async () => {
    const user = userEvent.setup()
    renderWith('%TextVar%')
    await waitFor(() =>
      expect(screen.getByText('Probe Retention')).toBeInTheDocument()
    )

    await user.click(screen.getByRole('button', { name: /Save Baseline/ }))

    expect(
      await screen.findByText(
        /%TextVar% is a string variable, but a number field needs a number one/
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/Save this baseline\?/)).toBeNull()
  }, 30000)

  it('saves a number left blank, which uses its default', async () => {
    const user = userEvent.setup()
    renderWith(null)
    await waitFor(() =>
      expect(screen.getByText('Probe Retention')).toBeInTheDocument()
    )

    await user.click(screen.getByRole('button', { name: /Save Baseline/ }))

    expect(await screen.findByText(/Save this baseline\?/)).toBeInTheDocument()
    expect(screen.queryByText(/Fix these settings before saving/)).toBeNull()
  }, 30000)

  it('saves when the number uses an integer variable', async () => {
    const user = userEvent.setup()
    renderWith('%IntVar%')
    await waitFor(() =>
      expect(screen.getByText('Probe Retention')).toBeInTheDocument()
    )

    await user.click(screen.getByRole('button', { name: /Save Baseline/ }))

    expect(await screen.findByText(/Save this baseline\?/)).toBeInTheDocument()
    expect(screen.queryByText(/Fix these settings before saving/)).toBeNull()
  }, 30000)
})

