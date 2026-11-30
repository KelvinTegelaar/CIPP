import { screen, waitFor } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { renderWithProviders } from '../../test-utils'
import { api, postResult } from '../../mocks/api-call'
import { CippApiDialog } from '../../../src/components/CippComponents/CippApiDialog'
import { CippFormCondition } from '../../../src/components/CippComponents/CippFormCondition'
import {
  CippVariablePreview,
  CippVariableValueField,
  JOIN_INHERITED_FIELD,
  VALUE_FIELD,
  VARIABLE_TYPE_FIELD,
} from '../../../src/components/CippComponents/CippCustomVariables'

vi.mock('../../../src/api/ApiCall', async () =>
  (await import('../../mocks/api-call')).apiCallMock()
)

// The add dialog's type picker holds {label, value}; the edit dialog seeds the row as
// ExecCippReplacemap lists it, a plain VariableType string and the stored JSON Value.
const Harness = ({ VariableType, Value = '' }) => {
  const formControl = useForm({ defaultValues: { VariableType, Value } })
  return <CippVariableValueField formControl={formControl} label="Value" />
}

// The Edit action with the fields CippCustomVariables declares, seeded by CippApiDialog itself.
const EditDialog = ({ row, fields = [VALUE_FIELD, VARIABLE_TYPE_FIELD] }) => (
  <CippApiDialog
    createDialog={{ open: true, handleClose: vi.fn() }}
    title="Edit"
    row={row}
    api={{
      type: 'POST',
      url: '/api/ExecCippReplacemap',
      data: { Action: '!AddEdit' },
      setDefaultValues: true,
    }}
    fields={fields}
  />
)

const valueBox = () => screen.getByRole('textbox', { name: 'Value' })

describe('CippVariableValueField', () => {
  it('gives a list the multi-line box and keeps the single-line box for every other type', () => {
    const { unmount } = renderWithProviders(
      <Harness VariableType={{ label: 'String', value: 'string' }} />
    )
    expect(valueBox().tagName).toBe('INPUT')
    unmount()

    const list = renderWithProviders(
      <Harness VariableType={{ label: 'List', value: 'list' }} />
    )
    expect(valueBox().tagName).toBe('TEXTAREA')
    list.unmount()

    renderWithProviders(<Harness VariableType="collection" />)
    expect(valueBox().tagName).toBe('TEXTAREA')
  })

  it('opens a saved list one value per line instead of as raw JSON', async () => {
    renderWithProviders(
      <Harness VariableType="list" Value='["Head Office","Branch Office"]' />
    )

    await waitFor(() =>
      expect(valueBox()).toHaveValue('Head Office\nBranch Office')
    )
  })

  it('edits a saved list as lines when the dialog seeds the row', async () => {
    renderWithProviders(
      <EditDialog
        row={{
          RowKey: 'officeips',
          Value: '["203.0.113.0/24","198.51.100.10/32"]',
          VariableType: 'list',
        }}
      />
    )

    await waitFor(() =>
      expect(valueBox()).toHaveValue('203.0.113.0/24\n198.51.100.10/32')
    )
    expect(valueBox().tagName).toBe('TEXTAREA')
  })

  it('still pre-fills a string variable when the dialog seeds the row', async () => {
    renderWithProviders(
      <EditDialog
        row={{
          RowKey: 'localadminacct',
          Value: 'LocalAdmin',
          VariableType: 'string',
        }}
      />
    )

    await waitFor(() => expect(valueBox()).toHaveValue('LocalAdmin'))
    expect(valueBox().tagName).toBe('INPUT')
  })

  it('offers the join switch for a list or collection type, and not for any other type', () => {
    const JoinHarness = ({ VariableType }) => {
      const formControl = useForm({ defaultValues: { VariableType } })
      return (
        <CippFormCondition
          {...JOIN_INHERITED_FIELD.condition}
          formControl={formControl}
        >
          <span>join switch</span>
        </CippFormCondition>
      )
    }
    for (const [type, shown] of [
      [{ label: 'List', value: 'list' }, true],
      [
        {
          label: 'Collection (repeats the entry it is in)',
          value: 'collection',
        },
        true,
      ],
      [{ label: 'String', value: 'string' }, false],
    ]) {
      const { unmount } = renderWithProviders(
        <JoinHarness VariableType={type} />
      )
      expect(!!screen.queryByText('join switch')).toBe(shown)
      unmount()
    }
  })
})

describe('JOIN_INHERITED_FIELD in the Edit dialog', () => {
  const fields = [VALUE_FIELD, VARIABLE_TYPE_FIELD, JOIN_INHERITED_FIELD]
  const join = () => screen.queryByText(JOIN_INHERITED_FIELD.label)

  it('shows the switch when editing a saved list', async () => {
    renderWithProviders(
      <EditDialog
        fields={fields}
        row={{ RowKey: 'sites', Value: '["A"]', VariableType: 'list' }}
      />
    )
    await waitFor(() => expect(join()).toBeInTheDocument())
  })

  it('keeps the switch hidden when editing a saved string', async () => {
    renderWithProviders(
      <EditDialog
        fields={fields}
        row={{ RowKey: 'name', Value: 'A', VariableType: 'string' }}
      />
    )
    await waitFor(() => expect(valueBox()).toHaveValue('A'))
    expect(join()).not.toBeInTheDocument()
  })
})

describe('CippVariablePreview', () => {
  const PreviewHarness = ({ tenantId = 'AllTenants' }) => {
    const formControl = useForm({
      defaultValues: {
        RowKey: 'partners',
        Value: 'a\nb',
        VariableType: { label: 'Collection', value: 'collection' },
      },
    })
    return (
      <CippVariablePreview
        formControl={formControl}
        previewUrl="/api/ExecCippReplacemap"
        tenantId={tenantId}
      />
    )
  }

  it('asks the server to resolve the unsaved value and shows each usage', async () => {
    const mutate = vi.fn()
    api.post = postResult({
      mutate,
      data: {
        data: {
          Results: [
            {
              Usage: 'An Intune list entry',
              Template: '[{"value":"%partners%"}]',
              Result: '[{"value":"a"},{"value":"b"}]',
            },
          ],
        },
      },
    })
    renderWithProviders(<PreviewHarness />)

    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith({
        url: '/api/ExecCippReplacemap',
        data: {
          Action: 'PreviewValue',
          tenantId: 'AllTenants',
          RowKey: 'partners',
          Value: 'a\nb',
          VariableType: 'collection',
          JoinInherited: false,
        },
      })
    )
    expect(
      screen.getByText('[{"value":"a"},{"value":"b"}]')
    ).toBeInTheDocument()
  })

  it('shows why the server rejected the value', () => {
    api.post = postResult({
      error: {
        response: {
          data: { Results: "Variable 'partners' is typed as integer" },
        },
      },
    })
    renderWithProviders(<PreviewHarness tenantId="contoso.onmicrosoft.com" />)

    expect(
      screen.getByText("Variable 'partners' is typed as integer")
    ).toBeInTheDocument()
  })
})
