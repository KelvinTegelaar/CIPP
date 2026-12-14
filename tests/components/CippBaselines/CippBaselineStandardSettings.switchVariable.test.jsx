import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { renderWithProviders } from '../../test-utils'
import {
  CippBaselineStandardSettings,
  variableBindingProblem,
} from '../../../src/components/CippBaselines/CippBaselineStandardSettings'

const variableOptions = [
  { label: '%AllowIt%', value: '%AllowIt%', variableType: 'boolean' },
  { label: '%SiteName%', value: '%SiteName%', variableType: 'string' },
  { label: '%Days%', value: '%Days%', variableType: 'integer' },
]
vi.mock('../../../src/hooks/use-custom-variables', () => ({
  useCustomVariableOptions: () => ({
    options: variableOptions,
    isLoading: false,
    isError: false,
  }),
}))

const standard = {
  name: 'Probe',
  variables: {
    enabled: { type: 'switch', label: 'Feature enabled', default: false },
  },
}

const Harness = ({ initialValues, valuesRef }) => {
  const formControl = useForm({ mode: 'onChange' })
  React.useEffect(() => {
    valuesRef.current = () => formControl.getValues('settings.Probe.enabled')
  })
  return (
    <CippBaselineStandardSettings
      standard={standard}
      formControl={formControl}
      namePrefix="settings.Probe"
      initialValues={initialValues}
    />
  )
}

describe('variableBindingProblem', () => {
  it.each([
    [true, null],
    ['', null],
    [
      null,
      'no custom variable is picked. Pick one, or switch back to a fixed value',
    ],
    ['%AllowIt%', null],
    [{ label: '%AllowIt%', value: '%AllowIt%' }, null],
    [
      '%SiteName%',
      '%SiteName% is a string variable, but a switch needs a boolean one',
    ],
    ['%Gone%', '%Gone% is not a custom variable'],
  ])('%j -> %j', (value, expected) => {
    expect(variableBindingProblem(value, variableOptions)).toBe(expected)
  })

  it.each([
    [90, null],
    [null, null],
    ['%Days%', null],
    [
      '%AllowIt%',
      '%AllowIt% is a boolean variable, but a number field needs a number one',
    ],
  ])('number field: %j -> %j', (value, expected) => {
    expect(variableBindingProblem(value, variableOptions, 'number')).toBe(
      expected
    )
  })
})

describe('CippBaselineStandardSettings number bound to a custom variable', () => {
  const numberStandard = {
    name: 'Probe',
    variables: { days: { type: 'number', label: 'Days', default: 30 } },
  }
  const NumberHarness = ({ initialValues, valuesRef }) => {
    const formControl = useForm({ mode: 'onChange' })
    React.useEffect(() => {
      valuesRef.current = () => formControl.getValues('settings.Probe.days')
    })
    return (
      <CippBaselineStandardSettings
        standard={numberStandard}
        formControl={formControl}
        namePrefix="settings.Probe"
        initialValues={initialValues}
      />
    )
  }

  it('offers only integer variables, and swaps back to a fixed number', async () => {
    const user = userEvent.setup()
    const valuesRef = {}
    renderWithProviders(
      <NumberHarness initialValues={{ days: 60 }} valuesRef={valuesRef} />
    )
    expect(screen.getByRole('spinbutton', { name: 'Days' })).toHaveValue(60)

    await user.click(
      screen.getByRole('button', { name: 'Use a custom variable' })
    )
    await user.click(screen.getByRole('combobox', { name: 'Days' }))
    expect(screen.queryByRole('option', { name: /%AllowIt%/ })).toBeNull()
    await user.click(await screen.findByRole('option', { name: /%Days%/ }))
    expect(valuesRef.current()?.value).toBe('%Days%')

    await user.click(screen.getByRole('button', { name: 'Use a fixed value' }))
    expect(valuesRef.current()).toBe(30)
    expect(screen.getByRole('spinbutton', { name: 'Days' })).toHaveValue(30)
  })

  it('opens a saved variable in variable mode', () => {
    renderWithProviders(
      <NumberHarness initialValues={{ days: '%Days%' }} valuesRef={{}} />
    )
    expect(screen.getByRole('combobox', { name: 'Days' })).toHaveValue('%Days%')
    expect(screen.queryByRole('spinbutton')).toBeNull()
  })
})

describe('CippBaselineStandardSettings switch bound to a custom variable', () => {
  it('opens a saved variable in variable mode', async () => {
    const valuesRef = {}
    renderWithProviders(
      <Harness initialValues={{ enabled: '%AllowIt%' }} valuesRef={valuesRef} />
    )
    expect(
      screen.getByRole('combobox', { name: 'Feature enabled' })
    ).toHaveValue('%AllowIt%')
    expect(screen.queryByRole('switch')).toBeNull()
    await waitFor(() =>
      expect(valuesRef.current()?.value ?? valuesRef.current()).toBe(
        '%AllowIt%'
      )
    )
  })

  it('offers only boolean variables, and swaps back to a fixed value', async () => {
    const user = userEvent.setup()
    const valuesRef = {}
    renderWithProviders(
      <Harness initialValues={{ enabled: true }} valuesRef={valuesRef} />
    )
    expect(
      screen.getByRole('switch', { name: /Feature enabled/ })
    ).toBeChecked()

    await user.click(
      screen.getByRole('button', { name: 'Use a custom variable' })
    )
    await user.click(screen.getByRole('combobox', { name: 'Feature enabled' }))
    expect(screen.queryByRole('option', { name: /%SiteName%/ })).toBeNull()
    await user.click(await screen.findByRole('option', { name: /%AllowIt%/ }))
    expect(valuesRef.current()?.value).toBe('%AllowIt%')

    await user.click(screen.getByRole('button', { name: 'Use a fixed value' }))
    expect(valuesRef.current()).toBe(false)
    expect(
      screen.getByRole('switch', { name: /Feature enabled/ })
    ).not.toBeChecked()
  })

  it('keeps a locked switch fixed with no variable option', () => {
    const lockedStandard = {
      name: 'Probe',
      variables: { enabled: { ...standard.variables.enabled, locked: true } },
    }
    const LockedHarness = () => {
      const formControl = useForm()
      return (
        <CippBaselineStandardSettings
          standard={lockedStandard}
          formControl={formControl}
          namePrefix="settings.Probe"
        />
      )
    }
    renderWithProviders(<LockedHarness />)
    expect(
      screen.getByRole('switch', { name: /Feature enabled/ })
    ).toBeDisabled()
    expect(
      screen.queryByRole('button', { name: 'Use a custom variable' })
    ).toBeNull()
  })
})
