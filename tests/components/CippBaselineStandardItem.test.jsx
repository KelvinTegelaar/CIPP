import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { renderWithProviders } from '../test-utils'
import CippBaselineStandardItem, {
  copyStandardToStage,
} from '../../src/components/CippBaselines/CippBaselineStandardItem'

const config = {
  standard: 'ExampleStandard',
  instance: 'ExampleStandard#aaaa1111',
  variables: { level: 'high' },
  remediateEnabled: true,
  alertEnabled: false,
  alertOnRemediate: true,
}
const stages = () => [
  { standards: ['ExampleStandard#aaaa1111'], standardConfigs: { 'ExampleStandard#aaaa1111': config } },
  { standards: [], standardConfigs: {} },
]

describe('copyStandardToStage', () => {
  it('keeps the original and adds a multi-instance copy under a new id', () => {
    const result = copyStandardToStage(stages(), 1, 'ExampleStandard#aaaa1111', config, true)
    expect(result[0].standards).toEqual(['ExampleStandard#aaaa1111'])
    const [copyKey] = result[1].standards
    expect(copyKey).toMatch(/^ExampleStandard#/)
    expect(copyKey).not.toBe('ExampleStandard#aaaa1111')
    expect(result[1].standardConfigs[copyKey]).toEqual({ ...config, instance: copyKey })
  })

  it('keeps the bare name for a single-instance standard', () => {
    const single = { ...config, instance: 'ExampleStandard' }
    const result = copyStandardToStage(stages(), 1, 'ExampleStandard', single, false)
    expect(result[1].standards).toEqual(['ExampleStandard'])
  })
})

describe('CippBaselineStandardItem copy menu', () => {
  const Harness = ({ onCopy, multiple }) => {
    const formControl = useForm()
    return (
      <CippBaselineStandardItem
        standard={{ name: 'ExampleStandard', label: 'Example', multiple, variables: {} }}
        instanceId="ExampleStandard#aaaa1111"
        formControl={formControl}
        expanded={false}
        onToggle={() => {}}
        onRemove={() => {}}
        onMove={() => {}}
        onCopy={onCopy}
        moveTargets={[{ index: 1, label: 'Stage 2: Pilot', disabled: false }]}
      />
    )
  }

  it('offers Copy to <stage> and calls onCopy with the target index', async () => {
    const onCopy = vi.fn()
    renderWithProviders(<Harness onCopy={onCopy} multiple />)
    await userEvent.click(screen.getByRole('button', { name: 'Move or copy' }))
    await userEvent.click(await screen.findByText('Copy to Stage 2: Pilot'))
    expect(onCopy).toHaveBeenCalledWith('ExampleStandard#aaaa1111', 1)
  })
})
