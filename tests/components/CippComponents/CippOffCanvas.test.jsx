import React, { useState } from 'react'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button } from '@mui/material'
import { renderWithTheme } from '../../test-utils'
import { CippOffCanvas } from '../../../src/components/CippComponents/CippOffCanvas'
import { resetOverlayHistory } from '../../../src/utils/overlay-history'
import TimeAgo from 'javascript-time-ago'
import en from 'javascript-time-ago/locale/en'

try {
  TimeAgo.addDefaultLocale(en)
} catch {
  /* already added */
}

// jsdom has no width-based matchMedia, so the mobile branch has to be stubbed in. Every
// query the drawer asks about below md is a max-width one.
const useMobileViewport = () => {
  const cache = new Map()
  window.matchMedia = (query) => {
    if (!cache.has(query)) {
      cache.set(query, {
        matches: query.includes('max-width'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })
    }
    return cache.get(query)
  }
}

const swipeBack = async () => {
  await act(async () => {
    const settled = new Promise((resolve) =>
      window.addEventListener('popstate', resolve, { once: true })
    )
    window.history.back()
    await settled
  })
}

afterEach(() => {
  resetOverlayHistory()
  delete window.matchMedia
})

const mockDeviceData = {
  displayName: 'DESKTOP-ENTRA-01',
  userPrincipalName: 'jdoe@domain.com',
  mdeStatus: 'Active',
  riskLevel: 'Low',
  nested: {
    osVersion: 'Windows 11',
  },
}

const InteractiveWrapper = ({
  onClose,
  onNavigateUp,
  onNavigateDown,
  ...props
}) => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="contained" onClick={() => setOpen(true)}>
        Open offcanvas
      </Button>
      <CippOffCanvas
        {...props}
        visible={open}
        onClose={(...args) => {
          setOpen(false)
          onClose?.(...args)
        }}
        onNavigateUp={onNavigateUp}
        onNavigateDown={onNavigateDown}
      />
    </>
  )
}

describe('CippOffCanvas', () => {
  it('opens drawer, shows content, navigates, and closes', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onNavigateUp = vi.fn()
    const onNavigateDown = vi.fn()

    renderWithTheme(
      <InteractiveWrapper
        title="Device Details"
        size="md"
        extendedData={mockDeviceData}
        extendedInfoFields={[
          'displayName',
          'userPrincipalName',
          'mdeStatus',
          'riskLevel',
          'nested.osVersion',
        ]}
        canNavigateUp={true}
        canNavigateDown={true}
        onClose={onClose}
        onNavigateUp={onNavigateUp}
        onNavigateDown={onNavigateDown}
        children={(data) => (
          <div data-testid="custom-children">
            <p>Investigate UPN: {data.userPrincipalName} in MDE Portal.</p>
          </div>
        )}
        footer={<button type="button">Force Sync</button>}
      />
    )

    await user.click(screen.getByRole('button', { name: /open offcanvas/i }))

    // MUI Drawer uses portal, query document.body
    const root = within(document.body)

    expect(root.getByText('Device Details')).toBeVisible()
    const customChild = root.getByTestId('custom-children')
    expect(customChild).toHaveTextContent('jdoe@domain.com')
    expect(root.getByRole('button', { name: /force sync/i })).toBeVisible()

    await user.click(root.getByTitle('Previous row'))
    await user.click(root.getByTitle('Next row'))
    expect(onNavigateUp).toHaveBeenCalledTimes(1)
    expect(onNavigateDown).toHaveBeenCalledTimes(1)

    await user.click(root.getByTestId('CloseIcon'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes on the phone back gesture instead of navigating the list page away', async () => {
    useMobileViewport()
    const user = userEvent.setup()
    const onClose = vi.fn()

    renderWithTheme(
      <InteractiveWrapper
        title="Device Details"
        extendedData={mockDeviceData}
        extendedInfoFields={['displayName']}
        onClose={onClose}
      />
    )

    await user.click(screen.getByRole('button', { name: /open offcanvas/i }))
    expect(within(document.body).getByText('Device Details')).toBeVisible()

    await swipeBack()

    expect(onClose).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(
        within(document.body).queryByText('Device Details')
      ).not.toBeInTheDocument()
    )
  })

  it('leaves the back button to the router on desktop', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()

    renderWithTheme(
      <InteractiveWrapper
        title="Device Details"
        extendedData={mockDeviceData}
        extendedInfoFields={['displayName']}
        onClose={onClose}
      />
    )

    await user.click(screen.getByRole('button', { name: /open offcanvas/i }))
    // Somewhere to go back to, so the press is a real navigation attempt.
    window.history.pushState({}, '')
    await swipeBack()

    expect(onClose).not.toHaveBeenCalled()
    expect(within(document.body).getByText('Device Details')).toBeVisible()
  })

  it('maps extendedInfoFields to values, dotted paths resolve and missing fields fall back to N/A', () => {
    renderWithTheme(
      <CippOffCanvas
        visible={true}
        title="Device Details"
        extendedData={mockDeviceData}
        extendedInfoFields={['displayName', 'nested.osVersion', 'missingField']}
      />
    )
    const root = within(document.body)
    expect(root.getByText('DESKTOP-ENTRA-01')).toBeInTheDocument()
    // dotted path resolves into the nested object
    expect(root.getByText('Windows 11')).toBeInTheDocument()
    // field absent from extendedData renders the N/A fallback
    expect(root.getByText('N/A')).toBeInTheDocument()
  })

  it('renders the info card above children by default and below with actionsPosition bottom', () => {
    const renderCanvas = (actionsPosition) => {
      renderWithTheme(
        <CippOffCanvas
          visible={true}
          title="Device Details"
          extendedData={mockDeviceData}
          extendedInfoFields={['displayName']}
          actionsPosition={actionsPosition}
          children={() => (
            <div data-testid="custom-children">child content</div>
          )}
        />
      )
    }
    const childrenBox = () =>
      within(document.body).getByTestId('custom-children')
    const infoValue = () => within(document.body).getByText('DESKTOP-ENTRA-01')

    renderCanvas('top')
    expect(
      childrenBox().compareDocumentPosition(infoValue()) &
        Node.DOCUMENT_POSITION_PRECEDING
    ).toBeTruthy()

    cleanup()
    renderCanvas('bottom')
    expect(
      childrenBox().compareDocumentPosition(infoValue()) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  // Each row's copy button, keyed by its label, to the text it put on the clipboard.
  const copiedByLabel = async (richFormatting) => {
    // after setup(): user-event installs its own clipboard stub
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    renderWithTheme(
      <CippOffCanvas
        visible={true}
        title="Details"
        richFormatting={richFormatting}
        extendedData={{
          DateTime: '2026-11-30T10:00:00Z',
          businessPhones: ['+45 1234', '+45 5678'],
          webUrl: 'https://contoso.sharepoint.com',
          portal_entra: 'entra.microsoft.com/',
          displayName: 'Jane',
        }}
        extendedInfoFields={[
          'DateTime',
          'businessPhones',
          'webUrl',
          'portal_entra',
          'displayName',
        ]}
      />
    )
    const copied = {}
    for (const row of within(document.body).getAllByRole('listitem')) {
      // the row's own copy icon; array values also render per-item copy chips
      const button = within(row)
        .queryAllByRole('button', { name: /copy to clipboard/i })
        .find((el) => el.tagName === 'BUTTON')
      if (!button) continue
      writeText.mockClear()
      await user.click(button)
      copied[row.querySelector('.MuiTypography-subtitle3').textContent] =
        writeText.mock.calls[0][0]
    }
    return copied
  }

  it.each([
    [false, 'entra.microsoft.com/'],
    [true, 'https://entra.microsoft.com/'],
  ])(
    'copies each field as plain text, never a rendered node (richFormatting %s)',
    async (richFormatting, entra) => {
      expect(await copiedByLabel(richFormatting)).toEqual({
        'Date Time': new Date('2026-11-30T10:00:00Z').toLocaleString(),
        'Business Phones': '+45 1234, +45 5678',
        'Web Url': 'https://contoso.sharepoint.com',
        Entra: entra,
        'Display Name': 'Jane',
      })
    }
  )
})
