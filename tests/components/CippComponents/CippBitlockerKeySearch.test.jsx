import { fireEvent, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { renderWithProviders } from '../../test-utils'
import { CippBitlockerKeySearch } from '../../../src/components/CippComponents/CippBitlockerKeySearch'

// ExecGetRecoveryKey answers with one entry per key on the device, so a device with several volumes
// returns an array, and each key has to land on its own row.
const mutateAsync = vi.fn()
vi.mock('../../../src/api/ApiCall', async (importOriginal) => ({
  ...(await importOriginal()),
  ApiPostCall: () => ({ mutateAsync }),
  ApiGetCall: () => ({
    isSuccess: true,
    isFetching: false,
    refetch: vi.fn(),
    data: {
      Results: [
        {
          keyId: 'key-os',
          deviceId: 'dev-1',
          tenant: 'contoso.com',
          volumeType: '0',
        },
        {
          keyId: 'key-data',
          deviceId: 'dev-1',
          tenant: 'contoso.com',
          volumeType: '1',
        },
      ],
    },
  }),
}))

const retrieveFirst = () =>
  fireEvent.click(screen.getAllByRole('button', { name: 'Retrieve Key' })[0])

const card = (keyId) => screen.getByText(keyId).closest('.MuiPaper-root')

describe('CippBitlockerKeySearch: retrieving a key', () => {
  it('shows each key of a multi-volume device on its own row', async () => {
    mutateAsync.mockResolvedValue({
      data: {
        Results: [
          { keyId: 'key-data', copyField: '222222-data', state: 'success' },
          { keyId: 'key-os', copyField: '111111-os', state: 'success' },
        ],
      },
    })
    renderWithProviders(<CippBitlockerKeySearch initialSearchTerm="dev-1" />)
    retrieveFirst()

    await screen.findByText('111111-os')
    expect(within(card('key-os')).getByText('111111-os')).toBeInTheDocument()
    expect(
      within(card('key-data')).getByText('222222-data')
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Retrieve Key' })
    ).not.toBeInTheDocument()
  })

  it('drops an earlier error once the key arrives through a sibling row', async () => {
    mutateAsync.mockRejectedValueOnce({ message: 'Network Error' })
    renderWithProviders(<CippBitlockerKeySearch initialSearchTerm="dev-1" />)
    retrieveFirst()
    await screen.findByText('Network Error')

    mutateAsync.mockResolvedValueOnce({
      data: {
        Results: [
          { keyId: 'key-os', copyField: '111111-os', state: 'success' },
          { keyId: 'key-data', copyField: '222222-data', state: 'success' },
        ],
      },
    })
    fireEvent.click(
      within(card('key-data')).getByRole('button', { name: 'Retrieve Key' })
    )

    await screen.findByText('111111-os')
    expect(screen.queryByText('Network Error')).not.toBeInTheDocument()
  })

  it('shows a single key returned as one object', async () => {
    mutateAsync.mockResolvedValue({
      data: {
        Results: { keyId: 'key-os', copyField: '111111-os', state: 'success' },
      },
    })
    renderWithProviders(<CippBitlockerKeySearch initialSearchTerm="dev-1" />)
    retrieveFirst()

    expect(await screen.findByText('111111-os')).toBeInTheDocument()
  })

  it('shows the reason when the key cannot be retrieved', async () => {
    mutateAsync.mockRejectedValue({
      response: {
        data: {
          Results: 'Could not retrieve BitLocker recovery key for dev-1.',
        },
      },
    })
    renderWithProviders(<CippBitlockerKeySearch initialSearchTerm="dev-1" />)
    retrieveFirst()

    expect(
      await screen.findByText(
        'Could not retrieve BitLocker recovery key for dev-1.'
      )
    ).toBeInTheDocument()
  })
})
